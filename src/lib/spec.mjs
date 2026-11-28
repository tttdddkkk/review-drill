// 仕様照合モードの仕様（問題ファイルの本文）を、コメントを付けられる「文」に分ける。
// 文の番号（1始まり）が、答えの spec_ref と対応する。

/**
 * @param {string} body 問題ファイルの本文（Markdown）
 * @returns {{ no: number, text: string, block: number, heading: boolean }[]}
 */
export function splitSpec(body) {
  const withoutComments = body.replace(/<!--[\s\S]*?-->/g, '');
  const sentences = [];
  let block = 0;
  for (const para of withoutComments.split(/\n\s*\n/)) {
    const lines = para
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    block++;
    for (const raw of lines) {
      const heading = /^#{1,6}\s/.test(raw);
      const line = raw.replace(/^#{1,6}\s+/, '').replace(/^([-*+]|\d+\.)\s+/, '');
      // 「。」と、英文の「. 」で区切る。区切り文字は前の文に残す
      for (const text of line.split(/(?<=。)|(?<=[.!?])\s+(?=[A-Z])/)) {
        const t = text.trim();
        if (t) sentences.push({ no: sentences.length + 1, text: t, block, heading });
      }
    }
  }
  return sentences;
}
