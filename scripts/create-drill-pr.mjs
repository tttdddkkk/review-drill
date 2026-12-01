#!/usr/bin/env node
// お題の練習用のPRを作る（SPEC 6「GitHub の PR での練習」、7「手順」7）。
//
//   node scripts/create-drill-pr.mjs <id>...
//
// 必要なもの
//   GH_TOKEN           ファイルの取得とPRの作成に使う（Actions では GITHUB_TOKEN。pull-requests: write が要る）
//   GITHUB_REPOSITORY  このリポジトリ（owner/repo）
//   origin への push 権限（Actions ではデプロイキー）
//
// すでに練習用のブランチがあるお題は飛ばす。ライセンスが転載を認めないお題も飛ばす（公開サイトだけで出題する）。
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { loadProblemDiff, parseDiff } from '../src/lib/diff.mjs';
import { splitDocs } from '../src/lib/spec.mjs';
import { readMd } from './lib/validate.mjs';
import { ghJson, ghSend, fileAt } from './lib/github.mjs';
import { BOT } from './lib/guard.mjs';
import {
  isPermissive,
  baseBranch,
  headBranch,
  META_DIR,
  drillPaths,
  prTitle,
  prBody,
  metaReadme,
  findLeaks,
  fileTextsFromDiff,
  problemUrlOf,
} from './lib/drill.mjs';

const run = promisify(execFile);
const git = (cwd, ...args) => run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });

const ownRepo = process.env.GITHUB_REPOSITORY;

async function remoteHas(branch) {
  const { stdout } = await git('.', 'ls-remote', '--heads', 'origin', branch);
  return stdout.trim() !== '';
}

async function writeFiles(dir, repo, ref, list) {
  for (const p of list) {
    const content = await fileAt(repo, p, ref);
    if (content === null) throw new Error(`${repo} の ${p}（${ref.slice(0, 7)}）を取得できません`);
    await fs.mkdir(path.dirname(path.join(dir, p)), { recursive: true });
    await fs.writeFile(path.join(dir, p), content);
  }
}

async function commit(dir, message) {
  await git(dir, 'add', '-A');
  // 設計書だけのお題は、変更後のブランチに変えるファイルがない。空のコミットで PR を作れるようにする
  await git(dir, '-c', `user.name=${BOT.name}`, '-c', `user.email=${BOT.email}`, 'commit', '-q', '--allow-empty', '-m', message);
}

async function createFor(id) {
  const md = await readMd(path.join(paths.problems, `${id}.md`));
  const problem = { ...problemSchema.parse(md.data), id };
  const original = problem.source.kind === 'original';

  if (await remoteHas(headBranch(id))) {
    console.log(`${id}: 練習用のブランチがすでにあるので飛ばします`);
    return;
  }
  // OSS のお題は、元のリポジトリのライセンスが転載を認めるものだけ。オリジナルのお題はライセンス表示がいらない
  let licenseText = null;
  let notice = null;
  let spdx = null;
  if (!original) {
    const { repo, head_sha } = problem.source;
    const license = await ghJson(['api', `repos/${repo}/license`]);
    spdx = license.license?.spdx_id;
    if (!isPermissive(spdx)) {
      console.log(`${id}: ${repo} のライセンス（${spdx ?? '不明'}）は転載を認めるものでないため、PRを作りません`);
      return;
    }
    licenseText = Buffer.from(license.content, license.encoding ?? 'base64');
    if (spdx === 'Apache-2.0') {
      for (const name of ['NOTICE', 'NOTICE.txt', 'NOTICE.md']) {
        notice = await fileAt(repo, name, head_sha);
        if (notice) break;
      }
    }
  }

  const files = parseDiff(await loadProblemDiff(problem));
  const texts = original ? fileTextsFromDiff(files) : null;
  // ファイルの中身を置く。OSS のお題は元のリポジトリから取得し、オリジナルのお題は差分から組み立てる
  const place = async (dir, side, list) => {
    if (!original) {
      const { repo, base_sha, head_sha } = problem.source;
      return writeFiles(dir, repo, side === 'base' ? base_sha : head_sha, list);
    }
    for (const p of list) {
      await fs.mkdir(path.dirname(path.join(dir, p)), { recursive: true });
      await fs.writeFile(path.join(dir, p), texts[side].get(p));
    }
  };
  const { base, head, excluded } = drillPaths(files);
  const siteUrl = problemUrlOf(ownRepo, id);
  const title = prTitle(problem);
  // 仕様照合モードの文書（仕様書・設計書）は、番号付きの文にして PR の本文に載せる（ADR 0015）
  const body = prBody(problem, { siteUrl, excluded, docs: splitDocs(problem, md.body) });
  const messages = { base: `練習用のお題 ${id}（変更前）`, head: `練習用のお題 ${id}（変更後）` };
  const leaks = findLeaks({ 'PRのタイトル': title, 'PRの本文': body, ...messages }, ownRepo);
  if (leaks.length) throw new Error(`${id}: 投稿する文章に問題があります\n  ${leaks.join('\n  ')}`);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), `drill-${id}-`));
  const baseDir = path.join(tmp, 'base');
  const headDir = path.join(tmp, 'head');
  // 前回の途中で失敗して手元に残ったブランチは消す（リモートにないことは確かめ済み）
  for (const b of [baseBranch(id), headBranch(id)]) await git('.', 'branch', '-D', b).catch(() => {});
  try {
    // 変更前：元のコミットは持ち込まず、ファイルの中身だけで新しくコミットする（SPEC 8）
    await git('.', 'worktree', 'add', '-q', '--orphan', '-b', baseBranch(id), baseDir);
    await place(baseDir, 'base', base);
    await fs.mkdir(path.join(baseDir, META_DIR), { recursive: true });
    if (licenseText) await fs.writeFile(path.join(baseDir, META_DIR, 'LICENSE'), licenseText);
    if (notice) await fs.writeFile(path.join(baseDir, META_DIR, 'NOTICE'), notice);
    await fs.writeFile(path.join(baseDir, META_DIR, 'README.md'), metaReadme(problem, { spdx, hasNotice: !!notice }));
    await commit(baseDir, messages.base);

    // 変更後：変更前から始めて、変更されたファイルを置き換える
    await git('.', 'worktree', 'add', '-q', '-b', headBranch(id), headDir, baseBranch(id));
    for (const p of base) if (!head.includes(p)) await fs.rm(path.join(headDir, p));
    await place(headDir, 'head', head);
    await commit(headDir, messages.head);

    await git('.', 'push', '-q', 'origin', baseBranch(id), headBranch(id));
  } finally {
    await git('.', 'worktree', 'remove', '--force', baseDir).catch(() => {});
    await git('.', 'worktree', 'remove', '--force', headDir).catch(() => {});
    await fs.rm(tmp, { recursive: true, force: true });
  }

  const pr = await ghSend('POST', `repos/${ownRepo}/pulls`, {
    title,
    body,
    head: headBranch(id),
    base: baseBranch(id),
    maintainer_can_modify: false,
  });
  console.log(`${id}: 練習用のPRを作りました ${pr.html_url}`);
}

async function main() {
  const ids = process.argv.slice(2);
  if (!ids.length || !ownRepo) {
    console.error('使い方: GITHUB_REPOSITORY=owner/repo node scripts/create-drill-pr.mjs <id>...');
    process.exit(2);
  }
  let failed = false;
  for (const id of ids) {
    try {
      await createFor(id);
    } catch (e) {
      failed = true;
      console.error(`${id}: ${e.message}`);
    }
  }
  if (failed) process.exit(1);
}

main();
