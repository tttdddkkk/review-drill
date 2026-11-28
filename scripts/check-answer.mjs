#!/usr/bin/env node
// 答えを、問題・差分・観点図鑑と突き合わせて検証する（SPEC 7「手順」5）。
// 失敗したら終了コード 1 を返すので、push の前に呼ぶ。
//
//   node scripts/check-answer.mjs <答えのJSON> [--links]
//
// --links を付けると、docs のURLが生きているか（アンカーがページにあるか）も確かめる。
import { parseArgs } from 'node:util';
import { validateAnswerFile } from './lib/validate.mjs';

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { links: { type: 'boolean', default: false } },
  });
  if (positionals.length !== 1) {
    console.error('使い方: node scripts/check-answer.mjs <答えのJSON> [--links]');
    process.exit(2);
  }
  const [answerPath] = positionals;
  const errors = await validateAnswerFile(answerPath, { links: values.links });
  if (errors.length) {
    console.error(`${answerPath} に問題があります`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`${answerPath}: OK${values.links ? '（リンク確認済み）' : ''}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
