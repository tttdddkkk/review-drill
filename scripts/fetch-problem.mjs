#!/usr/bin/env node
// PRのURLから、問題のメタ情報と答えの元データを書き出す（SPEC 11 の 1）。
// Claude を使わず、ローカルの gh（認証済み）で動く。
//
//   node scripts/fetch-problem.mjs <PRのURL> [--mode normal|spec] [--id <id>] [--force] [--strict]
//
// --strict を付けると、選別の目安に合わないなどの注意があるときは何も書き出さずに終了コード 3 で止める
// （お題を作るワークフローで使う）。
//
// 書き出すもの
//   src/content/problems/<id>.md   問題のメタ情報（main にコミットする）
//   .cache/diffs/<base>...<head>.diff  差分のキャッシュ（ビルドが使う）
//   .work/<id>.raw.json            答えの元データ（レビューコメントの本文を含む。コミットしない）
//   .work/<id>.draft.json          答えの下書き（埋めてから answers ブランチへ）
//   .work/<id>.issue.json          仕様照合モードのとき、紐付いたIssue（仕様の元）。仕様をレビューコメントに引きずられずに
//                                  書けるよう、答えの元データとは分けて置く
//
// 答えを見ないように、レビューコメントの本文は画面に出さない。
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseDiff, diffCacheFile } from '../src/lib/diff.mjs';
import { usedIds } from './lib/ids.mjs';
import { paths } from '../src/lib/paths.mjs';
import { ID_PATTERN } from '../src/lib/schema.mjs';
import {
  parsePrUrl,
  firstReview,
  decideHeadSha,
  rawAnswer,
  draftAnswer,
  selectionWarnings,
  nextId,
  idPrefix,
  problemMarkdown,
} from './lib/pr.mjs';

const run = promisify(execFile);

async function gh(args) {
  try {
    const { stdout } = await run('gh', args, { maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (e) {
    throw new Error(`gh ${args.slice(0, 2).join(' ')} が失敗しました: ${e.stderr?.trim() || e.message}`);
  }
}
const api = async (p) => JSON.parse(await gh(['api', p]));
const apiAll = async (p) => JSON.parse(await gh(['api', '--paginate', '--slurp', p])).flat();

async function linkedIssues(owner, repo, number) {
  const query = `query($owner: String!, $repo: String!, $n: Int!) {
    repository(owner: $owner, name: $repo) { pullRequest(number: $n) {
      closingIssuesReferences(first: 5) { nodes { number title body url } }
    } } }`;
  const out = JSON.parse(
    await gh(['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `repo=${repo}`, '-F', `n=${number}`]),
  );
  return out.data.repository.pullRequest.closingIssuesReferences.nodes;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      mode: { type: 'string', default: 'normal' },
      id: { type: 'string' },
      force: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
    },
  });
  if (positionals.length !== 1) {
    console.error('使い方: node scripts/fetch-problem.mjs <PRのURL> [--mode normal|spec] [--id <id>] [--force] [--strict]');
    process.exit(2);
  }
  if (!['normal', 'spec'].includes(values.mode)) throw new Error('--mode は normal か spec です');
  if (values.id && !ID_PATTERN.test(values.id)) throw new Error('--id は kebab-case で書きます');
  const { owner, repo, number } = parsePrUrl(positionals[0]);
  const full = `${owner}/${repo}`;
  console.log(`取得中: ${full} #${number}`);

  const [pr, commits, reviews, comments] = await Promise.all([
    api(`repos/${full}/pulls/${number}`),
    apiAll(`repos/${full}/pulls/${number}/commits?per_page=100`),
    apiAll(`repos/${full}/pulls/${number}/reviews?per_page=100`),
    apiAll(`repos/${full}/pulls/${number}/comments?per_page=100`),
  ]);
  if (commits.length >= 250) throw new Error('コミットが250件以上あるPRは、API で全部を取得できないため扱いません');

  const review = firstReview(reviews, pr.user.login);
  const head = decideHeadSha(commits, review);
  // 差分の基点は、レビュー前の終点と base ブランチの分岐点
  const compare = await api(`repos/${full}/compare/${pr.base.sha}...${head.sha}`);
  const baseSha = compare.merge_base_commit.sha;
  const diffText = await gh(['api', '-H', 'Accept: application/vnd.github.diff', `repos/${full}/compare/${baseSha}...${head.sha}`]);
  const files = parseDiff(diffText);

  // 取り下げたお題のIDも数えて、同じIDを使い回さない
  const { existing, all } = await usedIds();
  const id = values.id ?? nextId(idPrefix(repo), all);
  if (values.id && !existing.includes(id) && all.includes(id)) throw new Error(`${id} は取り下げたお題のIDなので使えません`);
  const problemPath = path.join(paths.problems, `${id}.md`);
  if (!values.force && existing.includes(id)) throw new Error(`${problemPath} はすでにあります（上書きするなら --force）`);

  const raw = rawAnswer({ id, author: pr.user.login, headSha: head.sha, comments, reviews, files });
  let issueSource = null;
  if (values.mode === 'spec') {
    const issues = await linkedIssues(owner, repo, number);
    if (!issues.length) throw new Error('紐付いたIssueがないPRは、仕様照合モードにできません');
    // 仕様の元。要約して問題ファイルの本文に書く（本文をそのまま転載しない）
    issueSource = issues.map((i) => ({ number: i.number, title: i.title, body: i.body }));
  }

  const warnings = [...selectionWarnings({ pr, files }), ...head.warnings];
  if (raw.items.length === 0 && raw.general.length === 0) warnings.push('答えになるコメントがありません');
  if (values.strict && warnings.length) {
    console.error('このPRはお題にしません:\n' + warnings.map((w) => `  - ${w}`).join('\n'));
    process.exit(3);
  }

  const created = new Date().toISOString().slice(0, 10);
  const cacheFile = diffCacheFile(baseSha, head.sha);
  await fs.mkdir(path.dirname(cacheFile), { recursive: true });
  await fs.writeFile(cacheFile, diffText);
  await fs.mkdir(paths.problems, { recursive: true });
  await fs.writeFile(
    problemPath,
    problemMarkdown({ id, mode: values.mode, owner, repo, number, baseSha, headSha: head.sha, created }),
  );
  await fs.mkdir('.work', { recursive: true });
  await fs.writeFile(`.work/${id}.raw.json`, JSON.stringify(raw, null, 2) + '\n');
  await fs.writeFile(`.work/${id}.draft.json`, JSON.stringify(draftAnswer(raw), null, 2) + '\n');
  if (issueSource) await fs.writeFile(`.work/${id}.issue.json`, JSON.stringify(issueSource, null, 2) + '\n');

  const outside = raw.items.filter((i) => !i.in_diff).length;
  console.log(`
問題: ${problemPath}
差分: ${files.length} ファイル（${baseSha.slice(0, 7)}...${head.sha.slice(0, 7)}、レビュー後の修正コミット ${head.fixCommits} 件）
答えの元: .work/${id}.raw.json（行コメント ${raw.items.length} 件、うち差分の外 ${outside} 件、全体コメント ${raw.general.length} 件、後のコミットへのコメント ${raw.excluded.later_commits} 件は除外）
答えの下書き: .work/${id}.draft.json
※ .work/ にはレビューコメントの本文が入っています。答えを見ないよう、要約は自分以外（Claude）に任せてください`);
  if (warnings.length) console.log('\n注意:\n' + warnings.map((w) => `  - ${w}`).join('\n'));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
