// 依頼の内容（.work/request.json）の書き出しと読み込み。prepare-request.mjs と original.mjs が使う
import fs from 'node:fs/promises';
import { loadConfig } from '../../src/lib/site.mjs';
import { readProblems, readPerspectives } from './content.mjs';

export const REQUEST_FILE = '.work/request.json';

/**
 * 環境変数 INPUT_<NAME> の入力から依頼の内容を決めて REQUEST_FILE に書き、標準出力にも出す。
 * @param {(input: Record<string, string | undefined>, ctx: { config: any, problems: any[], perspectives: any[] }) => object} resolve
 * @param {string[]} names 入力の名前（例：['repo', 'count']）
 */
export async function writeRequest(resolve, names) {
  const input = Object.fromEntries(names.map((n) => [n, process.env[`INPUT_${n.toUpperCase()}`]]));
  const request = resolve(input, { config: loadConfig(), problems: await readProblems(), perspectives: await readPerspectives() });
  await fs.mkdir('.work', { recursive: true });
  await fs.writeFile(REQUEST_FILE, JSON.stringify(request, null, 2) + '\n');
  console.log(JSON.stringify(request));
}

export const readRequest = async () => JSON.parse(await fs.readFile(REQUEST_FILE, 'utf8'));
