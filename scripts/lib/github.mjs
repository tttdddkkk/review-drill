// gh を使った GitHub API の呼び出し。GH_TOKEN（Actions では GITHUB_TOKEN）で認証する。
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function ghRaw(args, { input } = {}) {
  try {
    const p = run('gh', args, { maxBuffer: 256 * 1024 * 1024, encoding: 'buffer' });
    if (input !== undefined) {
      p.child.stdin.end(input);
    }
    return (await p).stdout;
  } catch (e) {
    const err = new Error(`gh ${args.slice(0, 2).join(' ')} が失敗しました: ${e.stderr?.toString().trim() || e.message}`);
    err.stderr = e.stderr?.toString() ?? '';
    throw err;
  }
}

export const ghJson = async (args, opts) => JSON.parse((await ghRaw(args, opts)).toString('utf8'));

/** GET の API を JSON で読む */
export const ghApi = (path) => ghJson(['api', path]);

/** ページ送りのある一覧の API を、全ページつなげて読む */
export const ghApiAll = async (path) => (await ghJson(['api', '--paginate', '--slurp', path])).flat();

/** POST などで JSON を送る */
export const ghSend = (method, path, body) =>
  ghJson(['api', '-X', method, path, '--input', '-'], { input: JSON.stringify(body) });

/** ファイルの中身（バイト列）。なければ null */
export async function fileAt(repo, path, ref) {
  try {
    return await ghRaw(['api', '-H', 'Accept: application/vnd.github.raw', `repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`]);
  } catch (e) {
    if (/HTTP 404/.test(e.stderr ?? e.message)) return null;
    throw e;
  }
}
