#!/usr/bin/env node
// @claude のメンションでの依頼を確かめる（SPEC 7「依頼の経路」）。
//
//   node scripts/mention.mjs
//
// .work/mention.json（Claude がメンションの文章から読み取った依頼）を確かめ、
// 呼び出すワークフローと入力、依頼した人への返信を .work/mention-plan.json に書く。
// ワークフローの呼び出しと返信は、書き込み権限を持つ別のジョブが行う（Claude には持たせない）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { paths } from '../src/lib/paths.mjs';
import { problemSchema } from '../src/lib/schema.mjs';
import { loadConfig } from '../src/lib/site.mjs';
import { readMd, readPerspectives } from './lib/validate.mjs';
import { mentionPlan } from './lib/mention.mjs';

async function main() {
  const repo = process.env.GITHUB_REPOSITORY ?? '';
  const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
  let parsed = null;
  try {
    parsed = JSON.parse(await fs.readFile('.work/mention.json', 'utf8'));
  } catch {
    // 読み取れなかったときは、mentionPlan が「読み取れませんでした」と返す
  }
  const files = (await fs.readdir(paths.problems)).filter((f) => f.endsWith('.md'));
  const problems = await Promise.all(
    files.map(async (f) => problemSchema.parse((await readMd(path.join(paths.problems, f))).data)),
  );
  const plan = mentionPlan(parsed, {
    config: loadConfig(),
    problems,
    perspectives: await readPerspectives(),
    ownRepo: repo,
    runsUrl: (workflow) => `${server}/${repo}/actions/workflows/${workflow}`,
  });
  await fs.writeFile('.work/mention-plan.json', JSON.stringify(plan, null, 2) + '\n');
  console.log(JSON.stringify(plan, null, 2));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
