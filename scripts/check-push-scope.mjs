#!/usr/bin/env node
// CI での確認（SPEC 4「変更の経路」、8「公開リポジトリでの制約」）。
//
//   node scripts/check-push-scope.mjs <base>..<head>   コミットの範囲を確かめる
//   node scripts/check-push-scope.mjs --text <file>   PRのタイトルと本文などを確かめる
//
// - コミットメッセージ・PRの本文に、元のOSSのPR・Issueへの参照がないこと
// - お題を作るワークフローのコミットが、問題ファイルの追加だけであること
import { execFile } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';
import fs from 'node:fs/promises';
import { checkPushedCommits, findSourceRefs } from './lib/guard.mjs';

const run = promisify(execFile);
const git = async (...args) => (await run('git', args, { maxBuffer: 64 * 1024 * 1024 })).stdout;
const ownRepo = process.env.GITHUB_REPOSITORY ?? '';

async function commitsIn(range) {
  const shas = (await git('rev-list', '--no-merges', range)).split('\n').filter(Boolean);
  return Promise.all(
    shas.map(async (sha) => {
      const [authorEmail, ...message] = (await git('show', '-s', '--format=%ae%n%B', sha)).split('\n');
      const files = (await git('diff-tree', '--no-commit-id', '--name-status', '-r', sha))
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [status, ...rest] = l.split('\t');
          return { status: status[0], path: rest.at(-1) };
        });
      return { sha, authorEmail, message: message.join('\n'), files };
    }),
  );
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { text: { type: 'string' } } });
  let errors;
  if (values.text) {
    const refs = findSourceRefs(await fs.readFile(values.text, 'utf8'), ownRepo);
    errors = refs.length ? [`元のPR・Issueへの参照があります（${refs.join(', ')}）`] : [];
  } else if (positionals.length === 1) {
    errors = checkPushedCommits(await commitsIn(positionals[0]), ownRepo);
  } else {
    console.error('使い方: node scripts/check-push-scope.mjs <base>..<head> | --text <file>');
    process.exit(2);
  }
  if (errors.length) {
    for (const e of errors) console.error(`- ${e}`);
    process.exit(1);
  }
  console.log('OK');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
