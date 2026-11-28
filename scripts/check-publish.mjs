#!/usr/bin/env node
// お題のpushの前の確認（SPEC 4「変更の経路」、7「手順」5）。
// main の作業ツリーと answers の作業ツリーの変更が、新しいお題の追加だけであることと、
// 各お題の答えが検証を通ることを確かめる。失敗したら終了コード 1。
//
//   node scripts/check-publish.mjs [--links]
//
// 成功したら、追加するお題のIDを1行に1つ出す。
import { execFile } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { parsePorcelain, checkPublishScope } from './lib/guard.mjs';
import { validateAnswerFile } from './lib/validate.mjs';

const run = promisify(execFile);
const status = async (cwd) =>
  parsePorcelain((await run('git', ['status', '--porcelain=v1', '-uall'], { cwd })).stdout);

async function main() {
  const { values } = parseArgs({ options: { links: { type: 'boolean', default: false } } });
  const [mainChanges, answerChanges] = await Promise.all([status('.'), status(paths.answers)]);
  const { ids, errors } = checkPublishScope({ mainChanges, answerChanges });
  if (!errors.length) {
    for (const id of ids) {
      const problems = await validateAnswerFile(path.join(paths.answers, `${id}.json`), {
        links: values.links,
        requirePerspectives: true,
      });
      errors.push(...problems.map((e) => `${id}: ${e}`));
    }
  }
  if (errors.length) {
    console.error('お題をpushできません');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(ids.join('\n'));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
