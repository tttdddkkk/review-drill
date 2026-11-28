import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveOriginalRequest, originalMarkdown, normalizeNoIndexDiff, checkLimits } from '../scripts/lib/original.mjs';
import { parseDiff } from '../src/lib/diff.mjs';
import { fileTextsFromDiff, metaReadme, prBody } from '../scripts/lib/drill.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { parse as parseYaml } from 'yaml';

const config = { originals: { techs: ['TypeScript', 'Vue 3', 'React'], max_files: 3, max_changed_lines: 10, max_issues: 3 } };
const perspectives = [
  { slug: 'spec-general', category: 'spec', examples: [] },
  { slug: 'spec-ambiguity', category: 'spec', examples: [] },
  { slug: 'async-cleanup', category: 'async', examples: [1] },
];
const orig = (tech) => ({ source: { kind: 'original', tech } });

test('オリジナルのお題の依頼：初期値は仕様照合モード、技術は少ないものから順に回す', () => {
  const r = resolveOriginalRequest({ count: '3' }, { config, problems: [orig('TypeScript')], perspectives });
  assert.deepEqual(r.problems, [
    { mode: 'spec', tech: 'Vue 3' },
    { mode: 'spec', tech: 'React' },
    { mode: 'spec', tech: 'TypeScript' },
  ]);
  assert.deepEqual(r.preferred_perspectives, ['spec-ambiguity', 'spec-general']);
  const n = resolveOriginalRequest({ mode: 'normal', tech: 'CSS' }, { config, problems: [], perspectives });
  assert.deepEqual(n.problems, [{ mode: 'normal', tech: 'CSS' }]);
  assert.deepEqual(n.preferred_perspectives, ['async-cleanup']);
  assert.throws(() => resolveOriginalRequest({ mode: 'x' }, { config, problems: [], perspectives }));
});

test('オリジナルのお題の問題ファイルはスキーマを満たす', () => {
  const md = originalMarkdown({ id: 'orig-0001', mode: 'spec', tech: 'Vue 3', created: '2026-11-28' });
  const p = problemSchema.parse(parseYaml(md.split('---')[1]));
  assert.deepEqual(p.source, { kind: 'original', tech: 'Vue 3' });
});

const NOINDEX = `diff --git a/head/src/new.ts b/head/src/new.ts
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/head/src/new.ts
@@ -0,0 +1 @@
+export const x = 1;
diff --git a/base/src/gone.ts b/base/src/gone.ts
deleted file mode 100644
index 2222222..0000000
--- a/base/src/gone.ts
+++ /dev/null
@@ -1 +0,0 @@
-old
diff --git a/base/src/a.ts b/head/src/a.ts
index 3333333..4444444 100644
--- a/base/src/a.ts
+++ b/head/src/a.ts
@@ -1,2 +1,3 @@
 one
-two
+TWO
+three
`;

test('git diff --no-index の差分をリポジトリ内のパスに直し、変更前と変更後を組み立てる', () => {
  const text = normalizeNoIndexDiff(NOINDEX);
  assert.doesNotMatch(text, /(a|b)\/(base|head)\//);
  const files = parseDiff(text);
  assert.deepEqual(files.map((f) => [f.name, f.status]), [['src/new.ts', 'added'], ['src/gone.ts', 'deleted'], ['src/a.ts', 'modified']]);
  const { base, head } = fileTextsFromDiff(files);
  assert.deepEqual([...base.keys()], ['src/gone.ts', 'src/a.ts']);
  assert.equal(base.get('src/a.ts'), 'one\ntwo\n');
  assert.equal(head.get('src/a.ts'), 'one\nTWO\nthree\n');
  assert.equal(head.get('src/new.ts'), 'export const x = 1;\n');
  assert.deepEqual(checkLimits(files, config.originals), []);
  assert.equal(checkLimits(files, { max_files: 2, max_changed_lines: 3 }).length, 2);
  assert.match(checkLimits([], config.originals)[0], /違いがありません/);
});

test('オリジナルのお題の練習用ブランチには、ライセンスの説明を書かない', () => {
  const p = { id: 'orig-0001', mode: 'normal', source: { kind: 'original', tech: 'React' } };
  assert.match(metaReadme(p), /オリジナルのコード/);
  const body = prBody(p, { siteUrl: 'https://x.test/', excluded: [] });
  assert.match(body, /オリジナルのコード/);
  assert.doesNotMatch(body, /ライセンス/);
});
