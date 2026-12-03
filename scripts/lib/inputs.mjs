// お題の依頼の入力（手動実行の入力欄、メンションから読み取った値）の扱い。
// OSS のお題（request.mjs）とオリジナルのお題（original.mjs）が共通で使う。
import { sortPerspectives } from '../../src/lib/site.mjs';

export const AUTO = 'auto';
/** 1回の依頼で作れる問題の数の上限 */
export const MAX_COUNT = 5;

export const val = (v) => (v ?? '').trim();
/** 空か auto なら初期値を使う */
export const isAuto = (v) => val(v) === '' || val(v) === AUTO;

/** 問題の数。auto なら fallback */
export function parseCount(input, fallback) {
  if (isAuto(input)) return fallback;
  const count = Number(val(input));
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new Error(`count は 1〜${MAX_COUNT} の整数です: ${val(input)}`);
  }
  return count;
}

/** 今までの問題がいちばん少ないもの（同じなら options の順で先のもの） */
export function leastUsed(options, countOf) {
  return options.reduce((best, o) => (countOf(o) < countOf(best) ? o : best), options[0]);
}

/** first から始めて、i 番目の問題に割り当てるもの（options を順番に回す） */
export function rotateFrom(options, first, i) {
  return options[(options.indexOf(first) + i) % options.length];
}

/**
 * 優先する観点。auto なら pool を具体例が多い（よく見落とす）順に並べて limit 件まで、指定なら観点図鑑にあるかを確かめる
 * @param {string | undefined} input
 * @param {{ perspectives: { slug: string, examples: unknown[] }[], pool: { slug: string, examples: unknown[] }[], limit?: number }} ctx
 */
export function preferredPerspectives(input, { perspectives, pool, limit = Infinity }) {
  if (isAuto(input)) return sortPerspectives(pool).slice(0, limit).map((p) => p.slug);
  const slug = val(input);
  if (!perspectives.some((p) => p.slug === slug)) throw new Error(`観点 ${slug} が観点図鑑にありません`);
  return [slug];
}
