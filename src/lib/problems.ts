// ページと答えのエンドポイントが共有する、ビルド時のデータ組み立て。
import { getCollection, type CollectionEntry } from 'astro:content';
import { loadDiff, parseDiff } from './diff.mjs';
import { highlightFiles } from './highlight.mjs';
import { splitSpec } from './spec.mjs';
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
  const { repo, base_sha, head_sha } = problem.data.source;
  const key = `${base_sha}...${head_sha}`;
  if (!diffCache.has(key)) {
    diffCache.set(
      key,
      loadDiff({ repo, base: base_sha, head: head_sha }).then((text) => highlightFiles(parseDiff(text))),
    );
  }
  return diffCache.get(key)!;
}

export function getSpec(problem: Problem) {
  return problem.data.mode === 'spec' ? splitSpec(problem.body ?? '') : [];
}

/**
 * 答えを読み、問題・差分・観点図鑑と突き合わせる。不正ならビルドを失敗させる。
 * 答えがない問題は、ALLOW_MISSING_ANSWERS=1 のときだけ通す（answers ブランチを手元に置いていない開発時用）。
 */
export async function getAnswer(problem: Problem) {
  const answer = await readAnswer(problem.id);
  if (!answer) {
    if (process.env.ALLOW_MISSING_ANSWERS === '1') return null;
    throw new Error(
      `答えがありません: ${answerFile(problem.id)}\n` +
        'answers ブランチを answers/ に置いてください（git worktree add answers answers）。' +
        '答えなしで確かめるだけなら ALLOW_MISSING_ANSWERS=1 を付けます',
    );
  }
  const [files, perspectives] = await Promise.all([getFiles(problem), getPerspectives()]);
  const errors = checkAnswer(answer, {
    id: problem.id,
    mode: problem.data.mode,
    files,
    perspectiveSlugs: perspectives.map((p) => p.slug),
    specCount: getSpec(problem).length,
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
      return { ...item, perspectiveTitle: p.title, lookAt: p.look_at, category: p.category };
    }),
  };
}

export type AnswerView = NonNullable<Awaited<ReturnType<typeof getAnswer>>>;
