#!/usr/bin/env node
// 公開済みのお題の答えと観点図鑑のリンクが、あとから切れていないかを確かめる（SPEC 11「リンク確認のCI」）。
// お題を公開するときの確認（check-answer.mjs --links）とは別。切れたリンクがあれば終了コード 1 を返す。
//
//   node scripts/check-links.mjs
//
// 答えは ANSWERS_DIR（既定は answers/。answers ブランチのチェックアウト先）から読む。
// 報告には、答えの URL を書かない（答え合わせの手がかりになるため）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { answerSchema } from '../src/lib/schema.mjs';
import { readPerspectives } from './lib/validate.mjs';
import { checkLink, collectLinks, linkReport } from './lib/links.mjs';

async function main() {
  const files = (await fs.readdir(paths.answers)).filter((f) => f.endsWith('.json'));
  const answers = await Promise.all(
    files.map(async (f) => answerSchema.parse(JSON.parse(await fs.readFile(path.join(paths.answers, f), 'utf8')))),
  );
  const links = collectLinks({ answers, perspectives: await readPerspectives() });

  const broken = [];
  for (const [url, where] of links) {
    const problem = await checkLink(url);
    if (problem) broken.push({ url, problem, ...where });
  }
  console.log(linkReport(broken, links.size));
  if (broken.length) process.exit(1);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
