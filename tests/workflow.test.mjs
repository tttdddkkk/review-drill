import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRequest, filterCandidates, searchQuery, hasMorePages } from '../scripts/lib/request.mjs';
import { checkPublishScope, checkRetireScope, findSourceRefs, checkPushedCommits, parsePorcelain, BOT } from '../scripts/lib/guard.mjs';

const config = { repos: ['vitejs/vite', 'vuejs/core', 'adobe/react-spectrum'], count: 1 };
const perspectives = [
  { slug: 'a', examples: [1] },
  { slug: 'b', examples: [1, 2, 3] },
  { slug: 'c', examples: [] },
];
const p = (id, repo, mode, created) => ({ id, source: { repo }, mode, created: new Date(created) });

test('初期値：リポジトリは1問ごとに回し、少ないリポジトリから始める。OSSは通常モードだけ', () => {
  const none = resolveRequest({}, { config, problems: [], perspectives });
  assert.deepEqual(none, { problems: [{ repo: 'vitejs/vite', mode: 'normal' }], fallback_repos: config.repos, preferred_perspectives: ['b', 'a'], count: 1 });
  const problems = [p('vite-0001', 'vitejs/vite', 'normal', '2026-11-01'), p('core-0001', 'vuejs/core', 'spec', '2026-11-02')];
  assert.deepEqual(resolveRequest({ repo: 'auto', perspective: 'auto', count: 'auto' }, { config, problems, perspectives }).problems, [{ repo: 'adobe/react-spectrum', mode: 'normal' }]);
  // 同じ日に作った問題が多くても、少ないリポジトリを選ぶ
  const sameDay = [p('vite-0001', 'vitejs/vite', 'normal', '2026-11-28'), p('core-0001', 'vuejs/core', 'spec', '2026-11-28'), p('core-0002', 'vuejs/core', 'spec', '2026-11-28')];
  assert.equal(resolveRequest({}, { config, problems: sameDay, perspectives }).problems[0].repo, 'adobe/react-spectrum');
  const many = [1, 2, 3].map((i) => p(`core-000${i}`, 'vuejs/core', 'spec', '2026-11-02')).concat(p('vite-0001', 'vitejs/vite', 'normal', '2026-11-01'));
  assert.deepEqual(resolveRequest({ count: '4' }, { config, problems: many, perspectives }).problems.map((x) => x.repo), ['adobe/react-spectrum', 'vitejs/vite', 'vuejs/core', 'adobe/react-spectrum']);
  assert.ok(resolveRequest({ count: '4' }, { config, problems: many, perspectives }).problems.every((x) => x.mode === 'normal'));
});

test('入力があればそれを使い、不正なら止める', () => {
  const r = resolveRequest({ repo: 'owner/x', perspective: 'c', count: '3' }, { config, problems: [], perspectives });
  assert.deepEqual(r, { problems: Array(3).fill({ repo: 'owner/x', mode: 'normal' }), fallback_repos: [], preferred_perspectives: ['c'], count: 3 });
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

test('検索結果に次のページがあるかは、件数と5ページの上限で決まる', () => {
  assert.equal(hasMorePages(1, 20), false);
  assert.equal(hasMorePages(1, 21), true);
  assert.equal(hasMorePages(2, 45), true);
  assert.equal(hasMorePages(4, 1000), true);
  assert.equal(hasMorePages(5, 1000), false);
  assert.equal(hasMorePages(1, 0), false);
});

test('メンションで読み取った依頼を、ワークフローの呼び出しに直す', async () => {
  const { mentionPlan } = await import('../scripts/lib/mention.mjs');
  const ctx = {
    config: { repos: ['vitejs/vite', 'vuejs/core'], count: 1, originals: { techs: ['Vue 3', 'React'] } },
    problems: [],
    perspectives: [{ slug: 'a11y-general', examples: [] }],
    ownRepo: 'me/review-drill',
    runsUrl: (w) => `https://github.com/me/review-drill/actions/workflows/${w}`,
  };
  const oss = mentionPlan({ kind: 'oss', repo: 'vitejs/vite', perspective: 'a11y-general', count: '1' }, ctx);
  assert.equal(oss.ok, true);
  assert.equal(oss.workflow, 'make-problem.yml');
  assert.deepEqual(oss.inputs, { repo: 'vitejs/vite', perspective: 'a11y-general', count: '1' });
  assert.match(oss.message, /actions\/workflows\/make-problem\.yml/);

  const orig = mentionPlan({ kind: 'original', mode: 'spec', tech: 'Vue 3' }, ctx);
  assert.equal(orig.ok, true);
  assert.equal(orig.workflow, 'make-original.yml');
  assert.deepEqual(orig.inputs, { mode: 'spec', format: 'auto', tech: 'Vue 3', perspective: 'auto', count: 'auto' });
  assert.equal(mentionPlan({ kind: 'original', format: 'docs' }, ctx).inputs.format, 'docs');
  assert.match(mentionPlan({ kind: 'original', format: 'x' }, ctx).message, /format は/);
  // 観点は答えの手がかりになるので、返信に書かない
  const withPerspective = mentionPlan({ kind: 'oss', perspective: 'a11y-general' }, ctx);
  assert.equal(withPerspective.inputs.perspective, 'a11y-general');
  assert.doesNotMatch(withPerspective.message, /a11y-general/);
  assert.match(withPerspective.message, /観点：指定あり/);
  assert.doesNotMatch(mentionPlan({ kind: 'oss' }, ctx).message, /観点/);

  // 手動実行と同じ検証で止める
  assert.match(mentionPlan({ kind: 'oss', perspective: 'nothing' }, ctx).message, /観点図鑑にありません/);
  assert.match(mentionPlan({ kind: 'oss', count: '9' }, ctx).message, /count は/);
  // OSS のお題にモードは指定できない
  assert.equal(mentionPlan({ kind: 'oss', mode: 'spec' }, ctx).ok, false);
  // 改行や記号を入力に入れない
  assert.equal(mentionPlan({ kind: 'original', tech: 'Vue\n3' }, ctx).ok, false);
  assert.equal(mentionPlan({ kind: 'original', tech: '$(rm -rf /)' }, ctx).ok, false);
  // 返信に元の PR への参照を書かない
  assert.equal(mentionPlan({ kind: 'original', tech: 'vuejs/core#123' }, ctx).ok, false);
  // 読み取れなかった理由は、メンションを含むときは書かない
  assert.match(mentionPlan({ kind: 'unknown', reason: '数が分かりません' }, ctx).message, /数が分かりません/);
  assert.doesNotMatch(mentionPlan({ kind: 'unknown', reason: '@someone に聞いて' }, ctx).message, /@someone/);
  assert.equal(mentionPlan(null, ctx).ok, false);
});

test('メンションで依頼したお題作りの結果を、IDとリンクだけで報告する', async () => {
  const { notifyMessage } = await import('../scripts/lib/notify.mjs');
  const base = {
    problemUrl: (id) => `https://me.github.io/review-drill/problems/${id}/`,
    runUrl: 'https://github.com/me/review-drill/actions/runs/1',
    ownRepo: 'me/review-drill',
  };
  const ok = notifyMessage({
    ...base,
    ids: ['orig-0004', 'orig-0005'],
    prs: { 'orig-0004': 'https://github.com/me/review-drill/pull/50', 'orig-0005': null },
    results: { generate: 'success', verify: 'success', publish: 'success' },
  });
  assert.match(ok, /お題ができました/);
  assert.match(ok, /orig-0004：\[問題ページ\]\(https:\/\/me\.github\.io\/review-drill\/problems\/orig-0004\/\)、\[練習用のPR\]\(https:\/\/github\.com\/me\/review-drill\/pull\/50\)/);
  assert.match(ok, /orig-0005：\[問題ページ\]\([^)]+\)$/m);
  assert.match(ok, /actions\/runs\/1/);

  const ng = notifyMessage({ ...base, ids: [], prs: {}, results: { generate: 'success', verify: 'failure', publish: 'skipped' } });
  assert.match(ng, /お題を作れませんでした/);
  assert.match(ng, /verify：failure、publish：skipped/);
  assert.doesNotMatch(ng, /generate/);

  // 元の PR への参照があれば報告しない
  assert.throws(() => notifyMessage({ ...base, ids: ['x'], prs: { x: 'https://github.com/other/repo/pull/1' }, results: {} }));
});

test('依頼の入力の共通部分：数・少ないものから回す・観点', async () => {
  const { parseCount, leastUsed, rotateFrom, preferredPerspectives, isAuto } = await import('../scripts/lib/inputs.mjs');
  assert.ok(isAuto(undefined) && isAuto('') && isAuto(' auto ') && !isAuto('1'));
  assert.equal(parseCount('auto', 2), 2);
  assert.equal(parseCount(' 3 ', 1), 3);
  for (const bad of ['0', '6', '1.5', 'x']) assert.throws(() => parseCount(bad, 1), /count は 1〜5 の整数です/);
  assert.equal(leastUsed(['a', 'b', 'c'], (x) => ({ a: 2, b: 1, c: 1 })[x]), 'b');
  assert.deepEqual([0, 1, 2, 3].map((i) => rotateFrom(['a', 'b', 'c'], 'b', i)), ['b', 'c', 'a', 'b']);
  const ps = [{ slug: 'x', examples: [1] }, { slug: 'y', examples: [1, 2] }, { slug: 'z', examples: [1] }];
  assert.deepEqual(preferredPerspectives('auto', { perspectives: ps, pool: ps, limit: 2 }), ['y', 'x']);
  assert.deepEqual(preferredPerspectives('z', { perspectives: ps, pool: [] }), ['z']);
  assert.throws(() => preferredPerspectives('nope', { perspectives: ps, pool: ps }), /観点図鑑にありません/);
});

test('取り下げのコミットは、問題ファイルの削除と retired-ids.txt への同じIDの書き足しだけを許す', () => {
  const retire = (files, added, removed = []) => ({
    sha: 'd'.repeat(40),
    authorEmail: BOT.email,
    message: 'お題を取り下げ',
    files,
    retiredIdsLines: { added, removed },
  });
  const D = (path) => ({ status: 'D', path });
  const M = (path) => ({ status: 'M', path });
  const RET = 'src/content/problems/retired-ids.txt';
  const check = (c) => checkPushedCommits([c], 'tttdddkkk/review-drill');
  assert.deepEqual(check(retire([D('src/content/problems/vite-0001.md'), M(RET)], ['vite-0001'])), []);
  assert.deepEqual(check(retire([D('src/content/problems/orig-0001.md'), D('src/content/problems/orig-0001.diff'), M(RET)], ['orig-0001'])), []);
  // 書き足したIDが消した問題と違う・足りない・行を消している
  assert.equal(check(retire([D('src/content/problems/vite-0001.md'), M(RET)], ['vite-0002'])).length, 1);
  assert.equal(check(retire([D('src/content/problems/vite-0001.md'), D('src/content/problems/vite-0002.md'), M(RET)], ['vite-0001'])).length, 1);
  assert.equal(check(retire([D('src/content/problems/vite-0001.md'), M(RET)], ['vite-0001'], ['core-0001'])).length, 1);
  // retired-ids.txt を変えない削除、問題ファイルのない差分の削除、ほかのファイルの変更
  assert.equal(check(retire([D('src/content/problems/vite-0001.md')], [])).length, 1);
  assert.equal(check(retire([D('src/content/problems/vite-0001.md'), D('src/content/problems/x-0001.diff'), M(RET)], ['vite-0001'])).length, 1);
  assert.equal(check(retire([D('src/content/problems/vite-0001.md'), D('src/content/perspectives/a.md'), M(RET)], ['vite-0001'])).length, 1);
  // 追加と取り下げを1つのコミットに混ぜない
  assert.equal(check(retire([D('src/content/problems/vite-0001.md'), { status: 'A', path: 'src/content/problems/vite-0002.md' }, M(RET)], ['vite-0001'])).length, 1);
});

test('取り下げの範囲を確かめる', () => {
  const ok = checkRetireScope({
    ids: ['orig-0001'],
    mainChanges: parsePorcelain(' D src/content/problems/orig-0001.md\n D src/content/problems/orig-0001.diff\n M src/content/problems/retired-ids.txt\n'),
    answerChanges: parsePorcelain(' D orig-0001.json\n'),
  });
  assert.deepEqual(ok, []);
  const bad = checkRetireScope({
    ids: ['vite-0001'],
    mainChanges: parsePorcelain(' D src/content/problems/vite-0002.md\n M src/content/problems/vite-0003.md\n'),
    answerChanges: parsePorcelain(' D vite-0002.json\n?? vite-0001.json\n'),
  });
  assert.equal(bad.length, 6, bad.join('\n'));
});

test('取り下げのスクリプト：問題・差分・答えを消して retired-ids.txt に書き足す', async () => {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const script = path.resolve('scripts/retire-problem.mjs');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'retire-'));
  const g = (args, cwd = dir) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const setup = async (root) => {
    await fs.mkdir(root, { recursive: true });
    g(['init', '-q'], root);
    g(['config', 'user.email', 't@example.com'], root);
    g(['config', 'user.name', 't'], root);
  };
  try {
    await setup(dir);
    const probs = path.join(dir, 'src/content/problems');
    await fs.mkdir(probs, { recursive: true });
    for (const f of ['a-0001.md', 'a-0002.md', 'b-0001.md', 'b-0001.diff']) await fs.writeFile(path.join(probs, f), 'x\n');
    await fs.writeFile(path.join(probs, 'retired-ids.txt'), '# c\nz-0001\n');
    g(['add', '-A']);
    g(['commit', '-qm', 'init']);
    const answers = path.join(dir, 'answers');
    await setup(answers);
    for (const f of ['a-0001.json', 'b-0001.json']) await fs.writeFile(path.join(answers, f), '{}');
    g(['add', '-A'], answers);
    g(['commit', '-qm', 'init'], answers);
    await fs.appendFile(path.join(dir, '.git/info/exclude'), 'answers/\n');

    const run = (...ids) => execFileSync('node', [script, ...ids], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
    assert.throws(() => run('a-9999'), /問題ファイルがありません/);
    assert.throws(() => run('z-0001'), /もう取り下げてあります/);
    assert.throws(() => run('Bad_ID'));
    assert.equal(run('a-0001', 'b-0001').trim(), 'a-0001 b-0001');
    assert.deepEqual((await fs.readdir(probs)).sort(), ['a-0002.md', 'retired-ids.txt']);
    assert.deepEqual(await fs.readdir(answers).then((l) => l.filter((f) => f.endsWith('.json'))), []);
    assert.equal(await fs.readFile(path.join(probs, 'retired-ids.txt'), 'utf8'), '# c\nz-0001\na-0001\nb-0001\n');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
