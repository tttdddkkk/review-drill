// 差分の行の位置と、指摘の場所の表示（「src/a.ts:12（変更前） ・ 仕様 S3」）。練習画面（ブラウザ）・ビルド・スクリプトが使う。
// ブラウザでも読み込むので、Node の機能を使うモジュールを import しない。

/** 行コメントの位置。削除行は変更前（LEFT）、それ以外は変更後（RIGHT）の行番号に付ける（GitHub の side と同じ） */
export const rowSide = (row) => (row.kind === 'del' ? 'LEFT' : 'RIGHT');
/** @returns {number} */
export const rowLine = (row) => (row.kind === 'del' ? row.oldNo : row.newNo);

/**
 * @param {{ file: string | null, line: number | null, side: string, specLabel?: string | null }} item answerView の指摘
 */
export function placeLabel(item) {
  const parts = [];
  if (item.file) parts.push(item.line === null ? item.file : `${item.file}:${item.line}${item.side === 'LEFT' ? '（変更前）' : ''}`);
  if (item.specLabel) parts.push(item.specLabel);
  return parts.join(' ・ ');
}

/*
 * 練習画面のコメントの置き場所のキー。コードの行（c:ファイル:side:行）、ファイル全体（f:ファイル）、仕様の文（s:S3 や s:A3）
 * @typedef {'RIGHT' | 'LEFT'} Side
 * @typedef {{ file: string | null, line: number | null, side: Side, spec_ref: number | string | null, note: string }} PlacedItem
 */

/** @param {string} file @param {Side} side @param {number} line */
export const codeKey = (file, side, line) => `c:${file}:${side}:${line}`;
/** @param {string} file */
export const fileKey = (file) => `f:${file}`;
/** 仕様の文の置き場所。spec_ref が数（文書が1つ）なら S を付けて、文書の記号付きの名前（S3、A3）にそろえる @param {number | string} ref */
export const specKey = (ref) => `s:${typeof ref === 'number' ? `S${ref}` : ref}`;

/**
 * 置き場所のキーを読み戻す（codeKey / fileKey / specKey の逆）。ファイル名に「:」があっても読める
 * @param {string} key
 * @returns {{ kind: 'code', file: string, side: Side, line: number } | { kind: 'file', file: string } | { kind: 'spec', ref: string } | null}
 */
export function parseKey(key) {
  const code = /^c:(.*):(RIGHT|LEFT):(\d+)$/.exec(key);
  if (code) return { kind: 'code', file: code[1], side: /** @type {Side} */ (code[2]), line: Number(code[3]) };
  if (key.startsWith('f:')) return { kind: 'file', file: key.slice(2) };
  if (key.startsWith('s:')) return { kind: 'spec', ref: key.slice(2) };
  return null;
}

/** 答えの項目を、画面のどこに並べるか @param {PlacedItem} item @returns {string[]} */
export function itemKeys(item) {
  const keys = [];
  if (item.file !== null) keys.push(item.line === null ? fileKey(item.file) : codeKey(item.file, item.side, item.line));
  if (item.spec_ref !== null) keys.push(specKey(item.spec_ref));
  return keys;
}

/**
 * 答えの項目の近く（同じファイルで前後3行以内、または同じ仕様の文）に自分のコメントがあるか。
 * 設計書どうしの食い違いは、指摘の文に書かれたもう片方の文（「B2 と食い違う」の B2）も近くとみなす
 * @param {PlacedItem} item
 * @param {Record<string, string>} comments
 */
export function hasNearbyComment(item, comments) {
  const keys = Object.keys(comments);
  if (item.spec_ref !== null && keys.includes(specKey(item.spec_ref))) return true;
  if (typeof item.spec_ref === 'string') {
    for (const m of item.note.matchAll(/(?<![A-Za-z0-9])([A-Z][1-9]\d*)(?!\d)/g)) if (keys.includes(specKey(m[1]))) return true;
  }
  if (item.file === null) return false;
  const { file, line } = item;
  return keys.some((k) => {
    const at = parseKey(k);
    if (!at || at.kind === 'spec' || at.file !== file) return false;
    // ファイル全体への指摘は、同じファイルのどこかにコメントがあれば近くとみなす
    if (line === null) return true;
    return at.kind === 'code' && Math.abs(at.line - line) <= 3;
  });
}
