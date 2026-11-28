import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRequest, filterCandidates, searchQuery } from '../scripts/lib/request.mjs';
import { checkPublishScope, findSourceRefs, checkPushedCommits, parsePorcelain, BOT } from '../scripts/lib/guard.mjs';

const config = { repos: ['vitejs/vite', 'vuejs/core', 'adobe/react-spectrum'], count: 1 };
const perspectives = [
  { slug: 'a', examples: [1] },
  { slug: 'b', examples: [1, 2, 3] },
  { slug: 'c', examples: [] },
];
const p = (id, repo, mode, created) => ({ id, source: { repo }, mode, created: new Date(created) });

test('初期値：リポジトリは順番に回し、モードは交互、観点は具体例が多い順', () => {
  const none = resolveRequest({}, { config, problems: [], perspectives });
  assert.deepEqual(none, { problems: [{ repo: 'vitejs/vite', mode: 'normal' }], fallback_repos: config.repos, preferred_perspectives: ['b', 'a'], count: 1 });
  const problems = [p('vite-0001', 'vitejs/vite', 'normal', '2026-11-01'), p('core-0001', 'vuejs/core', 'spec', '2026-11-02')];
  const next = resolveRequest({ repo: 'auto', mode: 'auto', perspective: 'auto', count: 'auto' }, { config, problems, perspectives });
  assert.deepEqual(next.problems, [{ repo: 'adobe/react-spectrum', mode: 'normal' }]);
  const wrap = resolveRequest({}, { config, problems: [...problems, p('rs-0001', 'adobe/react-spectrum', 'normal', '2026-11-03')], perspectives });
  assert.deepEqual(wrap.problems, [{ repo: 'vitejs/vite', mode: 'spec' }]);
  // 同じ日に作った問題が多くても、少ないリポジトリを選ぶ
  const sameDay = [p('vite-0001', 'vitejs/vite', 'normal', '2026-11-28'), p('core-0001', 'vuejs/core', 'spec', '2026-11-28'), p('core-0002', 'vuejs/core', 'spec', '2026-11-28')];
  assert.equal(resolveRequest({}, { config, problems: sameDay, perspectives }).problems[0].repo, 'adobe/react-spectrum');
});

test('リポジトリとモードは1問ごとに回し、少ないほうから始める', () => {
  const many = [1, 2, 3].map((i) => p(`core-000${i}`, 'vuejs/core', 'spec', '2026-11-02')).concat(p('vite-0001', 'vitejs/vite', 'normal', '2026-11-01'));
  assert.deepEqual(resolveRequest({ count: '5' }, { config, problems: many, perspectives }).problems, [
    { repo: 'adobe/react-spectrum', mode: 'normal' },
    { repo: 'vitejs/vite', mode: 'spec' },
    { repo: 'vuejs/core', mode: 'normal' },
    { repo: 'adobe/react-spectrum', mode: 'spec' },
    { repo: 'vitejs/vite', mode: 'normal' },
  ]);
  const fewSpec = [p('a-0001', 'vitejs/vite', 'normal', '2026-11-01'), p('a-0002', 'vitejs/vite', 'normal', '2026-11-01')];
  assert.deepEqual(resolveRequest({ count: '3' }, { config, problems: fewSpec, perspectives }).problems.map((x) => x.mode), ['spec', 'normal', 'spec']);
});

test('入力があればそれを使い、不正なら止める', () => {
  const r = resolveRequest({ repo: 'owner/x', mode: 'spec', perspective: 'c', count: '3' }, { config, problems: [], perspectives });
  assert.deepEqual(r, { problems: Array(3).fill({ repo: 'owner/x', mode: 'spec' }), fallback_repos: [], preferred_perspectives: ['c'], count: 3 });
  assert.throws(() => resolveRequest({ repo: 'nope' }, { config, problems: [], perspectives }));
  assert.throws(() => resolveRequest({ perspective: 'zzz' }, { config, problems: [], perspectives }));
  assert.throws(() => resolveRequest({ count: '9' }, { config, problems: [], perspectives }));
});

test('候補から機械的に外せるものを外す', () => {
  const base = { html_url: 'u', user: { login: 'x', type: 'User' }, title: 'feat: x', changed_files: 3, commits: 4 };
  const prs = [
    base,
    { ...base, html_url: 'used' },
    { ...base, user: { login: 'renovate[bot]', type: 'Bot' } },
    { ...base, title: 'chore(deps): bump' },
    { ...base, title: 'fix typo in docs' },
    { ...base, changed_files: 30 },
    { ...base, commits: 1 },
  ];
  assert.equal(filterCandidates(prs, { usedUrls: ['used'] }).length, 1);
});

test('お題のpushは新しい問題と答えの追加だけ', () => {
  const ok = checkPublishScope({
    mainChanges: parsePorcelain('?? src/content/problems/vite-0001.md\n'),
    answerChanges: parsePorcelain('?? vite-0001.json\n'),
  });
  assert.deepEqual(ok, { ids: ['vite-0001'], errors: [] });
  const bad = checkPublishScope({
    mainChanges: parsePorcelain(' M src/content/problems/old.md\n?? src/content/perspectives/x.md\n?? src/content/problems/a-0001.md\n'),
    answerChanges: parsePorcelain('?? b-0001.json\n'),
  });
  assert.equal(bad.errors.length, 4, bad.errors.join('\n'));
  assert.match(checkPublishScope({ mainChanges: [], answerChanges: [] }).errors[0], /ありません/);
  // オリジナルのお題は差分ファイルも追加できる。問題ファイルのない差分は止める
  const orig = checkPublishScope({
    mainChanges: parsePorcelain('?? src/content/problems/orig-0001.md\n?? src/content/problems/orig-0001.diff\n?? src/content/problems/orig-0002.diff\n'),
    answerChanges: parsePorcelain('?? orig-0001.json\n'),
  });
  assert.deepEqual(orig.ids, ['orig-0001']);
  assert.deepEqual(orig.errors, ['orig-0002 の差分に対応する問題ファイルがありません']);
});

test('元のPR・Issueへの参照を見つける（自分のリポジトリは除く）', () => {
  const t = 'see https://github.com/vitejs/vite/pull/123 and vuejs/core#45, ours tttdddkkk/review-drill#3 https://github.com/tttdddkkk/review-drill/pull/2 issue #9 a/b.c#x';
  assert.deepEqual(findSourceRefs(t, 'tttdddkkk/review-drill'), ['github.com/vitejs/vite/pull/123', 'vuejs/core#45']);
  assert.deepEqual(findSourceRefs('Claude-Session: https://claude.ai/code/session_1'), []);
});

test('pushされたコミットを確かめる', () => {
  const commits = [
    { sha: 'a'.repeat(40), authorEmail: BOT.email, message: 'お題を追加: vite-0001', files: [{ status: 'A', path: 'src/content/problems/vite-0001.md' }] },
    { sha: 'b'.repeat(40), authorEmail: BOT.email, message: 'x', files: [{ status: 'M', path: 'scripts/x.mjs' }] },
    { sha: 'c'.repeat(40), authorEmail: 'me@example.com', message: 'fix vitejs/vite#1', files: [{ status: 'M', path: 'scripts/x.mjs' }] },
  ];
  const errors = checkPushedCommits(commits, 'tttdddkkk/review-drill');
  assert.equal(errors.length, 2, errors.join('\n'));
});

test('検索の条件：仕様照合モードはコメント数の条件をゆるめ、Issue の紐付きを加える', () => {
  assert.equal(searchQuery('a/b', 'normal'), 'repo:a/b is:pr is:merged review:changes_requested comments:>5');
  assert.equal(searchQuery('a/b', 'spec'), 'repo:a/b is:pr is:merged review:changes_requested comments:>=3 linked:issue');
});
