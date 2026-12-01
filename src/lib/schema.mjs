// データの形の定義。ビルド（content.config.ts）と取得・検証スクリプトの両方が使う。
// フィールドの意味は SPEC.md「5. データ仕様」を参照。
import { z } from 'astro/zod';
import { FORMAT_KEYS } from './spec.mjs';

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
/** 問題の ID と観点の slug の形（kebab-case） */
export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slug = z.string().regex(ID_PATTERN, 'kebab-case で書く');
// 年月（2026-11）。YAML では文字列として書く
const yearMonth = z
  .union([z.string(), z.date()])
  .transform((v) => (v instanceof Date ? v.toISOString().slice(0, 7) : v))
  .pipe(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM で書く'));

export const problemSchema = z.object({
  id: slug,
  mode: z.enum(['normal', 'spec']),
  // 仕様照合モードの形式（SPEC 5「仕様照合モードの形式」）。書いていなければ仕様書と実装（spec-impl）
  format: z.enum(/** @type {[string, ...string[]]} */ (FORMAT_KEYS)).optional(),
  source: z.union([
    // OSS のお題：元のPRの情報だけを持ち、差分はビルド時に GitHub API から取得する
    z.object({
      kind: z.literal('oss').default('oss'),
      repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'owner/repo で書く'),
      pr: z.number().int().positive(),
      url: z.url(),
      base_sha: sha,
      head_sha: sha,
    }),
    // オリジナルのお題：差分を src/content/problems/<id>.diff に置く（SPEC 5「オリジナルのお題」）
    z.object({
      kind: z.literal('original'),
      tech: z.string().min(1),
    }),
  ]),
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
  // 仕様照合モードで、指摘が対応する仕様の文。文書が1つなら文の番号（練習画面の S1, S2… の数字）、
  // 文書が複数なら文書の記号と番号（"A3"、"B2"）
  spec_ref: z
    .union([z.number().int().positive(), z.string().regex(/^[A-Z][1-9]\d*$/, '文書の記号と番号（A3 など）で書く')])
    .nullable()
    .default(null),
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
  originals: z
    .object({
      techs: z.array(z.string().min(1)).min(1),
      max_files: z.number().int().positive(),
      max_changed_lines: z.number().int().positive(),
      max_issues: z.number().int().positive(),
    })
    .default({ techs: ['TypeScript'], max_files: 3, max_changed_lines: 200, max_issues: 3 }),
});

/** 一覧や問題ページに出す、お題の出どころ */
export const sourceLabel = (source) => (source.kind === 'original' ? `オリジナル（${source.tech}）` : source.repo);
