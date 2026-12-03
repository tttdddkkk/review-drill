import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDiff, hasLine } from '../src/lib/diff.mjs';
import { highlightFiles, langOf } from '../src/lib/highlight.mjs';
import { splitSpec, splitDocs, specRefLabel, parseSpecRef, numberedDocs, hasCode } from '../src/lib/spec.mjs';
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
  const ctx = { id: 'demo-0001', mode: 'normal', files, perspectiveSlugs: ['async-cleanup', 'workaround-removal'], docs: [] };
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
  const docs = splitDocs({ mode: 'spec' }, read('problems/demo-0002.md').split('---').slice(2).join('---'));
  const ctx = { id: 'demo-0002', mode: 'spec', files: files2, perspectiveSlugs: Object.keys(categories), docs, categories };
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

test('仕様照合モードの文書：形式ごとに、文書と番号の付け方が決まる', () => {
  // 形式を書いていない以前のお題は、仕様書と実装。文書は1つで S1, S2…
  const one = splitDocs({ mode: 'spec' }, '検索語は空白を除く。\n空なら全部返す。');
  assert.deepEqual(one.map((d) => [d.key, d.title, d.sentences.map((s) => s.ref)]), [['S', '仕様', ['S1', 'S2']]]);
  assert.deepEqual(splitDocs({ mode: 'normal' }, 'x'), []);
  // 複数の設計書は、# の見出しで文書を区切り、A, B… の記号を付ける。見出しの前の文は数えない
  const body = '<!-- メモ -->\n# 画面設計書\n\n名前は必須。\n## 入力\n名前は20文字まで。\n\n# I/F定義書\nname は任意。\n';
  const multi = splitDocs({ mode: 'spec', format: 'docs' }, body);
  assert.deepEqual(multi.map((d) => [d.key, d.title, d.sentences.map((s) => s.ref)]), [
    ['A', '画面設計書', ['A1', 'A2', 'A3']],
    ['B', 'I/F定義書', ['B1']],
  ]);
  assert.equal(specRefLabel('B1', multi), 'I/F定義書 B1');
  assert.equal(specRefLabel(2, one), '仕様 S2');
  assert.deepEqual(parseSpecRef('A12'), { key: 'A', no: 12 });
  assert.equal(parseSpecRef('a1'), null);
  assert.match(numberedDocs(multi), /### I\/F定義書\n\n- \*\*B1\*\* name は任意。/);
  assert.ok(hasCode({ mode: 'normal' }) && hasCode({ mode: 'spec' }) && hasCode({ mode: 'spec', format: 'docs-impl' }));
  assert.ok(!hasCode({ mode: 'spec', format: 'docs' }) && !hasCode({ mode: 'spec', format: 'spec-only' }));
});

test('仕様照合モードの規則：文書が複数なら spec_ref は "A3" の形、設計書だけのお題は差分のない指摘だけ', () => {
  const categories = { 'spec-general': 'spec' };
  const docs = splitDocs({ mode: 'spec', format: 'docs' }, '# 画面設計書\n名前は必須。\n# I/F定義書\nname は任意。\nid は数。');
  const ctx = { id: 'orig-0009', mode: 'spec', files: [], perspectiveSlugs: ['spec-general'], docs, categories };
  const ans = (items) => answerSchema.parse({ id: 'orig-0009', items: items.map((i) => ({ file: null, line: null, perspective: 'spec-general', note: 'x', ...i })) });
  assert.deepEqual(checkAnswer(ans([{ spec_ref: 'A1' }, { spec_ref: 'B2' }]), ctx), []);
  assert.match(checkAnswer(ans([{ spec_ref: 3 }]), ctx).join('\n'), /文書の記号と番号/);
  assert.match(checkAnswer(ans([{ spec_ref: 'B3' }]), ctx).join('\n'), /I\/F定義書 は全2文/);
  assert.match(checkAnswer(ans([{ spec_ref: 'C1' }]), ctx).join('\n'), /文書がありません/);
  assert.match(checkAnswer(ans([{ spec_ref: 'A1', file: 'src/a.ts' }]), ctx).join('\n'), /差分にありません/);
  // 文書が1つのお題では、文字列の spec_ref は使わない
  const one = splitDocs({ mode: 'spec', format: 'spec-only' }, '名前は必須。');
  assert.match(checkAnswer(ans([{ spec_ref: 'S1' }]), { ...ctx, docs: one }).join('\n'), /文の番号（数）/);
  assert.deepEqual(checkAnswer(ans([{ spec_ref: 1 }]), { ...ctx, docs: one }), []);
});

test('モードの表示名：仕様照合モードは形式も付ける', async () => {
  const { modeLabel, MODE_LABELS } = await import('../src/lib/spec.mjs');
  assert.equal(modeLabel({ mode: 'normal' }), '通常モード');
  assert.equal(modeLabel({ mode: 'spec' }), '仕様照合モード・仕様書と実装');
  assert.equal(modeLabel({ mode: 'spec', format: 'docs' }), '仕様照合モード・複数の設計書');
  assert.deepEqual(MODE_LABELS, { normal: '通常', spec: '仕様照合' });
});

test('問題の ID の形と、形式の一覧', async () => {
  const { ID_PATTERN, problemSchema } = await import('../src/lib/schema.mjs');
  const { FORMAT_KEYS } = await import('../src/lib/spec.mjs');
  for (const ok of ['vite-0001', 'orig-0012', 'react-spectrum-0003']) assert.ok(ID_PATTERN.test(ok), ok);
  for (const ng of ['Vite-0001', 'vite_0001', '-vite', 'vite-', 'vite--1', '../x', '']) assert.ok(!ID_PATTERN.test(ng), ng);
  const base = { id: 'orig-0001', mode: 'spec', source: { kind: 'original', tech: 'Vue 3' }, created: '2026-12-01' };
  for (const format of FORMAT_KEYS) assert.ok(problemSchema.safeParse({ ...base, format }).success, format);
  assert.ok(!problemSchema.safeParse({ ...base, format: 'other' }).success);
});

test('差分の追加行と削除行の数', async () => {
  const { countChanges } = await import('../src/lib/diff.mjs');
  const rows = (...kinds) => kinds.map((kind) => ({ kind }));
  assert.deepEqual(countChanges([{ hunks: [{ rows: rows('add', 'del', 'ctx', 'add') }] }, { hunks: [{ rows: rows('del') }] }]), { add: 2, del: 2 });
  assert.deepEqual(countChanges([]), { add: 0, del: 0 });
});

test('指摘の場所の表示', async () => {
  const { placeLabel } = await import('../src/lib/place.mjs');
  assert.equal(placeLabel({ file: 'a.ts', line: 3, side: 'RIGHT', specLabel: null }), 'a.ts:3');
  assert.equal(placeLabel({ file: 'a.ts', line: 3, side: 'LEFT', specLabel: null }), 'a.ts:3（変更前）');
  assert.equal(placeLabel({ file: 'a.ts', line: null, side: 'RIGHT', specLabel: '仕様 S2' }), 'a.ts ・ 仕様 S2');
  assert.equal(placeLabel({ file: null, line: null, side: 'RIGHT', specLabel: '画面設計書 A3' }), '画面設計書 A3');
});

test('答えを表示用の形にする：観点の名前と仕様の文の名前を足し、想定される観点も入れる', async () => {
  const { answerView, checkAnswer } = await import('../src/lib/answers.mjs');
  const perspectives = [{ slug: 'p1', title: '観点1', look_at: '見るところ1', category: 'spec' }];
  const docs = [{ key: 'S', title: '仕様', sentences: [{ no: 1 }, { no: 2 }] }];
  const answer = { id: 'x-0001', items: [{ file: null, line: null, side: 'RIGHT', spec_ref: 2, perspective: 'p1', note: 'n', docs: [] }] };
  const view = answerView(answer, { problemPerspectives: ['p1'], perspectives, docs });
  assert.deepEqual(view.perspectives, ['p1']);
  assert.deepEqual(
    { ...view.items[0], docs: undefined },
    { ...answer.items[0], docs: undefined, perspectiveTitle: '観点1', lookAt: '見るところ1', category: 'spec', specLabel: '仕様 S2' },
  );
  assert.throws(() => answerView({ ...answer, items: [{ ...answer.items[0], perspective: 'none' }] }, { problemPerspectives: [], perspectives, docs }), /観点図鑑にありません/);
  // 問題ファイルの perspectives が観点図鑑にあるかも確かめる
  const errors = checkAnswer(answer, { id: 'x-0001', mode: 'spec', files: [], perspectiveSlugs: ['p1'], docs, problemPerspectives: ['p1', 'gone'] });
  assert.deepEqual(errors, ['問題の perspectives にある gone が観点図鑑にありません']);
});

test('練習画面：コメントの置き場所と、答えの近くに自分のコメントがあるか', async () => {
  const { codeKey, fileKey, specKey, parseKey, hasNearbyComment } = await import('../src/lib/place.mjs');
  assert.deepEqual(parseKey(codeKey('a:b.ts', 'LEFT', 12)), { kind: 'code', file: 'a:b.ts', side: 'LEFT', line: 12 });
  assert.deepEqual(parseKey(fileKey('a.ts')), { kind: 'file', file: 'a.ts' });
  assert.deepEqual(parseKey(specKey(3)), { kind: 'spec', ref: 'S3' });
  const item = (o) => ({ file: 'a.ts', line: 10, side: 'RIGHT', spec_ref: null, note: '', ...o });
  const has = (o, ...keys) => hasNearbyComment(item(o), Object.fromEntries(keys.map((k) => [k, 'x'])));
  assert.ok(has({}, codeKey('a.ts', 'RIGHT', 13)));
  assert.ok(!has({}, codeKey('a.ts', 'RIGHT', 14)));
  assert.ok(!has({}, codeKey('b.ts', 'RIGHT', 10)));
  // ファイル全体への指摘：同じファイルのどこかにコメントがあればよい。名前が前方一致するだけの別ファイルは数えない
  assert.ok(has({ line: null }, fileKey('a.ts')));
  assert.ok(has({ line: null }, codeKey('a.ts', 'LEFT', 99)));
  assert.ok(!has({ line: null }, codeKey('a.ts:x', 'RIGHT', 1)));
  // 仕様の文と、食い違いの相手の文
  assert.ok(has({ file: null, line: null, spec_ref: 2 }, specKey(2)));
  assert.ok(has({ file: null, line: null, spec_ref: 'A1', note: 'B2 と食い違う' }, specKey('B2')));
  assert.ok(!has({ file: null, line: null, spec_ref: 'A1', note: 'B2 と食い違う' }, specKey('B3')));
});

test('チェックリストの分類：すべてのカテゴリが、ちょうど1つの分類に入る', async () => {
  const { CATEGORY_GROUPS, CATEGORY_LABELS } = await import('../src/lib/site.mjs');
  const { CATEGORIES } = await import('../src/lib/schema.mjs');
  const all = CATEGORY_GROUPS.flatMap((g) => g.categories);
  assert.deepEqual([...all].sort(), [...CATEGORIES].sort());
  assert.deepEqual(Object.keys(CATEGORY_LABELS).sort(), [...CATEGORIES].sort());
});
