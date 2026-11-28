import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drillPaths, specFileText, prBody, prTitle, answerComments, findLeaks, isPermissive, metaReadme, ANSWER_MARKER, SPEC_FILE, problemUrlOf } from '../scripts/lib/drill.mjs';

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

test('仕様のファイルは n 行目が Sn', () => {
  const text = specFileText([
    { no: 1, text: '検索', heading: true },
    { no: 2, text: '空なら全部返す。', heading: false },
  ]);
  assert.deepEqual(text.trimEnd().split('\n'), ['S1 ■ 検索', 'S2 空なら全部返す。']);
});

test('PRの本文には観点も元のPRも書かない', () => {
  const body = prBody(problem('spec'), { siteUrl: problemUrlOf('tttdddkkk/review-drill', 'vite-0001'), excluded: ['.github/x.yml'] });
  assert.match(body, /\/答え合わせ/);
  assert.match(body, new RegExp(SPEC_FILE));
  assert.match(body, /https:\/\/tttdddkkk\.github\.io\/review-drill\/problems\/vite-0001\//);
  assert.doesNotMatch(body, /vitejs\/vite/);
  assert.equal(prTitle(problem('normal')), '練習 vite-0001（通常モード）');
  assert.deepEqual(findLeaks({ body, title: prTitle(problem('spec')) }, 'tttdddkkk/review-drill'), []);
});

test('答えのコメント：行・ファイル全体・仕様・置いていないファイル', () => {
  const item = (o) => ({ file: 'src/a.ts', line: 3, side: 'RIGHT', spec_ref: null, perspective: 'a', perspectiveTitle: 'A', lookAt: '見る', note: '問題', docs: [], ...o });
  const answer = {
    perspectives: ['a'],
    items: [
      item({ docs: [{ title: 'MDN', url: 'https://developer.mozilla.org/', checked: '2026-11' }] }),
      item({ line: 5, side: 'LEFT', file: 'src/gone.ts' }),
      item({ line: null }),
      item({ file: null, line: null, spec_ref: 2, perspective: 'b' }),
      item({ file: '.github/workflows/ci.yml' }),
    ],
  };
  const { inline, summary } = answerComments(answer, {
    mode: 'spec',
    siteUrl: 'https://x.test/p/',
    perspectiveUrl: (s) => `https://x.test/perspectives/${s}/`,
    checklist: [{ slug: 'a', title: 'A', look_at: 'a' }, { slug: 'b', title: 'B', look_at: 'b' }, { slug: 'c', title: 'C', look_at: 'c' }],
    placed: ['src/a.ts', 'src/gone.ts'],
  });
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
});

test('投稿前の確認：元のPRへの参照とメンションを見つける', () => {
  const errors = findLeaks({ a: 'see vitejs/vite#12', b: 'cc @someone', c: 'ok' }, 'tttdddkkk/review-drill');
  assert.equal(errors.length, 2);
});
