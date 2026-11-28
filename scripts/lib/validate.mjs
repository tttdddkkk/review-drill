// 問題と答えの組を検証する（SPEC 7「手順」5）。check-answer と check-publish が使う。
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { problemSchema, perspectiveSchema } from '../../src/lib/schema.mjs';
import { paths } from '../../src/lib/paths.mjs';
import { readAnswer, checkAnswer } from '../../src/lib/answers.mjs';
import { loadProblemDiff, parseDiff } from '../../src/lib/diff.mjs';
import { splitSpec } from '../../src/lib/spec.mjs';
import { findMentions } from '../../src/lib/mentions.mjs';
import { checkLink } from './links.mjs';

export async function readMd(file) {
  const text = await fs.readFile(file, 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file} にフロントマターがありません`);
  return { data: parseYaml(m[1]), body: m[2] };
}

export async function readPerspectives() {
  const files = (await fs.readdir(paths.perspectives)).filter((f) => f.endsWith('.md'));
  return Promise.all(files.map(async (f) => perspectiveSchema.parse((await readMd(path.join(paths.perspectives, f))).data)));
}

/**
 * 答えのファイルを、問題・差分・観点図鑑と突き合わせる。問題点の一覧を返す（空なら合格）。
 * @param {string} answerPath
 * @param {{ links?: boolean, requirePerspectives?: boolean }} [options]
 */
export async function validateAnswerFile(answerPath, { links = false, requirePerspectives = false } = {}) {
  const id = path.basename(answerPath, '.json');
  const answer = await readAnswer(id, answerPath);
  if (!answer) return [`${answerPath} がありません`];

  const problemPath = path.join(paths.problems, `${answer.id}.md`);
  const md = await readMd(problemPath);
  const parsed = problemSchema.safeParse(md.data);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => `${problemPath}: ${i.path.join('.')}: ${i.message}`);
  }
  const problem = parsed.data;
  const perspectives = await readPerspectives();
  const slugs = perspectives.map((p) => p.slug);
  const files = parseDiff(await loadProblemDiff(problem));
  const specCount = problem.mode === 'spec' ? splitSpec(md.body).length : 0;

  const categories = Object.fromEntries(perspectives.map((p) => [p.slug, p.category]));
  const errors = checkAnswer(answer, { id: problem.id, mode: problem.mode, files, perspectiveSlugs: slugs, specCount, categories });
  for (const slug of problem.perspectives) {
    if (!slugs.includes(slug)) errors.push(`${problemPath}: perspectives の ${slug} が観点図鑑にありません`);
  }
  if (requirePerspectives && problem.perspectives.length === 0) errors.push(`${problemPath}: perspectives が空です`);
  if (problem.mode === 'spec' && specCount === 0) errors.push(`${problemPath}: 仕様照合モードなのに仕様が書かれていません`);
  const mentions = findMentions(md.body);
  if (mentions.length) errors.push(`${problemPath}: 本文にメンションがあります（${mentions.join(', ')}）`);

  if (links) {
    const urls = [...new Set(answer.items.flatMap((i) => i.docs.map((d) => d.url)))];
    for (const url of urls) {
      const problemText = await checkLink(url);
      if (problemText) errors.push(`リンク ${url}: ${problemText}`);
    }
  }
  return errors;
}
