#!/usr/bin/env node
// 答えを見ずにレビューする Claude に渡す入力を作る（SPEC 7「オリジナルのお題」の手順 5、OSSのお題の確認）。
//
//   node scripts/review-input.mjs
//
// .work/targets.txt のIDごとに、差分（.work/review-input/<id>.diff）と、仕様照合モードなら仕様・設計書
// （.work/review-input/<id>.spec.md。番号付きの文）を書く。設計書だけのお題は、差分が空になる。
// 問題ファイルのフロントマター（想定される観点など）は渡さない。
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { loadProblemDiff } from '../src/lib/diff.mjs';
import { readMd } from './lib/validate.mjs';
import { splitDocs, numberedDocs } from '../src/lib/spec.mjs';

const OUT = path.join('.work', 'review-input');

async function main() {
  const ids = (await fs.readFile('.work/targets.txt', 'utf8')).split('\n').map((l) => l.trim()).filter(Boolean);
  await fs.mkdir(OUT, { recursive: true });
  for (const id of ids) {
    const md = await readMd(path.join(paths.problems, `${id}.md`));
    const problem = { ...problemSchema.parse(md.data), id };
    await fs.writeFile(path.join(OUT, `${id}.diff`), await loadProblemDiff(problem));
    const docs = splitDocs(problem, md.body);
    if (docs.length) await fs.writeFile(path.join(OUT, `${id}.spec.md`), numberedDocs(docs));
    console.log(`${id}: ${problem.mode === 'spec' ? '差分と仕様' : '差分'}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
