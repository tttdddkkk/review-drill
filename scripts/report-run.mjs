#!/usr/bin/env node
// Claude の実行記録（claude-code-action の execution_file）から、拒否されたツールだけを安全な形で表示する。
// 書こうとしたファイルの中身や、ツールの結果は出さない（答えが入っていることがあるため）。
//
//   node scripts/report-run.mjs <execution_file>
import fs from 'node:fs/promises';
import { summarize } from './lib/report-run.mjs';

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.log('実行記録がありません');
    return;
  }
  const messages = JSON.parse(await fs.readFile(file, 'utf8'));
  console.log(summarize(messages).join('\n'));
}

main().catch((e) => {
  console.log(`実行記録を読めませんでした：${e.message}`);
});
