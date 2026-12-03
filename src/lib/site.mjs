import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { configSchema } from './schema.mjs';
import { paths } from './paths.mjs';

let config;
export function loadConfig() {
  config ??= configSchema.parse(parseYaml(fs.readFileSync(paths.config, 'utf8')));
  return config;
}

/** checked（YYYY-MM）から months か月以上たったか。陳腐化アラートに使う */
export function isStale(checked, months, now = new Date()) {
  const [y, m] = checked.split('-').map(Number);
  const elapsed = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  return elapsed >= months;
}

/** 具体例が多い（よく見落とす）観点を上にする。同数なら slug 順 */
export function sortPerspectives(list) {
  return [...list].sort(
    (a, b) => b.examples.length - a.examples.length || a.slug.localeCompare(b.slug),
  );
}

export const CATEGORY_LABELS = {
  correctness: '正しさ',
  async: '非同期処理',
  error: 'エラー処理',
  security: 'セキュリティ',
  performance: 'パフォーマンス',
  a11y: 'アクセシビリティ',
  ui: 'UIとインタラクション',
  readability: '読みやすさ',
  test: 'テスト',
  obsolescence: '陳腐化',
  webview: 'WebView特有',
  spec: '仕様との整合',
};

/**
 * 観点チェックリストの大きな分類。一覧が長くならないよう、カテゴリをまとめて折りたたむ単位にする。
 * 全カテゴリが、いずれか1つの分類に入る（tests/lib.test.mjs で確かめる）
 */
export const CATEGORY_GROUPS = /** @type {const} */ ([
  { key: 'behavior', label: '動作の正しさ', categories: ['correctness', 'async', 'error'] },
  { key: 'quality', label: '安全性・性能・使いやすさ', categories: ['security', 'performance', 'a11y'] },
  { key: 'environment', label: '画面と実行環境', categories: ['ui', 'webview'] },
  { key: 'maintenance', label: '保守と仕様', categories: ['readability', 'test', 'obsolescence', 'spec'] },
]);

/** PRテンプレートに貼るセルフチェック用の Markdown */
export function checklistMarkdown(perspectives) {
  const lines = ['## レビュー観点のセルフチェック', ''];
  for (const p of sortPerspectives(perspectives)) {
    lines.push(`- [ ] **${p.title}**（${CATEGORY_LABELS[p.category]}）: ${p.look_at}`);
  }
  return lines.join('\n') + '\n';
}
