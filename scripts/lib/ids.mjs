// 使用済みの問題ID（今ある問題と、取り下げたお題）。連番を決めるときに使う
import fs from 'node:fs/promises';
import { paths } from '../../src/lib/paths.mjs';
import { parseRetiredIds } from './pr.mjs';

export async function usedIds() {
  const existing = (await fs.readdir(paths.problems).catch(() => []))
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.replace(/\.md$/, ''));
  const retired = parseRetiredIds(await fs.readFile(paths.retiredIds, 'utf8').catch(() => ''));
  return { existing, all: [...existing, ...retired] };
}
