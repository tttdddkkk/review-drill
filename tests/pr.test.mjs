import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePrUrl, firstReview, decideHeadSha, rawAnswer, draftAnswer, idPrefix, problemMarkdown, selectionWarnings } from '../scripts/lib/pr.mjs';
import { nextId, parseRetiredIds } from '../scripts/lib/ids.mjs';
import { parseDiff } from '../src/lib/diff.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { parse as parseYaml } from 'yaml';

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
const commit = (sha, date) => ({ sha, commit: { committer: { date } } });
const user = (login, type = 'User') => ({ login, type });
const diff = parseDiff(fs.readFileSync(new URL('./fixtures/diffs/1111111111111111111111111111111111111111...2222222222222222222222222222222222222222.diff', import.meta.url), 'utf8'));

test('PRのURLを読む', () => {
  assert.deepEqual(parsePrUrl('https://github.com/vitejs/vite/pull/12345'), { owner: 'vitejs', repo: 'vite', number: 12345 });
  assert.deepEqual(parsePrUrl('https://github.com/vuejs/core/pull/7/files'.replace('/files', '')).number, 7);
  assert.throws(() => parsePrUrl('https://github.com/vitejs/vite/issues/1'));
});

test('最初のレビューは作者とbotを除いた最も早いもの', () => {
  const reviews = [
    { user: user('author'), submitted_at: '2026-01-01T00:00:00Z', commit_id: A },
    { user: user('ci[bot]', 'Bot'), submitted_at: '2026-01-01T01:00:00Z', commit_id: A },
    { user: user('r2'), submitted_at: '2026-01-03T00:00:00Z', commit_id: B },
    { user: user('r1'), submitted_at: '2026-01-02T00:00:00Z', commit_id: A },
    { user: user('r0'), state: 'PENDING', commit_id: A },
  ];
  assert.equal(firstReview(reviews, 'author').user.login, 'r1');
  assert.equal(firstReview([reviews[0]], 'author'), null);
});

test('head_sha は最初のレビューより前の最後のコミット', () => {
  const commits = [commit(A, '2026-01-01T00:00:00Z'), commit(B, '2026-01-02T00:00:00Z'), commit(C, '2026-01-04T00:00:00Z')];
  const r = decideHeadSha(commits, { submitted_at: '2026-01-03T00:00:00Z', commit_id: B });
  assert.equal(r.sha, B);
  assert.equal(r.fixCommits, 1);
  assert.deepEqual(r.warnings, []);
});

test('force-pushで履歴が消えているPRは扱わない', () => {
  const commits = [commit(C, '2026-01-04T00:00:00Z')];
  assert.throws(() => decideHeadSha(commits, { submitted_at: '2026-01-03T00:00:00Z', commit_id: A }), /force-push/);
});

test('修正コミットがないPRと、日時とレビュー対象が食い違うPRは警告する', () => {
  const commits = [commit(A, '2026-01-01T00:00:00Z'), commit(B, '2026-01-02T00:00:00Z')];
  const r = decideHeadSha(commits, { submitted_at: '2026-01-03T00:00:00Z', commit_id: A });
  assert.equal(r.sha, B);
  assert.equal(r.warnings.length, 2);
});

test('答えの元データは head_sha に付いたレビュアーのコメントだけを採り、メンションを除く', () => {
  const H = '2'.repeat(40);
  const comments = [
    { id: 1, user: user('r1'), path: 'src/useClock.ts', original_line: 6, side: 'RIGHT', original_commit_id: H, body: '@author ここで止めていない' },
    { id: 2, user: user('author'), in_reply_to_id: 1, body: 'thanks @r1!' },
    { id: 3, user: user('r1'), path: 'src/useClock.ts', original_line: 8, side: 'LEFT', original_commit_id: H, body: '消してよい？' },
    { id: 4, user: user('r1'), path: 'src/useClock.ts', original_line: 99, side: 'RIGHT', original_commit_id: H, body: '外' },
    { id: 5, user: user('r1'), path: 'src/useClock.ts', original_line: 6, side: 'RIGHT', original_commit_id: 'f'.repeat(40), body: '後のコミット' },
    { id: 6, user: user('author'), path: 'src/useClock.ts', original_line: 6, original_commit_id: H, body: '自分のメモ' },
    { id: 7, user: user('r1'), path: 'src/Clock.vue', subject_type: 'file', original_commit_id: H, body: 'ファイル全体' },
  ];
  const reviews = [{ user: user('r1'), commit_id: H, state: 'CHANGES_REQUESTED', body: 'cc @someone 全体的に' }];
  const raw = rawAnswer({ id: 'x-0001', author: 'author', headSha: H, comments, reviews, files: diff });
  assert.equal(raw.items.length, 4);
  assert.equal(raw.items[0].body, ' ここで止めていない');
  assert.deepEqual(raw.items[0].replies, ['thanks !']);
  assert.deepEqual(raw.items.map((i) => i.in_diff), [true, true, false, true]);
  assert.equal(raw.items[3].line, null);
  assert.equal(raw.excluded.later_commits, 1);
  assert.equal(raw.general[0].body, 'cc 全体的に');
  const draft = draftAnswer(raw);
  assert.equal(draft.items.length, 3);
  assert.equal(JSON.stringify(draft).includes('止めて'), false, '下書きにコメント本文を入れない');
});

test('問題IDの連番', () => {
  assert.equal(nextId('vite', ['vite-0001', 'vite-0003', 'core-0009']), 'vite-0004');
  assert.equal(nextId('vite', []), 'vite-0001');
  assert.equal(idPrefix('react-spectrum'), 'react-spectrum');
  assert.equal(idPrefix('Some.Repo'), 'some-repo');
});

test('問題のメタ情報はスキーマを満たし、数字だけのSHAも文字列になる', () => {
  const md = problemMarkdown({ id: 'vite-0001', mode: 'spec', owner: 'vitejs', repo: 'vite', number: 1, baseSha: '1'.repeat(40), headSha: '1234567e12' + '0'.repeat(30), created: '2026-11-27' });
  const fm = parseYaml(md.split('---')[1]);
  const p = problemSchema.parse(fm);
  assert.equal(p.source.base_sha, '1'.repeat(40));
  assert.match(md, /<!-- 紐付いたIssue/);
});

test('選別の目安に合わないPRを警告する', () => {
  const pr = { user: user('dependabot[bot]', 'Bot'), title: 'chore(deps): update vite', merged_at: '2026-01-01' };
  assert.equal(selectionWarnings({ pr, files: [] }).length, 2);
});

test('取り下げたお題のIDの一覧を読み、連番で使い回さない', () => {
  const retired = parseRetiredIds('# コメント\n\ncore-0009\n  core-0001  \n');
  assert.deepEqual(retired, ['core-0009', 'core-0001']);
  assert.equal(nextId('core', ['core-0005', ...retired]), 'core-0010');
});
