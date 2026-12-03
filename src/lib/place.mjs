// 指摘の場所の表示（「src/a.ts:12（変更前） ・ 仕様 S3」）。練習画面（ブラウザ）と練習用のPRの答え合わせが使う。
// ブラウザでも読み込むので、Node の機能を使うモジュールを import しない。

/**
 * @param {{ file: string | null, line: number | null, side: string, specLabel?: string | null }} item answerView の指摘
 */
export function placeLabel(item) {
  const parts = [];
  if (item.file) parts.push(item.line === null ? item.file : `${item.file}:${item.line}${item.side === 'LEFT' ? '（変更前）' : ''}`);
  if (item.specLabel) parts.push(item.specLabel);
  return parts.join(' ・ ');
}
