#!/usr/bin/env node
// 練習用のPRに答えを付ける（SPEC 6「GitHub の PR での練習」の 3）。
//
//   node scripts/post-answers.mjs <PRの番号>
//
// 必要なもの
//   GH_TOKEN           コメントの投稿に使う（Actions では GITHUB_TOKEN。pull-requests: write が要る）
//   GITHUB_REPOSITORY  このリポジトリ（owner/repo）
//   answers/           answers ブランチのチェックアウト
//
// 答えのコメントは1つのPRで1回だけ付ける。
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { problemSchema, ID_PATTERN } from '../src/lib/schema.mjs';
import { loadProblemDiff, parseDiff } from '../src/lib/diff.mjs';
import { readAnswer } from '../src/lib/answers.mjs';
import { sortPerspectives } from '../src/lib/site.mjs';
import { readMd, readPerspectives } from './lib/validate.mjs';
import { splitDocs, specRefLabel } from '../src/lib/spec.mjs';
import { ghJson, ghSend } from './lib/github.mjs';
import { ANSWER_MARKER, SPEC_FILE, answerComments, drillPaths, findLeaks, problemUrlOf, siteUrlOf, baseBranch } from './lib/drill.mjs';

const ownRepo = process.env.GITHUB_REPOSITORY;

async function main() {
  const number = Number(process.argv[2]);
  if (!Number.isInteger(number) || !ownRepo) {
    console.error('使い方: GITHUB_REPOSITORY=owner/repo node scripts/post-answers.mjs <PRの番号>');
    process.exit(2);
  }
  const pr = await ghJson(['api', `repos/${ownRepo}/pulls/${number}`]);
  const ref = /^drill\/(.+)$/.exec(pr.head.ref)?.[1];
  const id = ref && ID_PATTERN.test(ref) ? ref : null;
  if (!id || pr.base.ref !== baseBranch(id)) {
    console.log(`#${number} は練習用のPRではないので、何もしません`);
    return;
  }
  const comments = await ghJson(['api', '--paginate', '--slurp', `repos/${ownRepo}/issues/${number}/comments?per_page=100`]);
  if (comments.flat().some((c) => c.user?.type === 'Bot' && c.body?.includes(ANSWER_MARKER))) {
    console.log(`#${number} にはもう答えを付けています`);
    return;
  }

  const md = await readMd(path.join(paths.problems, `${id}.md`));
  const problem = problemSchema.parse(md.data);
  const answer = await readAnswer(id);
  if (!answer) throw new Error(`${id} の答えがありません`);
  const docs = splitDocs(problem, md.body);
  const perspectives = sortPerspectives(await readPerspectives());
  const bySlug = new Map(perspectives.map((p) => [p.slug, p]));
  const view = {
    perspectives: problem.perspectives,
    items: answer.items.map((item) => {
      const p = bySlug.get(item.perspective);
      if (!p) throw new Error(`観点 ${item.perspective} が観点図鑑にありません`);
      return { ...item, perspectiveTitle: p.title, lookAt: p.look_at, specLabel: item.spec_ref === null ? null : specRefLabel(item.spec_ref, docs) };
    }),
  };
  const { base, head } = drillPaths(parseDiff(await loadProblemDiff(problem)));
  // 以前の練習用のPRは、仕様を DRILL_SPEC.md に置いていた。そのファイルがあれば、仕様の文への指摘をその行に付ける
  const prFiles = await ghJson(['api', '--paginate', '--slurp', `repos/${ownRepo}/pulls/${number}/files?per_page=100`]);
  const specFile = prFiles.flat().some((f) => f.filename === SPEC_FILE);

  const { inline, summary } = answerComments(view, {
    mode: problem.mode,
    siteUrl: problemUrlOf(ownRepo, id),
    perspectiveUrl: (slug) => siteUrlOf(ownRepo, `perspectives/${slug}/`),
    checklist: perspectives,
    placed: [...new Set([...base, ...head])],
    specFile,
  });

  // 投稿する前に、元のPR・Issueへの参照とメンションがないことを確かめる（SPEC 8）
  const texts = { 'まとめのコメント': summary };
  inline.forEach((c, i) => (texts[`行コメント ${i + 1}`] = c.body));
  const leaks = findLeaks(texts, ownRepo);
  if (leaks.length) throw new Error(`投稿する文章に問題があります\n  ${leaks.join('\n  ')}`);

  const failed = [];
  for (const c of inline) {
    const { body, ...where } = c;
    try {
      await ghSend('POST', `repos/${ownRepo}/pulls/${number}/comments`, { body, commit_id: pr.head.sha, ...where });
    } catch (e) {
      failed.push(`\`${c.path}${c.line ? `:${c.line}` : ''}\``);
      console.error(e.message);
    }
  }
  const note = failed.length
    ? `\n行コメントにできなかった指摘があります（${failed.join('、')}）。上の一覧で確かめてください。\n`
    : '';
  await ghSend('POST', `repos/${ownRepo}/issues/${number}/comments`, { body: summary + note });
  console.log(`#${number} に答えを付けました（行コメント ${inline.length - failed.length} 件）`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
