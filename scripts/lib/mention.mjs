// @claude のメンションでの依頼（SPEC 7「依頼の経路」）。
// Claude がメンションの文章から読み取った依頼（.work/mention.json）を確かめ、呼び出すワークフローと入力に直す。
// 入力の検証は、手動実行と同じ resolveRequest / resolveOriginalRequest で行う（違いは入力の出どころだけ）。
import { resolveRequest } from './request.mjs';
import { resolveOriginalRequest } from './original.mjs';
import { findSourceRefs } from './guard.mjs';

import { AUTO } from './inputs.mjs';
// 入力欄に入る文字列。改行や制御文字、シェルやテンプレートで意味を持つ記号を入れない
const SAFE = /^[\p{L}\p{N} ._+#/-]{1,40}$/u;
// 読み取れなかった理由。返信に書くので、改行やメンション（@）、マークダウンの記号を入れない
const REASON = /^[^\n\r`@<>[\]]{1,100}$/u;

const str = (v) => (v === undefined || v === null || v === '' ? AUTO : String(v).trim());

/**
 * 読み取った依頼を、ワークフローの呼び出しに直す。
 * @param {unknown} parsed Claude が書いた .work/mention.json の中身
 * @param {{ config: any, problems: any[], perspectives: any[], ownRepo: string, runsUrl: (workflow: string) => string }} ctx
 * @returns {{ ok: true, workflow: string, inputs: Record<string, string>, message: string } | { ok: false, message: string }}
 */
export function mentionPlan(parsed, ctx) {
  const fail = (reason) => ({
    ok: false,
    message: [
      `依頼を受け付けられませんでした：${reason}`,
      '',
      '例：`@claude Viteのa11yで1問`、`@claude Vueで仕様照合のオリジナルを1問`',
    ].join('\n'),
  });
  if (!parsed || typeof parsed !== 'object') return fail('依頼の内容を読み取れませんでした');
  const p = /** @type {Record<string, unknown>} */ (parsed);
  if (p.kind === 'unknown') return fail(typeof p.reason === 'string' && REASON.test(p.reason) ? p.reason : '依頼の内容を読み取れませんでした');
  if (p.kind !== 'oss' && p.kind !== 'original') return fail('OSS のお題かオリジナルのお題かを読み取れませんでした');

  const keys = p.kind === 'oss' ? ['repo', 'perspective', 'count'] : ['mode', 'format', 'tech', 'perspective', 'count'];
  /** @type {Record<string, string>} */
  const inputs = {};
  for (const k of keys) {
    inputs[k] = str(p[k]);
    if (!SAFE.test(inputs[k])) return fail(`${k} に使えない文字があります`);
  }
  const extra = Object.keys(p).filter((k) => !['kind', 'reason', ...keys].includes(k) && p[k] !== AUTO && p[k] !== null);
  if (extra.length) return fail(`${p.kind === 'oss' ? 'OSS' : 'オリジナル'}のお題では指定できない項目があります（${extra.join(', ')}）`);

  try {
    if (p.kind === 'oss') resolveRequest(inputs, ctx);
    else resolveOriginalRequest(inputs, ctx);
  } catch (e) {
    return fail(e.message);
  }

  const workflow = p.kind === 'oss' ? 'make-problem.yml' : 'make-original.yml';
  const label = { repo: 'リポジトリ', mode: 'モード', format: '形式', tech: '技術', count: '問題の数' };
  const message = [
    `「${p.kind === 'oss' ? 'お題を作る' : 'オリジナルのお題を作る'}」を、次の内容で実行しました（auto は初期値）。`,
    '',
    // 観点は答えの手がかりになるので、返信に書かない（指定したかどうかだけ書く）
    ...keys.filter((k) => k !== 'perspective').map((k) => `- ${label[k]}：${inputs[k]}`),
    ...(inputs.perspective !== AUTO ? ['- 観点：指定あり（返信には書きません）'] : []),
    '',
    `進み具合：${ctx.runsUrl(workflow)}`,
    '',
    '終わったら、この Issue に結果を報告します。',
  ].join('\n');
  // 元の OSS の PR・Issue への参照を書かない（SPEC 8）
  if (findSourceRefs(message, ctx.ownRepo).length) return fail('依頼に元の PR や Issue への参照が含まれています');
  return { ok: true, workflow, inputs, message };
}
