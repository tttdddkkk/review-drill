#!/usr/bin/env node
// メンションで依頼したお題作りの結果を、依頼した Issue に報告する（SPEC 7「依頼の経路」）。
//
//   node scripts/notify-issue.mjs <Issueの番号>
//
// 環境変数
//   IDS      公開したお題の ID（空白区切り。作れなかったときは空）
//   RESULTS  ジョブごとの結果の JSON（例：{"generate":"success","verify":"success","publish":"failure"}）
//   RUN_URL  実行の記録の URL
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { notifyMessage } from './lib/notify.mjs';
import { problemUrlOf, headBranch } from './lib/drill.mjs';

const run = promisify(execFile);
const gh = async (args) => (await run('gh', args, { maxBuffer: 16 * 1024 * 1024 })).stdout;

async function main() {
  const issue = process.argv[2];
  if (!/^\d+$/.test(issue ?? '')) {
    console.error('使い方: node scripts/notify-issue.mjs <Issueの番号>');
    process.exit(2);
  }
  const ownRepo = process.env.GITHUB_REPOSITORY ?? '';
  const [owner] = ownRepo.split('/');
  const ids = (process.env.IDS ?? '').split(/\s+/).filter(Boolean);
  const prs = {};
  for (const id of ids) {
    // 練習用のPR（drill/<id> から）。作られなかったときは null
    const found = JSON.parse(await gh(['api', `repos/${ownRepo}/pulls?state=all&head=${owner}:${headBranch(id)}`]));
    prs[id] = found[0]?.html_url ?? null;
  }
  const body = notifyMessage({
    ids,
    prs,
    problemUrl: (id) => problemUrlOf(ownRepo, id),
    runUrl: process.env.RUN_URL ?? '',
    results: JSON.parse(process.env.RESULTS || '{}'),
    ownRepo,
  });
  await gh(['api', '-X', 'POST', `repos/${ownRepo}/issues/${issue}/comments`, '-f', `body=${body}`]);
  console.log(body);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
