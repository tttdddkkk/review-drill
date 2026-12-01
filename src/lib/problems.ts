// ページと答えのエンドポイントが共有する、ビルド時のデータ組み立て。
import { getCollection, type CollectionEntry } from 'astro:content';
import { loadProblemDiff, parseDiff } from './diff.mjs';
import { highlightFiles } from './highlight.mjs';
import { splitDocs, specRefLabel } from './spec.mjs';
import { readAnswer, checkAnswer, answerFile } from './answers.mjs';
import { sortPerspectives } from './site.mjs';

export type Problem = CollectionEntry<'problems'>;
export type Perspective = CollectionEntry<'perspectives'>['data'];

export async function getProblems(): Promise<Problem[]> {
  const list = await getCollection('problems');
  for (const p of list) {
    if (p.id !== p.data.id) {
      throw new Error(`問題のファイル名と id が違います: ${p.id}.md / id: ${p.data.id}`);
    }
  }
  return list.sort((a, b) => b.data.created.getTime() - a.data.created.getTime() || a.id.localeCompare(b.id));
}

export async function getPerspectives(): Promise<Perspective[]> {
  const list = (await getCollection('perspectives')).map((e) => e.data);
  for (const p of list) {
    if (list.filter((x) => x.slug === p.slug).length > 1) throw new Error(`観点の slug が重複しています: ${p.slug}`);
  }
  return sortPerspectives(list);
}

const diffCache = new Map<string, Promise<ReturnType<typeof parseDiff>>>();

/** 差分を取得・解析・ハイライトする（1回のビルドの中では1度だけ） */
export function getFiles(problem: Problem) {
  const { source } = problem.data;
  const key = source.kind === 'original' ? `original:${problem.id}` : `${source.base_sha}...${source.head_sha}`;
  if (!diffCache.has(key)) {
    diffCache.set(
      key,
      loadProblemDiff({ ...problem.data, id: problem.id }).then((text) => highlightFiles(parseDiff(text))),
    );
  }
  return diffCache.get(key)!;
}

/** 仕様照合モードの文書（通常モードは空） */
export function getDocs(problem: Problem) {
  return splitDocs(problem.data, problem.body ?? '');
}

/**
 * 答えを読み、問題・差分・観点図鑑と突き合わせる。不正ならビルドを失敗させる。
 * 答えがない問題は警告だけ出して null を返す（練習画面では答え合わせができない状態で表示する）。
 */
const warned = new Set<string>();
export async function getAnswer(problem: Problem) {
  const answer = await readAnswer(problem.id);
  if (!answer) {
    if (!warned.has(problem.id)) {
      warned.add(problem.id);
      console.warn(`[review-drill] 答えがありません: ${answerFile(problem.id)}（answers ブランチを answers/ に置くと読み込みます）`);
    }
    return null;
  }
  const [files, perspectives] = await Promise.all([getFiles(problem), getPerspectives()]);
  const errors = checkAnswer(answer, {
    id: problem.id,
    mode: problem.data.mode,
    files,
    perspectiveSlugs: perspectives.map((p) => p.slug),
    categories: Object.fromEntries(perspectives.map((p) => [p.slug, p.category])),
    docs: getDocs(problem),
  });
  for (const slug of problem.data.perspectives) {
    if (!perspectives.some((p) => p.slug === slug)) errors.push(`問題の perspectives にある ${slug} が観点図鑑にありません`);
  }
  if (errors.length) throw new Error(`${problem.id} の答えが不正です\n` + errors.map((e) => `  ${e}`).join('\n'));

  const bySlug = new Map(perspectives.map((p) => [p.slug, p]));
  return {
    id: answer.id,
    // 想定される観点も答えの一部として扱い、答え合わせまで画面に出さない
    perspectives: problem.data.perspectives,
    items: answer.items.map((item) => {
      const p = bySlug.get(item.perspective)!;
      const specLabel = item.spec_ref === null ? null : specRefLabel(item.spec_ref, getDocs(problem));
      return { ...item, perspectiveTitle: p.title, lookAt: p.look_at, category: p.category, specLabel };
    }),
  };
}

export type AnswerView = NonNullable<Awaited<ReturnType<typeof getAnswer>>>;
