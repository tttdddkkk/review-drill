// Claude の実行記録から、拒否されたツールだけを安全な形で取り出す（scripts/report-run.mjs が使う）。
// 書こうとしたファイルの中身や、ツールの結果は出さない（答えが入っていることがあるため）。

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
