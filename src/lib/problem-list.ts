// 問題一覧（トップページ）に出すデータの組み立て。
// 出すのは答えのヒントにならない情報だけ（観点は答えの一部なので出さない）。
import { getProblems, getFiles, getAnswer } from './problems';
import { sourceLabel } from './schema.mjs';
import { formatOf, FORMATS } from './spec.mjs';

export const MODE_LABELS = { normal: '通常', spec: '仕様照合' } as const;
export const MODES = ['normal', 'spec'] as const;

const fmt = (d: Date) => d.toISOString().slice(0, 10);

/** 新しい日付が上。同じ日に追加した問題は、リポジトリ → ID の順 */
export async function getProblemRows() {
  const problems = (await getProblems()).sort(
    (a, b) =>
      b.data.created.getTime() - a.data.created.getTime() ||
      sourceLabel(a.data.source).localeCompare(sourceLabel(b.data.source)) ||
      a.id.localeCompare(b.id),
  );
  return Promise.all(
    problems.map(async (p) => {
      const files = await getFiles(p);
      let add = 0;
      let del = 0;
      for (const f of files) {
        for (const h of f.hunks) {
          for (const r of h.rows) {
            if (r.kind === 'add') add++;
            else if (r.kind === 'del') del++;
          }
        }
      }
      return {
        id: p.id,
        mode: p.data.mode,
        // 仕様照合モードの形式（仕様書と実装、複数の設計書 など）
        formatLabel: formatOf(p.data) ? FORMATS[formatOf(p.data)!].label : null,
        repo: sourceLabel(p.data.source),
        created: fmt(p.data.created),
        fileCount: files.length,
        add,
        del,
        hasAnswer: (await getAnswer(p)) !== null,
      };
    }),
  );
}

export type ProblemRow = Awaited<ReturnType<typeof getProblemRows>>[number];
