// 問題ファイルと観点図鑑の読み込み。スクリプトはここから読む（ビルドは Astro のコンテンツコレクションで読む）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { problemSchema, perspectiveSchema } from '../../src/lib/schema.mjs';
import { paths } from '../../src/lib/paths.mjs';

/** フロントマター付きの Markdown を読む */
export async function readMd(file) {
  const text = await fs.readFile(file, 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file} にフロントマターがありません`);
  return { data: parseYaml(m[1]), body: m[2] };
}

export const problemFile = (id) => path.join(paths.problems, `${id}.md`);

/** 問題ファイルの名前の一覧（拡張子つき）。ディレクトリがなければ空 */
const problemFileNames = async () => (await fs.readdir(paths.problems).catch(() => [])).filter((f) => f.endsWith('.md'));

/**
 * 問題を1つ読む。フロントマターを検証して返す
 * @returns {Promise<{ problem: import('astro/zod').infer<typeof problemSchema>, body: string }>}
 */
export async function readProblem(id) {
  const md = await readMd(problemFile(id));
  return { problem: { ...problemSchema.parse(md.data), id }, body: md.body };
}

/** 問題をすべて読む（フロントマターだけ） */
export async function readProblems() {
  const files = await problemFileNames();
  return Promise.all(files.map(async (f) => problemSchema.parse((await readMd(path.join(paths.problems, f))).data)));
}

/** 観点図鑑をすべて読む */
export async function readPerspectives() {
  const files = (await fs.readdir(paths.perspectives)).filter((f) => f.endsWith('.md'));
  return Promise.all(files.map(async (f) => perspectiveSchema.parse((await readMd(path.join(paths.perspectives, f))).data)));
}
