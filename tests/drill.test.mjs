import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drillPaths, prBody, prTitle, answerComments, findLeaks, isPermissive, metaReadme, ANSWER_MARKER, SPEC_FILE, problemUrlOf } from '../scripts/lib/drill.mjs';

const problem = (mode) => ({ id: 'vite-0001', mode, source: { repo: 'vitejs/vite', url: 'https://github.com/vitejs/vite/pull/1' }, perspectives: ['a'] });

test('練習用ブランチに置くファイル：.github/ は置かない', () => {
  const files = [
    { name: 'src/a.ts', oldName: 'src/a.ts', status: 'modified' },
    { name: 'src/new.ts', oldName: '/dev/null', status: 'added' },
    { name: 'src/gone.ts', oldName: 'src/gone.ts', status: 'deleted' },
    { name: 'src/b2.ts', oldName: 'src/b.ts', status: 'renamed' },
    { name: '.github/workflows/ci.yml', oldName: '.github/workflows/ci.yml', status: 'modified' },
    { name: 'docs/CODEOWNERS', oldName: '.github/CODEOWNERS', status: 'renamed' },
  ];
  assert.deepEqual(drillPaths(files), {
    base: ['src/a.ts', 'src/gone.ts', 'src/b.ts'],
    head: ['src/a.ts', 'src/new.ts', 'src/b2.ts'],
    excluded: ['.github/workflows/ci.yml', 'docs/CODEOWNERS'],
  });
});

test('ライセンス', () => {
  assert.ok(isPermissive('MIT') && isPermissive('Apache-2.0'));
  assert.ok(!isPermissive('GPL-3.0') && !isPermissive('NOASSERTION') && !isPermissive(undefined));
  assert.match(metaReadme(problem('normal'), { spdx: 'Apache-2.0', hasNotice: true }), /NOTICE/);
});

const docs = [{ key: 'S', title: '仕様', sentences: [
  { no: 1, ref: 'S1', text: '検索', block: 1, heading: true },
  { no: 2, ref: 'S2', text: '空なら全部返す。', block: 1, heading: false },
] }];

test('PRの本文には観点も元のPRも書かない。仕様は番号付きの文にして本文に載せる', () => {
  const body = prBody(problem('spec'), { siteUrl: problemUrlOf('tttdddkkk/review-drill', 'vite-0001'), excluded: ['.github/x.yml'], docs });
  assert.match(body, /\/答え合わせ/);
  assert.match(body, /## 仕様\n\n### 仕様\n\n- \*\*S1\*\* ■ 検索\n- \*\*S2\*\* 空なら全部返す。/);
  assert.doesNotMatch(body, new RegExp(SPEC_FILE));
  assert.match(body, /https:\/\/tttdddkkk\.github\.io\/review-drill\/problems\/vite-0001\//);
  assert.doesNotMatch(body, /vitejs\/vite/);
  assert.equal(prTitle(problem('normal')), '練習 vite-0001（通常モード）');
  assert.equal(prTitle(problem('spec')), '練習 vite-0001（仕様照合モード・仕様書と実装）');
  assert.deepEqual(findLeaks({ body, title: prTitle(problem('spec')) }, 'tttdddkkk/review-drill'), []);
});

test('答えのコメント：行・ファイル全体・仕様・置いていないファイル', () => {
  const item = (o) => ({ file: 'src/a.ts', line: 3, side: 'RIGHT', spec_ref: null, specLabel: null, perspective: 'a', perspectiveTitle: 'A', lookAt: '見る', note: '問題', docs: [], ...o });
  const answer = {
    perspectives: ['a'],
    items: [
      item({ docs: [{ title: 'MDN', url: 'https://developer.mozilla.org/', checked: '2026-11' }] }),
      item({ line: 5, side: 'LEFT', file: 'src/gone.ts' }),
      item({ line: null }),
      item({ file: null, line: null, spec_ref: 2, specLabel: '仕様 S2', perspective: 'b' }),
      item({ file: '.github/workflows/ci.yml' }),
    ],
  };
  const ctx = {
    mode: 'spec',
    siteUrl: 'https://x.test/p/',
    perspectiveUrl: (s) => `https://x.test/perspectives/${s}/`,
    checklist: [{ slug: 'a', title: 'A', look_at: 'a' }, { slug: 'b', title: 'B', look_at: 'b' }, { slug: 'c', title: 'C', look_at: 'c' }],
    placed: ['src/a.ts', 'src/gone.ts'],
  };
  // 以前の練習用のPR（DRILL_SPEC.md がある）では、仕様の文への指摘をそのファイルの行に付ける
  const { inline, summary } = answerComments(answer, { ...ctx, specFile: true });
  assert.deepEqual(inline.map(({ body, ...w }) => w), [
    { path: 'src/a.ts', line: 3, side: 'RIGHT' },
    { path: 'src/gone.ts', line: 5, side: 'LEFT' },
    { path: 'src/a.ts', subject_type: 'file' },
    { path: SPEC_FILE, line: 2, side: 'RIGHT' },
  ]);
  assert.match(inline[0].body, /\[MDN\]\(https:\/\/developer\.mozilla\.org\/\)/);
  assert.ok(summary.startsWith(ANSWER_MARKER));
  assert.match(summary, /実際の指摘 5 件/);
  assert.match(summary, /- \[ \] ★ \[A\]/);
  assert.match(summary, /- \[ \] \[C\]/);
  assert.match(summary, /行コメントにしていません/);
  assert.match(summary, /`仕様 S2`/);

  // 今の練習用のPR（仕様は本文）では、仕様の文への指摘は行コメントにせず、まとめに書く
  const now = answerComments(answer, ctx);
  assert.equal(now.inline.length, 3);
  assert.match(now.summary, /本文の番号で示しています/);
});

test('設計書だけのお題のPR：コードの変更がないことと、設計書を本文に載せることを書く', () => {
  const p = { id: 'orig-0009', mode: 'spec', format: 'docs', source: { kind: 'original', tech: 'React' } };
  const twoDocs = [
    { key: 'A', title: '画面設計書', sentences: [{ no: 1, ref: 'A1', text: '名前は必須。', block: 1, heading: false }] },
    { key: 'B', title: 'I/F定義書', sentences: [{ no: 1, ref: 'B1', text: 'name は任意。', block: 1, heading: false }] },
  ];
  const body = prBody(p, { siteUrl: 'https://x.test/', excluded: [], docs: twoDocs });
  assert.equal(prTitle(p), '練習 orig-0009（仕様照合モード・複数の設計書）');
  assert.match(body, /コードの変更はありません/);
  assert.match(body, /## 設計書\n\n### 画面設計書\n\n- \*\*A1\*\* 名前は必須。\n\n### I\/F定義書\n\n- \*\*B1\*\* name は任意。/);
  assert.match(body, /設計書は、練習のために Claude/);
  assert.doesNotMatch(body, /Files changed/);
});

test('投稿前の確認：元のPRへの参照とメンションを見つける', () => {
  const errors = findLeaks({ a: 'see vitejs/vite#12', b: 'cc @someone', c: 'ok' }, 'tttdddkkk/review-drill');
  assert.equal(errors.length, 2);
});
