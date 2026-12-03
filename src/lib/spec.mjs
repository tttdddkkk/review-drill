// 仕様照合モードの仕様（問題ファイルの本文）を、コメントを付けられる「文」に分ける。
// 文の番号（1始まり）が、答えの spec_ref と対応する。

/**
 * @param {string} body 問題ファイルの本文（Markdown）
 * @returns {{ no: number, text: string, block: number, heading: boolean }[]}
 */
/** HTML コメント（書き方の案内など）を除く */
const stripComments = (body) => body.replace(/<!--[\s\S]*?-->/g, '');

export function splitSpec(body) {
  const withoutComments = stripComments(body);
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

/**
 * 仕様照合モードのお題の形式（SPEC 5「仕様照合モードの形式」）。
 * 文書が1つの形式は、文の番号を S1, S2… と数え、答えの spec_ref は数（3）で書く。
 * 文書が複数の形式は、文書ごとに A, B… の記号を付けて A1, B2… と数え、spec_ref は文字列（"B2"）で書く。
 */
export const FORMATS = /** @type {const} */ ({
  'spec-impl': { label: '仕様書と実装', multi: false, code: true },
  'spec-only': { label: '仕様書だけ', multi: false, code: false },
  docs: { label: '複数の設計書', multi: true, code: false },
  'docs-impl': { label: '複数の設計書と実装', multi: true, code: true },
});
export const FORMAT_KEYS = /** @type {(keyof typeof FORMATS)[]} */ (Object.keys(FORMATS));
/**
 * 形式を書いていない仕様照合モードのお題は、仕様書と実装（以前からの形）
 * @param {{ mode: string, format?: string }} problem
 * @returns {keyof typeof FORMATS | null}
 */
export const formatOf = (problem) => (problem.mode === 'spec' ? /** @type {keyof typeof FORMATS} */ (problem.format ?? 'spec-impl') : null);
/** コード（差分）があるお題か。通常モードは必ずある */
export const hasCode = (problem) => {
  const f = formatOf(problem);
  return f === null || FORMATS[f].code;
};

/** モードの短い表示名（一覧の絞り込みやバッジ） */
export const MODE_LABELS = /** @type {const} */ ({ normal: '通常', spec: '仕様照合' });

/** モードの表示名。仕様照合モードは形式も付ける（例：「仕様照合モード・複数の設計書」） */
export const modeLabel = (problem) =>
  problem.mode === 'spec' ? `仕様照合モード・${FORMATS[formatOf(problem)].label}` : '通常モード';

/**
 * 問題ファイルの本文を、文書ごとの文に分ける。
 * 文書が複数の形式では、`# 文書の名前` の見出し（レベル1）で文書を区切り、見出しの順に A, B… の記号を付ける。
 * @returns {{ key: string, title: string, sentences: { no: number, ref: string, text: string, block: number, heading: boolean }[] }[]}
 */
export function splitDocs(problem, body) {
  const format = formatOf(problem);
  if (format === null) return [];
  if (!FORMATS[format].multi) {
    return [{ key: 'S', title: '仕様', sentences: splitSpec(body).map((s) => ({ ...s, ref: `S${s.no}` })) }];
  }
  const withoutComments = stripComments(body);
  const docs = [];
  for (const part of withoutComments.split(/^(?=# )/m)) {
    const m = /^# +(.+)\n?([\s\S]*)$/.exec(part);
    if (!m) continue;
    const key = String.fromCharCode(65 + docs.length);
    docs.push({ key, title: m[1].trim(), sentences: splitSpec(m[2]).map((s) => ({ ...s, ref: `${key}${s.no}` })) });
  }
  return docs;
}

/** 答えの spec_ref（3 または "B2"）を、文書の記号と文の番号に分ける */
export function parseSpecRef(ref) {
  if (typeof ref === 'number') return { key: 'S', no: ref };
  const m = /^([A-Z])([1-9]\d*)$/.exec(ref);
  return m ? { key: m[1], no: Number(m[2]) } : null;
}

/** spec_ref を、画面や PR のコメントに出す名前にする（例：「仕様 S3」「画面設計書 A3」） */
export function specRefLabel(ref, docs) {
  const r = parseSpecRef(ref);
  if (!r) return String(ref);
  const doc = docs.find((d) => d.key === r.key);
  return `${doc?.title ?? '仕様'} ${r.key}${r.no}`;
}

/** 文書を、番号付きの文の並びにした Markdown（PR の本文と、答えを見ずにレビューする Claude に渡す） */
export function numberedDocs(docs) {
  const out = [];
  for (const d of docs) {
    out.push(`### ${d.title}`, '');
    let block = null;
    for (const s of d.sentences) {
      if (block !== null && s.block !== block) out.push('');
      block = s.block;
      out.push(`- **${s.ref}** ${s.heading ? '■ ' : ''}${s.text}`);
    }
    out.push('');
  }
  return out.join('\n');
}
