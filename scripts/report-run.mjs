#!/usr/bin/env node
// Claude の実行記録（claude-code-action の execution_file）から、拒否されたツールだけを安全な形で表示する。
// 書こうとしたファイルの中身や、ツールの結果は出さない（答えが入っていることがあるため）。
//
//   node scripts/report-run.mjs <execution_file>
import fs from 'node:fs/promises';

/** 表示してよい形にする。コマンドとファイルのパスだけを残し、GitHub の URL は伏せる */
export function describeDenial(d) {
  const input = d.tool_input ?? {};
  const mask = (s) => String(s).replace(/https:\/\/github\.com\/\S+/g, '<GitHubのURL>').slice(0, 200);
  if (d.tool_name === 'Bash' && input.command) return `Bash: \`${mask(input.command)}\``;
  const file = input.file_path ?? input.path ?? input.notebook_path;
  if (file) return `${d.tool_name}: \`${mask(file)}\``;
  return d.tool_name;
}

export function summarize(messages) {
  const result = [...messages].reverse().find((m) => m.type === 'result');
  if (!result) return ['実行の結果が記録されていません'];
  const lines = [`やりとり ${result.num_turns} 回、${result.is_error ? 'エラーで終了' : '終了'}（${result.subtype}）`];
  const denials = result.permission_denials ?? [];
  if (denials.length) {
    lines.push('', `許可されずに止められたツール（${denials.length} 件）：`);
    for (const d of denials) lines.push(`- ${describeDenial(d)}`);
  }
  return lines;
}

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.log('実行記録がありません');
    return;
  }
  const messages = JSON.parse(await fs.readFile(file, 'utf8'));
  console.log(summarize(messages).join('\n'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.log(`実行記録を読めませんでした：${e.message}`);
  });
}
