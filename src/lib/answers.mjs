// answers ブランチの答えの読み込みと、問題・差分との突き合わせ。
// ビルド（不正ならビルドを失敗させる）と scripts/check-answer.mjs の両方が使う。
import fs from 'node:fs/promises';
import path from 'node:path';
import { answerSchema } from './schema.mjs';
import { paths } from './paths.mjs';
import { hasLine } from './diff.mjs';
import { findMentions } from './mentions.mjs';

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
 * @param {{ id: string, mode: string, files: ReturnType<typeof import('./diff.mjs').parseDiff>, perspectiveSlugs: string[], specCount: number }} ctx
 */
export function checkAnswer(answer, { id, mode, files, perspectiveSlugs, specCount }) {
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
      if (mode !== 'spec') errors.push(`${at}: spec_ref は仕様照合モードの問題でだけ使えます`);
      else if (item.spec_ref > specCount) {
        errors.push(`${at}: spec_ref ${item.spec_ref} に当たる仕様の文がありません（全${specCount}文）`);
      }
    }
    const mentions = findMentions(item.note);
    if (mentions.length) errors.push(`${at}: note にメンションがあります（${mentions.join(', ')}）`);
  });
  return errors;
}
