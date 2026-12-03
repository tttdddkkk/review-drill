#!/usr/bin/env node
// お題の依頼内容を決めて .work/request.json に書き出す。
// 入力は環境変数 INPUT_REPO / INPUT_MODE / INPUT_PERSPECTIVE / INPUT_COUNT（空か auto なら初期値）。
import { resolveRequest } from './lib/request.mjs';
import { writeRequest } from './lib/request-file.mjs';

const main = () => writeRequest(resolveRequest, ['repo', 'perspective', 'count']);

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
