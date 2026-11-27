#!/usr/bin/env node
// 答えを、問題・差分・観点図鑑と突き合わせて検証する（SPEC 7「手順」5）。
// 失敗したら終了コード 1 を返すので、push の前に呼ぶ。
//
//   node scripts/check-answer.mjs <答えのJSON> [--links]
//
// --links を付けると、docs のURLが生きているか（アンカーがページにあるか）も確かめる。
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parse as parseYaml } from 'yaml';
import { problemSchema, perspectiveSchema } from '../src/lib/schema.mjs';
import { paths } from '../src/lib/paths.mjs';
import { readAnswer, checkAnswer } from '../src/lib/answers.mjs';
import { loadDiff, parseDiff } from '../src/lib/diff.mjs';
import { splitSpec } from '../src/lib/spec.mjs';
import { checkLink } from './lib/links.mjs';

async function readMd(file) {
  const text = await fs.readFile(file, 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file} にフロントマターがありません`);
  return { data: parseYaml(m[1]), body: m[2] };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { links: { type: 'boolean', default: false } },
  });
  if (positionals.length !== 1) {
    console.error('使い方: node scripts/check-answer.mjs <答えのJSON> [--links]');
    process.exit(2);
  }
  const answerPath = positionals[0];
  const id = path.basename(answerPath, '.json');
  const answer = await readAnswer(id, answerPath);
  if (!answer) throw new Error(`${answerPath} がありません`);

  const md = await readMd(path.join(paths.problems, `${answer.id}.md`));
  const problem = problemSchema.parse(md.data);
  const perspectiveFiles = (await fs.readdir(paths.perspectives)).filter((f) => f.endsWith('.md'));
  const perspectives = await Promise.all(
    perspectiveFiles.map(async (f) => perspectiveSchema.parse((await readMd(path.join(paths.perspectives, f))).data)),
  );
  const { repo, base_sha, head_sha } = problem.source;
  const files = parseDiff(await loadDiff({ repo, base: base_sha, head: head_sha }));

  const errors = checkAnswer(answer, {
    id: problem.id,
    mode: problem.mode,
    files,
    perspectiveSlugs: perspectives.map((p) => p.slug),
    specCount: problem.mode === 'spec' ? splitSpec(md.body).length : 0,
  });

  if (values.links) {
    const urls = [...new Set(answer.items.flatMap((i) => i.docs.map((d) => d.url)))];
    for (const url of urls) {
      const problemText = await checkLink(url);
      if (problemText) errors.push(`リンク ${url}: ${problemText}`);
    }
  }

  if (errors.length) {
    console.error(`${answerPath} に問題があります`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`${answerPath}: OK（${answer.items.length} 件${values.links ? '、リンク確認済み' : ''}）`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
