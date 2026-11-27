// ビルド時のシンタックスハイライト。
// 行ごとに色を付けると複数行の文字列やコメントの色が崩れるため、
// ハンクごとに「変更前の行のまとまり」と「変更後の行のまとまり」をそれぞれ通して色を付ける。
import { codeToTokens, bundledLanguages } from 'shiki';

const EXT_LANG = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  vue: 'vue', svelte: 'svelte', astro: 'astro',
  css: 'css', scss: 'scss', sass: 'sass', less: 'less',
  html: 'html', htm: 'html', md: 'markdown', mdx: 'mdx',
  json: 'json', jsonc: 'jsonc', yml: 'yaml', yaml: 'yaml', toml: 'toml',
  sh: 'shellscript', swift: 'swift', kt: 'kotlin', java: 'java', rs: 'rust', go: 'go', py: 'python',
};

export function langOf(file) {
  const ext = file.split('.').pop()?.toLowerCase() ?? '';
  const lang = EXT_LANG[ext];
  return lang && lang in bundledLanguages ? lang : 'text';
}

const escape = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const styleOf = (o) =>
  Object.entries(o ?? {})
    .map(([k, v]) => `${k}:${v}`)
    .join(';');

async function highlightLines(lines, lang) {
  if (lang === 'text') return lines.map(escape);
  const { tokens } = await codeToTokens(lines.join('\n'), {
    lang,
    themes: { light: 'github-light', dark: 'github-dark' },
  });
  return tokens.map((line) =>
    line.map((t) => `<span style="${escape(styleOf(t.htmlStyle))}">${escape(t.content)}</span>`).join(''),
  );
}

/** parseDiff の結果の各行に、ハイライト済みの HTML（html）を足す */
export async function highlightFiles(files) {
  for (const file of files) {
    const lang = langOf(file.name);
    for (const hunk of file.hunks) {
      const oldRows = hunk.rows.filter((r) => r.kind !== 'add');
      const newRows = hunk.rows.filter((r) => r.kind !== 'del');
      const [oldHtml, newHtml] = await Promise.all([
        highlightLines(oldRows.map((r) => r.text), lang),
        highlightLines(newRows.map((r) => r.text), lang),
      ]);
      oldRows.forEach((r, i) => (r.html = oldHtml[i] ?? ''));
      // 文脈行は変更後の色を使う
      newRows.forEach((r, i) => (r.html = newHtml[i] ?? ''));
    }
  }
  return files;
}
