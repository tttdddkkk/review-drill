// git の呼び出し。失敗したときは execFile のエラー（code・stdout・stderr 付き）をそのまま投げる
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** git を実行して標準出力を返す */
export async function git(args, { cwd = '.' } = {}) {
  return (await run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 })).stdout;
}
