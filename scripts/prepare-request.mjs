#!/usr/bin/env node
// お題の依頼内容を決めて .work/request.json に書き出す。
// 入力は環境変数 INPUT_REPO / INPUT_MODE / INPUT_PERSPECTIVE / INPUT_COUNT（空か auto なら初期値）。
import fs from 'node:fs/promises';
import { loadConfig } from '../src/lib/site.mjs';
import { resolveRequest } from './lib/request.mjs';
import { readProblems, readPerspectives } from './lib/content.mjs';

async function main() {
  const problems = await readProblems();
  const request = resolveRequest(
    {
      repo: process.env.INPUT_REPO,
      perspective: process.env.INPUT_PERSPECTIVE,
      count: process.env.INPUT_COUNT,
    },
    { config: loadConfig(), problems, perspectives: await readPerspectives() },
  );
  await fs.mkdir('.work', { recursive: true });
  await fs.writeFile('.work/request.json', JSON.stringify(request, null, 2) + '\n');
  console.log(JSON.stringify(request));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
