// データの形の定義。ビルド（content.config.ts）と取得・検証スクリプトの両方が使う。
// フィールドの意味は SPEC.md「5. データ仕様」を参照。
import { z } from 'astro/zod';

export const CATEGORIES = /** @type {const} */ ([
  'correctness',
  'async',
  'error',
  'security',
  'performance',
  'a11y',
  'ui',
  'readability',
  'test',
  'obsolescence',
  'webview',
  'spec',
]);

const sha = z.string().regex(/^[0-9a-f]{40}$/, '40桁のコミットSHAを書く');
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'kebab-case で書く');
// 年月（2026-11）。YAML では文字列として書く
const yearMonth = z
  .union([z.string(), z.date()])
  .transform((v) => (v instanceof Date ? v.toISOString().slice(0, 7) : v))
  .pipe(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM で書く'));

export const problemSchema = z.object({
  id: slug,
  mode: z.enum(['normal', 'spec']),
  source: z.object({
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'owner/repo で書く'),
    pr: z.number().int().positive(),
    url: z.url(),
    base_sha: sha,
    head_sha: sha,
  }),
  perspectives: z.array(slug).default([]),
  created: z.coerce.date(),
});

export const docLinkSchema = z.object({
  title: z.string().min(1),
  url: z.url(),
  checked: yearMonth,
});

export const answerItemSchema = z.object({
  // 指摘の場所。仕様の「抜け」のようにコードに場所がない指摘は file も line も null にし、spec_ref だけを書く
  file: z.string().min(1).nullable(),
  // 差分上の行番号（null ならファイル全体への指摘）。side が RIGHT なら変更後、LEFT なら変更前（削除行）の行番号
  line: z.number().int().positive().nullable(),
  side: z.enum(['RIGHT', 'LEFT']).default('RIGHT'),
  // 仕様照合モードで、指摘が対応する仕様の文の番号（練習画面の S1, S2… の数字）
  spec_ref: z.number().int().positive().nullable().default(null),
  perspective: slug,
  note: z.string().min(1),
  docs: z.array(docLinkSchema).default([]),
});

export const answerSchema = z.object({
  id: slug,
  items: z.array(answerItemSchema).min(1),
});

export const perspectiveSchema = z.object({
  slug,
  title: z.string().min(1),
  category: z.enum(CATEGORIES),
  look_at: z.string().min(1),
  examples: z
    .array(
      z.object({
        tech: z.string().min(1),
        text: z.string().min(1),
        docs: z.url(),
        checked: yearMonth,
      }),
    )
    .default([]),
});

export const configSchema = z.object({
  repos: z.array(z.string().regex(/^[\w.-]+\/[\w.-]+$/)).min(1),
  count: z.number().int().positive(),
  obsolescence_months: z.number().int().positive(),
});
