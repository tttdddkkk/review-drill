#!/usr/bin/env node
// お題の依頼内容を決めて .work/request.json に書き出す。
// 入力は環境変数 INPUT_REPO / INPUT_MODE / INPUT_PERSPECTIVE / INPUT_COUNT（空か auto なら初期値）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { loadConfig } from '../src/lib/site.mjs';
import { resolveRequest } from './lib/request.mjs';
import { readMd, readPerspectives } from './lib/validate.mjs';

async function main() {
  const files = (await fs.readdir(paths.problems).catch(() => [])).filter((f) => f.endsWith('.md'));
  const problems = await Promise.all(
    files.map(async (f) => problemSchema.parse((await readMd(path.join(paths.problems, f))).data)),
  );
  const request = resolveRequest(
    {
      repo: process.env.INPUT_REPO,
      mode: process.env.INPUT_MODE,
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
