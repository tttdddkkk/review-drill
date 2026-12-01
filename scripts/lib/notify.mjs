// メンションで依頼したお題作りの結果を、依頼した Issue に報告する（SPEC 7「依頼の経路」）。
// 答えの手がかりにならないよう、お題の ID とリンクだけを書く（観点・指摘の数・指摘の内容は書かない）。
import { findSourceRefs } from './guard.mjs';

/**
 * @param {{ ids: string[], prs: Record<string, string | null>, problemUrl: (id: string) => string, runUrl: string, results: Record<string, string>, ownRepo: string }} p
 *   results はジョブごとの結果（success / failure / cancelled / skipped）
 */
export function notifyMessage({ ids, prs, problemUrl, runUrl, results, ownRepo }) {
  const lines = [];
  if (ids.length) {
    lines.push('お題ができました。');
    lines.push('');
    for (const id of ids) {
      const pr = prs[id] ? `、[練習用のPR](${prs[id]})` : '';
      lines.push(`- ${id}：[問題ページ](${problemUrl(id)})${pr}`);
    }
    lines.push('');
    lines.push('問題ページは、公開サイトのデプロイが終わると開けます（数分かかります）。');
  } else {
    const failed = Object.entries(results)
      .filter(([, r]) => r !== 'success')
      .map(([job, r]) => `${job}：${r}`);
    lines.push('お題を作れませんでした。');
    if (failed.length) lines.push('', `- 止まったところ：${failed.join('、')}`);
  }
  lines.push('', `実行の記録：${runUrl}`);
  const text = lines.join('\n');
  // 元の OSS の PR・Issue への参照を書かない（SPEC 8）
  if (findSourceRefs(text, ownRepo).length) throw new Error('報告に元の PR や Issue への参照が含まれています');
  return text;
}
