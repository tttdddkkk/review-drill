#!/usr/bin/env node
// お題の候補になるPRを探す（SPEC 7「手順」1〜2 の機械的な部分）。
//
//   node scripts/search-candidates.mjs <owner/repo> <normal|spec> [--page N]
//
// 標準出力に、候補の一覧（JSON）を出す。レビューコメントの本文は含めない。
// has_more は次のページを見るべきか（検索結果の残りがあり、5ページ目より前）。
import { execFile } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { filterCandidates, hasMorePages, searchQuery, SEARCH_PER_PAGE } from './lib/request.mjs';
import { readMd } from './lib/validate.mjs';

const run = promisify(execFile);
const gh = async (args) => JSON.parse((await run('gh', args, { maxBuffer: 16 * 1024 * 1024 })).stdout);

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { page: { type: 'string', default: '1' } },
  });
  const [repo, mode] = positionals;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !['normal', 'spec'].includes(mode)) {
    console.error('使い方: node scripts/search-candidates.mjs <owner/repo> <normal|spec> [--page N]');
    process.exit(2);
  }
  const q = searchQuery(repo, mode);
  const found = await gh(['api', '-X', 'GET', 'search/issues', '-f', `q=${q}`, '-f', `per_page=${SEARCH_PER_PAGE}`, '-f', `page=${values.page}`]);

  const files = (await fs.readdir(paths.problems).catch(() => [])).filter((f) => f.endsWith('.md'));
  const usedUrls = await Promise.all(files.map(async (f) => (await readMd(path.join(paths.problems, f))).data.source?.url));

  const prs = [];
  for (const item of found.items) {
    prs.push(await gh(['api', `repos/${repo}/pulls/${item.number}`]));
  }
  const candidates = filterCandidates(prs, { usedUrls }).map((pr) => ({
    url: pr.html_url,
    title: pr.title,
    changed_files: pr.changed_files,
    additions: pr.additions,
    deletions: pr.deletions,
    commits: pr.commits,
  }));
  const page = Number(values.page);
  // has_more が true なら、このページの候補が0件でも次のページに残りがある
  const has_more = hasMorePages(page, found.total_count);
  console.log(JSON.stringify({ query: q, page, total: found.total_count, has_more, candidates }, null, 2));
}

main().catch((e) => {
  console.error(e.stderr?.trim() || e.message);
  process.exit(1);
});
