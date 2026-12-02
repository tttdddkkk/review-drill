// 問題 ID の連番。今ある問題と取り下げたお題の ID を数え、同じ ID を使い回さない
import fs from 'node:fs/promises';
import { paths } from '../../src/lib/paths.mjs';

/** 次の問題ID（<prefix>-0001 形式の連番） */
export function nextId(prefix, existingIds) {
  const nums = existingIds
    .map((id) => new RegExp(`^${prefix}-(\\d{4})$`).exec(id)?.[1])
    .filter(Boolean)
    .map(Number);
  return `${prefix}-${String(Math.max(0, ...nums) + 1).padStart(4, '0')}`;
}

/** 取り下げたお題のIDの一覧（# で始まる行と空行は読み飛ばす） */
export function parseRetiredIds(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/** 使用済みの問題ID（今ある問題と、取り下げたお題） */
export async function usedIds() {
  const existing = (await fs.readdir(paths.problems).catch(() => []))
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.replace(/\.md$/, ''));
  const retired = parseRetiredIds(await fs.readFile(paths.retiredIds, 'utf8').catch(() => ''));
  return { existing, all: [...existing, ...retired] };
}
