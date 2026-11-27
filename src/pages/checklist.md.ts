// PRテンプレート用の Markdown（業務でのセルフチェック用）
import type { APIRoute } from 'astro';
import { getPerspectives } from '../lib/problems';
import { checklistMarkdown } from '../lib/site.mjs';

export const GET: APIRoute = async () =>
  new Response(checklistMarkdown(await getPerspectives()), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
