#!/usr/bin/env node
// お題を取り下げる（ADR 0016）。取り下げのワークフローが使う
//
//   node scripts/retire-problem.mjs <id>...
//
// 問題ファイル（オリジナルのお題は差分も）と answers の答えを消し、retired-ids.txt にIDを書き足す。
// 最後に、変更が取り下げの範囲だけであることを確かめる。コミットと push はワークフローが行う
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { originalDiffFile } from '../src/lib/diff.mjs';
import { ID_PATTERN } from '../src/lib/schema.mjs';
import { parseRetiredIds } from './lib/ids.mjs';
import { checkRetireScope, parsePorcelain } from './lib/guard.mjs';
import { problemFile } from './lib/content.mjs';
import { git } from './lib/git.mjs';

const exists = (f) => fs.access(f).then(() => true, () => false);

async function main() {
  const ids = [...new Set(process.argv.slice(2))];
  if (!ids.length || !ids.every((id) => ID_PATTERN.test(id))) {
    console.error('使い方: node scripts/retire-problem.mjs <id>...');
    process.exit(2);
  }
  const retiredText = await fs.readFile(paths.retiredIds, 'utf8');
  const retired = parseRetiredIds(retiredText);
  for (const id of ids) {
    if (retired.includes(id)) throw new Error(`${id} はもう取り下げてあります`);
    if (!(await exists(problemFile(id)))) throw new Error(`${id} の問題ファイルがありません`);
  }

  for (const id of ids) {
    await fs.rm(problemFile(id));
    await fs.rm(originalDiffFile(id), { force: true });
    // 答えがなくても止めない（答えのない問題はビルドを止めない：ADR 0004）
    await fs.rm(path.join(paths.answers, `${id}.json`), { force: true });
  }
  const sep = retiredText === '' || retiredText.endsWith('\n') ? '' : '\n';
  await fs.writeFile(paths.retiredIds, `${retiredText}${sep}${ids.join('\n')}\n`);

  const status = (cwd) => git(['status', '--porcelain=v1', '-uall'], { cwd }).then(parsePorcelain);
  const errors = checkRetireScope({ ids, mainChanges: await status('.'), answerChanges: await status(paths.answers) });
  if (errors.length) throw new Error(`取り下げの範囲を超えた変更があります\n  ${errors.join('\n  ')}`);
  console.log(ids.join(' '));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
