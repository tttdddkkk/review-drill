import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, describeDenial } from '../scripts/lib/report-run.mjs';

test('拒否されたツールは、コマンドとパスだけを出し、中身や GitHub の URL は出さない', () => {
  assert.equal(describeDenial({ tool_name: 'Bash', tool_input: { command: 'node scripts/fetch-problem.mjs https://github.com/a/b/pull/1 2>&1' } }), 'Bash: `node scripts/fetch-problem.mjs <GitHubのURL> 2>&1`');
  assert.equal(describeDenial({ tool_name: 'Write', tool_input: { file_path: 'answers/x.json', content: '秘密の答え' } }), 'Write: `answers/x.json`');
  assert.equal(describeDenial({ tool_name: 'WebFetch', tool_input: { url: 'https://example.com', prompt: 'x' } }), 'WebFetch');
  const lines = summarize([
    { type: 'system' },
    { type: 'assistant', message: { content: [{ type: 'text', text: '秘密の答え' }] } },
    { type: 'result', subtype: 'success', is_error: false, num_turns: 8, permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'ls' } }] },
  ]).join('\n');
  assert.match(lines, /やりとり 8 回/);
  assert.match(lines, /Bash: `ls`/);
  assert.doesNotMatch(lines, /秘密/);
});
