// 答えは問題ごとの別JSONとして出力し、練習画面が「答え合わせ」を押したときに初めて読み込む。
import type { APIRoute } from 'astro';
import { getProblems, getAnswer, type Problem } from '../../lib/problems';

export async function getStaticPaths() {
  const paths = [];
  for (const problem of await getProblems()) {
    const answer = await getAnswer(problem);
    if (answer) paths.push({ params: { id: problem.id }, props: { problem, answer } });
  }
  return paths;
}

export const GET: APIRoute = ({ props }) => {
  const { problem, answer } = props as { problem: Problem; answer: NonNullable<Awaited<ReturnType<typeof getAnswer>>> };
  const { source } = problem.data;
  // オリジナルのお題には元のPRがない
  return new Response(JSON.stringify({ ...answer, source: { url: source.kind === 'original' ? null : source.url } }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
