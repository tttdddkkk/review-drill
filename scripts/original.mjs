#!/usr/bin/env node
// オリジナルのお題を作るときの、決まった手順（SPEC 7「オリジナルのお題」）。
//
//   node scripts/original.mjs prepare          依頼の内容を決めて .work/request.json に書く（入力は環境変数 INPUT_*）
//   node scripts/original.mjs new <n>          .work/request.json の n 番目（1始まり）の問題を始める。
//                                              問題ID を決め、題材を書く場所（.work/orig/<id>/base と head）と問題ファイルを用意する
//   node scripts/original.mjs finish <id>      base と head を比べて、ファイル全体を含む差分を src/content/problems/<id>.diff に書く
//                                              （設計書だけの形式では使わない）
//   node scripts/original.mjs number <id>      問題ファイルの仕様・設計書を、番号付きの文にして表示する（答えの spec_ref に使う）
//   （お題を取りやめるときは scripts/drop-problem.mjs を使う）
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { parseDiff, originalDiffFile } from '../src/lib/diff.mjs';
import { FORMATS, splitDocs, numberedDocs } from '../src/lib/spec.mjs';
import { loadConfig } from '../src/lib/site.mjs';
import { readMd, readPerspectives } from './lib/validate.mjs';
import { nextId } from './lib/pr.mjs';
import { usedIds } from './lib/ids.mjs';
import { resolveOriginalRequest, originalMarkdown, normalizeNoIndexDiff, checkLimits } from './lib/original.mjs';

const run = promisify(execFile);
const workDir = (id) => path.join('.work', 'orig', id);

async function readProblems() {
  const files = (await fs.readdir(paths.problems).catch(() => [])).filter((f) => f.endsWith('.md'));
  return Promise.all(files.map(async (f) => problemSchema.parse((await readMd(path.join(paths.problems, f))).data)));
}

async function prepare() {
  const request = resolveOriginalRequest(
    {
      mode: process.env.INPUT_MODE,
      format: process.env.INPUT_FORMAT,
      tech: process.env.INPUT_TECH,
      perspective: process.env.INPUT_PERSPECTIVE,
      count: process.env.INPUT_COUNT,
    },
    { config: loadConfig(), problems: await readProblems(), perspectives: await readPerspectives() },
  );
  await fs.mkdir('.work', { recursive: true });
  await fs.writeFile('.work/request.json', JSON.stringify(request, null, 2) + '\n');
  console.log(JSON.stringify(request));
}

async function start(n) {
  const request = JSON.parse(await fs.readFile('.work/request.json', 'utf8'));
  const slot = request.problems[Number(n) - 1];
  if (!slot) throw new Error(`.work/request.json に ${n} 番目の問題がありません`);
  // 取り下げたお題のIDも数えて、同じIDを使い回さない
  const id = nextId('orig', (await usedIds()).all);
  await fs.mkdir(path.join(workDir(id), 'base'), { recursive: true });
  await fs.mkdir(path.join(workDir(id), 'head'), { recursive: true });
  const created = new Date().toISOString().slice(0, 10);
  await fs.writeFile(
    path.join(paths.problems, `${id}.md`),
    originalMarkdown({ id, mode: slot.mode, format: slot.format, tech: slot.tech, created }),
  );
  const label = slot.mode === 'spec' ? `仕様照合モード・${FORMATS[slot.format].label}` : '通常モード';
  const code = slot.mode !== 'spec' || FORMATS[slot.format].code;
  console.log(`問題ID: ${id}（${slot.tech}、${label}）
${code ? `変更前のファイルを ${workDir(id)}/base/、変更後のファイルを ${workDir(id)}/head/ に、同じパスで書く` : 'コードは書かない（設計書だけの形式）'}
問題ファイル: ${path.join(paths.problems, `${id}.md`)}`);
}

async function number(id) {
  const md = await readMd(path.join(paths.problems, `${id}.md`));
  const problem = { ...problemSchema.parse(md.data), id };
  const docs = splitDocs(problem, md.body);
  if (!docs.length) throw new Error(`${id} は仕様照合モードのお題ではありません`);
  console.log(numberedDocs(docs));
  console.log(docs.length > 1 ? '答えの spec_ref は "A3" のように、文書の記号と番号の文字列で書く' : '答えの spec_ref は、S の後ろの数（3 など）で書く');
}

async function finish(id) {
  if (!/^orig-\d{4}$/.test(id ?? '')) throw new Error('ID は orig-0001 の形です');
  const dir = workDir(id);
  let out;
  try {
    // ファイル全体を文脈に含める（練習用ブランチで変更前と変更後を組み立てるため）
    out = (await run('git', ['diff', '--no-index', '--no-color', '-U1000000', 'base', 'head'], { cwd: dir, maxBuffer: 64 * 1024 * 1024 })).stdout;
  } catch (e) {
    // 違いがあると終了コード 1 になる
    if (e.code !== 1) throw new Error(`差分を作れませんでした: ${e.stderr || e.message}`);
    out = e.stdout;
  }
  const text = normalizeNoIndexDiff(out);
  const files = parseDiff(text);
  const errors = checkLimits(files, loadConfig().originals);
  if (errors.length) {
    console.error(`${id} の差分に問題があります`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  await fs.writeFile(originalDiffFile(id), text);
  const changed = files.reduce((n, f) => n + f.hunks.reduce((m, h) => m + h.rows.filter((r) => r.kind !== 'ctx').length, 0), 0);
  console.log(`差分: ${originalDiffFile(id)}（${files.length} ファイル、変更 ${changed} 行）`);
  for (const f of files) console.log(`  ${f.status} ${f.name}`);
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'prepare') return prepare();
  if (cmd === 'new' && arg) return start(arg);
  if (cmd === 'finish' && arg) return finish(arg);
  if (cmd === 'number' && arg) return number(arg);
  console.error('使い方: node scripts/original.mjs prepare | new <n> | finish <id> | number <id>');
  process.exit(2);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
