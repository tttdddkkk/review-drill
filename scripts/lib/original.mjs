// オリジナルのお題（SPEC 7「オリジナルのお題」）。決まった手順の部分を、テストできる関数にしている。

const MAX_COUNT = 5;
const val = (v) => (v ?? '').trim();
const isAuto = (v) => val(v) === '' || val(v) === 'auto';

/**
 * オリジナルのお題の依頼内容を決める。
 * モードは、仕様照合モードの主な作り方なので、初期値は仕様照合（spec）。題材の技術は、問題が少ないものから順番に回す
 * @param {{ mode?: string, tech?: string, perspective?: string, count?: string }} inputs
 * @param {{ originals: { techs: string[], max_files: number, max_changed_lines: number, max_issues: number } }} config
 * @param {{ source: { kind?: string, tech?: string } }[]} problems
 * @param {{ slug: string, category: string, examples: unknown[] }[]} perspectives
 */
export function resolveOriginalRequest(inputs, { config, problems, perspectives }) {
  const { techs, max_files, max_changed_lines, max_issues } = config.originals;
  let mode = 'spec';
  if (!isAuto(inputs.mode)) {
    mode = val(inputs.mode);
    if (!['normal', 'spec'].includes(mode)) throw new Error(`mode は normal か spec です: ${mode}`);
  }
  let count = 1;
  if (!isAuto(inputs.count)) {
    count = Number(val(inputs.count));
    if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) throw new Error(`count は 1〜${MAX_COUNT} の整数です`);
  }
  let first;
  const autoTech = isAuto(inputs.tech);
  if (autoTech) {
    const n = (t) => problems.filter((p) => p.source?.kind === 'original' && p.source.tech === t).length;
    first = techs.reduce((best, t) => (n(t) < n(best) ? t : best), techs[0]);
  } else {
    first = val(inputs.tech);
  }
  // 観点：仕様照合モードは「仕様との整合」のカテゴリの観点から、通常モードは具体例が多い観点から選ぶ
  let preferred;
  if (isAuto(inputs.perspective)) {
    const pool = mode === 'spec' ? perspectives.filter((p) => p.category === 'spec') : perspectives.filter((p) => p.examples.length > 0);
    preferred = [...pool].sort((a, b) => b.examples.length - a.examples.length || a.slug.localeCompare(b.slug)).slice(0, 3).map((p) => p.slug);
  } else {
    const slug = val(inputs.perspective);
    if (!perspectives.some((p) => p.slug === slug)) throw new Error(`観点 ${slug} が観点図鑑にありません`);
    preferred = [slug];
  }
  const start = techs.indexOf(first);
  const slots = Array.from({ length: count }, (_, i) => ({
    mode,
    tech: autoTech ? techs[(start + i) % techs.length] : first,
  }));
  return { problems: slots, preferred_perspectives: preferred, limits: { max_files, max_changed_lines, max_issues }, count };
}

/** オリジナルのお題の問題ファイル（本文は、仕様照合モードなら Claude が仕様を書く） */
export function originalMarkdown({ id, mode, tech, created }) {
  const lines = [
    '---',
    `id: ${id}`,
    `mode: ${mode}`,
    'source:',
    '  kind: original',
    `  tech: ${JSON.stringify(tech)}`,
    'perspectives: []',
    `created: ${created}`,
    '---',
  ];
  if (mode === 'spec') lines.push('<!-- ここに短い仕様書を書く。1文に1つの要件を書き、文は「。」で終える -->');
  return lines.join('\n') + '\n';
}

/**
 * `git diff --no-index` の出力（base/ と head/ のディレクトリを比べたもの）を、リポジトリ内のパスの差分に直す
 * 例：a/base/src/x.ts → a/src/x.ts
 */
export function normalizeNoIndexDiff(text) {
  return text
    // 追加・削除のファイルでは、見出しの両側が同じ側（head/ か base/）になる
    .replace(/^diff --git a\/(?:base|head)\/(\S+) b\/(?:base|head)\/(\S+)$/gm, 'diff --git a/$1 b/$2')
    .replace(/^--- a\/base\//gm, '--- a/')
    .replace(/^\+\+\+ b\/head\//gm, '+++ b/')
    .replace(/^(rename from |rename to )(?:base|head)\//gm, '$1');
}

/** 差分の規模が上限に収まっているか。問題点の一覧を返す */
export function checkLimits(files, { max_files, max_changed_lines }) {
  const errors = [];
  if (files.length === 0) errors.push('変更前と変更後に違いがありません');
  if (files.length > max_files) errors.push(`変更ファイルが ${files.length} 個あります（上限 ${max_files}）`);
  const changed = files.reduce((n, f) => n + f.hunks.reduce((m, h) => m + h.rows.filter((r) => r.kind !== 'ctx').length, 0), 0);
  if (changed > max_changed_lines) errors.push(`変更行が ${changed} 行あります（上限 ${max_changed_lines}）`);
  return errors;
}
