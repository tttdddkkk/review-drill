import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDiff, hasLine } from '../src/lib/diff.mjs';
import { highlightFiles, langOf } from '../src/lib/highlight.mjs';
import { splitSpec } from '../src/lib/spec.mjs';
import { findMentions, stripMentions } from '../src/lib/mentions.mjs';
import { checkAnswer } from '../src/lib/answers.mjs';
import { answerSchema } from '../src/lib/schema.mjs';
import { isStale, sortPerspectives, checklistMarkdown } from '../src/lib/site.mjs';
import { hasAnchor, checkLink, collectLinks, linkReport } from '../scripts/lib/links.mjs';

const read = (f) => fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const files = parseDiff(read('diffs/1111111111111111111111111111111111111111...2222222222222222222222222222222222222222.diff'));

test('差分を表示用の形にする', () => {
  assert.deepEqual(files.map((f) => [f.name, f.status]), [['src/useClock.ts', 'modified'], ['src/Clock.vue', 'added']]);
  const rows = files[0].hunks[0].rows;
  assert.deepEqual(rows[0], { kind: 'del', oldNo: 1, newNo: null, text: "import { ref } from 'vue';" });
  assert.ok(hasLine(files, 'src/useClock.ts', 'RIGHT', 6));
  assert.ok(hasLine(files, 'src/useClock.ts', 'LEFT', 8));
  assert.ok(!hasLine(files, 'src/useClock.ts', 'LEFT', 6), '文脈行は RIGHT で数える');
  assert.ok(!hasLine(files, 'src/nope.ts', 'RIGHT', 1));
});

test('ハイライトは複数行コメントの色を保ち、HTMLをエスケープする', async () => {
  const out = await highlightFiles(parseDiff(read('diffs/1111111111111111111111111111111111111111...2222222222222222222222222222222222222222.diff')));
  const rows = out[0].hunks[0].rows;
  const comment1 = rows.find((r) => r.text.includes('表示用')).html;
  const comment2 = rows.find((r) => r.text.includes('秒は')).html;
  const color = (h) => [...h.matchAll(/color:([^;"]+)/g)].at(-1)[1];
  assert.equal(color(comment1), color(comment2));
  const vue = out[1].hunks[0].rows[0].html;
  assert.match(vue, /&lt;/);
  assert.equal(langOf('a/b.tsx'), 'tsx');
  assert.equal(langOf('LICENSE'), 'text');
});

test('仕様を文に分ける', () => {
  const s = splitSpec(read('problems/demo-0002.md').split('---').slice(2).join('---'));
  assert.deepEqual(s.map((x) => x.text), [
    '検索', '検索語の前後の空白は無視する。', '検索語が空のときは、すべての項目を返す。', '大文字と小文字は区別しない。', '強調表示', '一致した部分を mark 要素で囲んで表示する。',
  ]);
  assert.ok(s[0].heading);
  assert.deepEqual(splitSpec('<!-- メモ -->\n- First item. Second one.').map((x) => x.text), ['First item.', 'Second one.']);
});

test('メンションを見つけて除く（コード・メールは残す）', () => {
  const t = '@alice see `@vue/runtime` and mail a@b.com, cc @org/team.\n```\n@inside\n```';
  assert.deepEqual(findMentions(t), ['@alice', '@org/team']);
  assert.equal(stripMentions(t), ' see `@vue/runtime` and mail a@b.com, cc .\n```\n@inside\n```');
});

test('答えの突き合わせ', () => {
  const ok = answerSchema.parse(JSON.parse(read('answers/demo-0001.json')));
  const ctx = { id: 'demo-0001', mode: 'normal', files, perspectiveSlugs: ['async-cleanup', 'workaround-removal'], specCount: 0 };
  assert.deepEqual(checkAnswer(ok, ctx), []);
  const bad = answerSchema.parse({
    id: 'demo-0009',
    items: [
      { file: 'src/useClock.ts', line: 99, perspective: 'nope', note: '@bob が言うには' },
      { file: null, line: 3, spec_ref: 1, perspective: 'async-cleanup', note: 'x' },
      { file: null, line: null, perspective: 'async-cleanup', note: 'x' },
    ],
  });
  const errors = checkAnswer(bad, ctx);
  assert.equal(errors.length, 7, errors.join('\n'));
});

test('陳腐化アラートと並び順', () => {
  const now = new Date('2026-11-27T00:00:00Z');
  assert.equal(isStale('2025-11', 12, now), true);
  assert.equal(isStale('2025-12', 12, now), false);
  const list = [
    { slug: 'b', title: 'B', category: 'async', look_at: 'b', examples: [{}] },
    { slug: 'a', title: 'A', category: 'a11y', look_at: 'a', examples: [] },
    { slug: 'c', title: 'C', category: 'ui', look_at: 'c', examples: [{}, {}] },
  ];
  assert.deepEqual(sortPerspectives(list).map((p) => p.slug), ['c', 'b', 'a']);
  assert.match(checklistMarkdown(list), /- \[ \] \*\*C\*\*（UIとインタラクション）: c/);
});

test('リンクとアンカーの確認', async () => {
  assert.ok(hasAnchor('<h2 id="stopping-a-watcher">', 'stopping-a-watcher'));
  assert.ok(!hasAnchor('<h2 id="stopping-a-watcher-2">', 'stopping-a-watcher'));
  const fake = (status, body = '') => async () => ({ ok: status < 400, status, text: async () => body });
  assert.equal(await checkLink('https://x.test/a#b', { fetchImpl: fake(200, '<a name="b">') }), null);
  assert.match(await checkLink('https://x.test/a#c', { fetchImpl: fake(200, '<a name="b">') }), /アンカー/);
  assert.equal(await checkLink('https://x.test/a', { fetchImpl: fake(404) }), 'HTTP 404');
});

test('仕様照合モードの規則：spec_ref は仕様との整合の指摘だけ、仕様とのずれの指摘が1件以上', () => {
  const files2 = parseDiff(read('diffs/1111111111111111111111111111111111111111...3333333333333333333333333333333333333333.diff'));
  const categories = { 'spec-general': 'spec', 'async-cleanup': 'async' };
  const ctx = { id: 'demo-0002', mode: 'spec', files: files2, perspectiveSlugs: Object.keys(categories), specCount: 6, categories };
  const ok = answerSchema.parse({ id: 'demo-0002', items: [
    { file: 'src/search.ts', line: 3, spec_ref: 3, perspective: 'spec-general', note: 'x' },
    { file: 'src/search.ts', line: 1, perspective: 'async-cleanup', note: 'y' },
  ] });
  assert.deepEqual(checkAnswer(ok, ctx), []);
  const wrongRef = answerSchema.parse({ id: 'demo-0002', items: [
    { file: 'src/search.ts', line: 3, spec_ref: 3, perspective: 'async-cleanup', note: 'x' },
  ] });
  const errors = checkAnswer(wrongRef, ctx);
  assert.equal(errors.length, 2, errors.join('\n'));
  // categories を渡さないとき（古い呼び出し）は、この規則を確かめない
  assert.deepEqual(checkAnswer(wrongRef, { ...ctx, categories: undefined }), []);
});

test('確かめるリンクを、同じURLは1回にまとめて集める', () => {
  const links = collectLinks({
    answers: [
      { id: 'a-0001', items: [{ docs: [{ url: 'https://x.test/1' }] }, { docs: [{ url: 'https://x.test/2' }] }] },
      { id: 'a-0002', items: [{ docs: [{ url: 'https://x.test/1' }] }] },
    ],
    perspectives: [{ slug: 'p', examples: [{ docs: 'https://x.test/2' }, {}] }, { slug: 'q' }],
  });
  assert.equal(links.size, 2);
  assert.deepEqual([...links.get('https://x.test/1').answers], ['a-0001', 'a-0002']);
  assert.deepEqual([...links.get('https://x.test/2').perspectives], ['p']);
});

test('切れたリンクの報告に、答えのURLを書かない', () => {
  assert.match(linkReport([], 3), /3 件は、すべて生きていました/);
  const report = linkReport(
    [
      { url: 'https://secret.test/answer', problem: 'HTTP 404', answers: new Set(['a-0001']), perspectives: new Set() },
      { url: 'https://public.test/doc', problem: 'HTTP 410', answers: new Set(['a-0001']), perspectives: new Set(['p']) },
    ],
    5,
  );
  assert.match(report, /a-0001：2 件/);
  assert.match(report, /p：https:\/\/public\.test\/doc（HTTP 410）/);
  assert.doesNotMatch(report, /secret\.test/);
});
