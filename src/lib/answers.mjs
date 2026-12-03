// answers ブランチの答えの読み込みと、問題・差分との突き合わせ。
// ビルド（不正ならビルドを失敗させる）と scripts/check-answer.mjs の両方が使う。
import fs from 'node:fs/promises';
import path from 'node:path';
import { answerSchema } from './schema.mjs';
import { paths } from './paths.mjs';
import { hasLine } from './diff.mjs';
import { findMentions } from './mentions.mjs';
import { parseSpecRef, specRefLabel } from './spec.mjs';

export const answerFile = (id) => path.join(paths.answers, `${id}.json`);

/** 答えを読む。ファイルがなければ null */
export async function readAnswer(id, file = answerFile(id)) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  const result = answerSchema.safeParse(JSON.parse(text));
  if (!result.success) {
    const detail = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`${file} の形式が不正です\n${detail}`);
  }
  return result.data;
}

/**
 * 答えが問題と差分に合っているかを調べ、問題点の一覧を返す（空なら合格）。
 * @param {import('astro/zod').infer<typeof answerSchema>} answer
 * @param {{ id: string, mode: string, files: ReturnType<typeof import('./diff.mjs').parseDiff>, perspectiveSlugs: string[], docs: ReturnType<typeof import('./spec.mjs').splitDocs>, categories?: Record<string, string>, problemPerspectives?: string[] }} ctx
 *   docs は仕様照合モードの文書（splitDocs の結果。通常モードは空）。
 *   categories は観点の slug → カテゴリ。渡すと、仕様照合モードの条件（SPEC 5「答え」の spec_ref）も確かめる。
 *   problemPerspectives は問題ファイルの perspectives（想定される観点）。渡すと、観点図鑑にあるかも確かめる
 */
export function checkAnswer(answer, { id, mode, files, perspectiveSlugs, docs, categories, problemPerspectives = [] }) {
  // 文書が複数のときは "A3" の形、1つのときは数で書く
  const multi = docs.length > 1 || docs.some((d) => d.key !== 'S');
  const errors = [];
  if (answer.id !== id) errors.push(`id が問題と違います（${answer.id} / ${id}）`);
  answer.items.forEach((item, i) => {
    const at = `items[${i}]`;
    if (!perspectiveSlugs.includes(item.perspective)) {
      errors.push(`${at}: 観点 ${item.perspective} が観点図鑑にありません`);
    }
    if (item.file === null) {
      if (item.line !== null) errors.push(`${at}: line を書くときは file も必要です`);
      if (item.spec_ref === null) errors.push(`${at}: file と spec_ref のどちらかが必要です`);
    } else if (!files.some((f) => f.name === item.file)) {
      errors.push(`${at}: ${item.file} は差分にありません`);
    } else if (item.line !== null && !hasLine(files, item.file, item.side, item.line)) {
      errors.push(`${at}: ${item.file} の ${item.side} ${item.line} 行は差分にありません`);
    }
    if (item.spec_ref !== null) {
      const ref = parseSpecRef(item.spec_ref);
      const doc = ref && docs.find((d) => d.key === ref.key);
      if (mode !== 'spec') errors.push(`${at}: spec_ref は仕様照合モードの問題でだけ使えます`);
      else if (multi !== (typeof item.spec_ref === 'string')) {
        errors.push(`${at}: spec_ref は${multi ? '文書の記号と番号（"A3" など）' : '文の番号（数）'}で書きます`);
      } else if (!doc) errors.push(`${at}: spec_ref ${item.spec_ref} に当たる文書がありません`);
      else if (ref.no > doc.sentences.length) {
        errors.push(`${at}: spec_ref ${item.spec_ref} に当たる文がありません（${doc.title} は全${doc.sentences.length}文）`);
      }
    }
    // 仕様の文に結び付けてよいのは、仕様とのずれの指摘（「仕様との整合」のカテゴリの観点）だけ
    if (categories && item.spec_ref !== null && categories[item.perspective] !== 'spec') {
      errors.push(`${at}: spec_ref は「仕様との整合」の観点の指摘にだけ付けます（観点 ${item.perspective}）`);
    }
    const mentions = findMentions(item.note);
    if (mentions.length) errors.push(`${at}: note にメンションがあります（${mentions.join(', ')}）`);
  });
  // 仕様照合モードのお題は、仕様とのずれの指摘が1件以上あるものに限る
  if (categories && mode === 'spec' && !answer.items.some((i) => i.spec_ref !== null && categories[i.perspective] === 'spec')) {
    errors.push('仕様照合モードなのに、仕様の文に結び付いた「仕様との整合」の観点の指摘がありません');
  }
  for (const slug of problemPerspectives) {
    if (!perspectiveSlugs.includes(slug)) errors.push(`問題の perspectives にある ${slug} が観点図鑑にありません`);
  }
  return errors;
}

/**
 * 答えを表示用の形にする。各指摘に観点の名前・見るところ・カテゴリと、仕様の文の名前（「仕様 S3」など）を足す。
 * 練習画面の答え（ビルド）と、練習用のPRの答え合わせ（scripts/post-answers.mjs）が使う。
 * 想定される観点（問題ファイルの perspectives）も答えの一部として扱い、ここに入れる（問題ページには出さない）
 * @param {import('astro/zod').infer<typeof answerSchema>} answer
 * @param {{ problemPerspectives: string[], perspectives: { slug: string, title: string, look_at: string, category: string }[], docs: ReturnType<typeof import('./spec.mjs').splitDocs> }} ctx
 */
export function answerView(answer, { problemPerspectives, perspectives, docs }) {
  const bySlug = new Map(perspectives.map((p) => [p.slug, p]));
  return {
    id: answer.id,
    perspectives: problemPerspectives,
    items: answer.items.map((item) => {
      const p = bySlug.get(item.perspective);
      if (!p) throw new Error(`観点 ${item.perspective} が観点図鑑にありません`);
      const specLabel = item.spec_ref === null ? null : specRefLabel(item.spec_ref, docs);
      return { ...item, perspectiveTitle: p.title, lookAt: p.look_at, category: p.category, specLabel };
    }),
  };
}
