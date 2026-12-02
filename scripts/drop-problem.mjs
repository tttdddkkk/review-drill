#!/usr/bin/env node
// お題を取りやめる（問題ファイル・差分・答えを消す）。お題を作るワークフローの中で、Claude が使う
//
//   node scripts/drop-problem.mjs <id>
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { originalDiffFile } from '../src/lib/diff.mjs';
import { ID_PATTERN } from '../src/lib/schema.mjs';

const id = process.argv[2];
if (!ID_PATTERN.test(id ?? '')) {
  console.error('使い方: node scripts/drop-problem.mjs <id>');
  process.exit(2);
}
for (const f of [path.join(paths.problems, `${id}.md`), originalDiffFile(id), path.join(paths.answers, `${id}.json`)]) {
  await fs.rm(f, { force: true });
}
await fs.rm(path.join('.work', 'orig', id), { recursive: true, force: true });
console.log(`${id} を取りやめました`);
