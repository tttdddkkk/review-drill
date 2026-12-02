// 差分の取得（キャッシュ付き）と解析。
// 解析は diff2html のパーサーだけを使い、表示用の形はここで作る。
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'diff2html';
import { paths } from './paths.mjs';
import { hasCode } from './spec.mjs';

export function diffCacheFile(base, head) {
  return path.join(paths.diffCache, `${base}...${head}.diff`);
}

/**
 * base...head の差分を返す。キャッシュにあればそれを使い、なければ GitHub API から取得して保存する。
 * SHA の中身は変わらないので、キャッシュは消さない限り有効。
 */
export async function loadDiff({ repo, base, head }) {
  const file = diffCacheFile(base, head);
  try {
    return await fs.readFile(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const url = `https://api.github.com/repos/${repo}/compare/${base}...${head}`;
  const headers = { Accept: 'application/vnd.github.diff', 'User-Agent': 'review-drill-build' };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(
      `差分を取得できませんでした（${res.status}）: ${repo} ${base.slice(0, 7)}...${head.slice(0, 7)}` +
        (token ? '' : '。GITHUB_TOKEN を設定すると API の制限が緩くなります'),
    );
  }
  const text = await res.text();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  return text;
}

const STATUS = (f) =>
  f.isNew ? 'added' : f.isDeleted ? 'deleted' : f.isRename ? 'renamed' : 'modified';

const KIND = { insert: 'add', delete: 'del', context: 'ctx' };

/**
 * unified diff を表示用の形にする。
 * @returns {{ name: string, oldName: string, status: string, hunks: { header: string, rows: { kind: 'add'|'del'|'ctx', oldNo: number|null, newNo: number|null, text: string }[] }[] }[]}
 */
export function parseDiff(text) {
  return parse(text).map((f) => {
    const name = f.newName === '/dev/null' ? f.oldName : f.newName;
    return {
      name,
      oldName: f.oldName,
      status: STATUS(f),
      hunks: f.blocks.map((b) => ({
        header: b.header,
        rows: b.lines
          // "\ No newline at end of file" は行として扱わない
          .filter((l) => !l.content.startsWith('\\'))
          .map((l) => ({
            kind: KIND[l.type],
            oldNo: l.oldNumber ?? null,
            newNo: l.newNumber ?? null,
            text: l.content.slice(1),
          })),
      })),
    };
  });
}

/** 行コメントの位置。RIGHT は変更後、LEFT は変更前の行番号（GitHub の side と同じ） */
export const rowSide = (row) => (row.kind === 'del' ? 'LEFT' : 'RIGHT');
export const rowLine = (row) => (row.kind === 'del' ? row.oldNo : row.newNo);

/** 差分の追加行と削除行の数 */
export function countChanges(files) {
  let add = 0;
  let del = 0;
  for (const f of files) {
    for (const h of f.hunks) {
      for (const r of h.rows) {
        if (r.kind === 'add') add++;
        else if (r.kind === 'del') del++;
      }
    }
  }
  return { add, del };
}

/** 差分の中に、その位置の行があるか */
export function hasLine(files, file, side, line) {
  const f = files.find((x) => x.name === file);
  if (!f) return false;
  return f.hunks.some((h) => h.rows.some((r) => rowSide(r) === side && rowLine(r) === line));
}

/** オリジナルのお題の差分のファイル */
export const originalDiffFile = (id) => path.join(paths.problems, `${id}.diff`);

/**
 * お題の差分（unified diff の文字列）。OSS のお題は GitHub API（とキャッシュ）から、オリジナルのお題はリポジトリのファイルから読む
 * @param {{ id: string, source: { kind?: string, repo?: string, base_sha?: string, head_sha?: string } }} problem
 */
export async function loadProblemDiff(problem) {
  // 設計書だけのお題（仕様照合モードの spec-only と docs）は差分がない
  if (!hasCode(problem)) return '';
  if (problem.source.kind === 'original') return fs.readFile(originalDiffFile(problem.id), 'utf8');
  const { repo, base_sha, head_sha } = problem.source;
  return loadDiff({ repo, base: base_sha, head: head_sha });
}
