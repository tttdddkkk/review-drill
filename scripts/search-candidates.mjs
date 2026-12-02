#!/usr/bin/env node
// お題の候補になるPRを探す（SPEC 7「手順」1〜2 の機械的な部分）。
//
//   node scripts/search-candidates.mjs <owner/repo> <normal|spec> [--page N]
//
// 標準出力に、候補の一覧（JSON）を出す。レビューコメントの本文は含めない。
// has_more は次のページを見るべきか（検索結果の残りがあり、5ページ目より前）。
import { parseArgs } from 'node:util';
import { filterCandidates, hasMorePages, searchQuery, SEARCH_PER_PAGE } from './lib/request.mjs';
import { readProblems } from './lib/content.mjs';
import { ghJson, ghApi } from './lib/github.mjs';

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
  const found = await ghJson(['api', '-X', 'GET', 'search/issues', '-f', `q=${q}`, '-f', `per_page=${SEARCH_PER_PAGE}`, '-f', `page=${values.page}`]);

  const usedUrls = (await readProblems()).map((p) => p.source.url).filter(Boolean);

  const prs = [];
  for (const item of found.items) {
    prs.push(await ghApi(`repos/${repo}/pulls/${item.number}`));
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
