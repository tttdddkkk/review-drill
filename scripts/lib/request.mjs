// お題の依頼内容を決める（SPEC 7「設定ファイル」の初期値の決め方）。
// 手動実行もメンションも、ここで同じ形（request）にしてから Claude に渡す。

export const AUTO = 'auto';
const REPO = /^[\w.-]+\/[\w.-]+$/;
const MAX_COUNT = 5;

/**
 * @param {{ repo?: string, mode?: string, perspective?: string, count?: string }} inputs 空か auto なら初期値
 * @param {{ config: { repos: string[], count: number }, problems: { source: { repo: string }, mode: string, created: Date|string, id: string }[], perspectives: { slug: string, examples: unknown[] }[] }} ctx
 */
export function resolveRequest(inputs, { config, problems, perspectives }) {
  const val = (v) => (v ?? '').trim();
  const isAuto = (v) => val(v) === '' || val(v) === AUTO;
  // 対象のリポジトリ：1問ごとに config の repos を順番に回す。
  // 作成日は日付だけで順番が決まらないので、最初は問題がいちばん少ないリポジトリ（同じなら repos の順で先のもの）から
  let firstRepo;
  const autoRepo = isAuto(inputs.repo);
  if (autoRepo) {
    const n = (r) => problems.filter((p) => p.source?.repo === r).length;
    firstRepo = config.repos.reduce((best, r) => (n(r) < n(best) ? r : best), config.repos[0]);
  } else {
    firstRepo = val(inputs.repo);
    if (!REPO.test(firstRepo)) throw new Error(`repo は owner/repo で書きます: ${firstRepo}`);
  }

  // モード：1問ごとに通常モードと仕様照合モードを交互にする。
  // 最初は、今までの問題が少ないほうのモードから（同じなら通常モード）
  let firstMode;
  let alternate = false;
  if (isAuto(inputs.mode)) {
    const n = (m) => problems.filter((p) => p.mode === m).length;
    firstMode = n('spec') < n('normal') ? 'spec' : 'normal';
    alternate = true;
  } else {
    firstMode = val(inputs.mode);
    if (!['normal', 'spec'].includes(firstMode)) throw new Error(`mode は normal か spec です: ${firstMode}`);
  }

  // 観点：具体例が多い（よく見落とす）観点を優先する
  let preferred;
  if (isAuto(inputs.perspective)) {
    preferred = [...perspectives]
      .filter((p) => p.examples.length > 0)
      .sort((a, b) => b.examples.length - a.examples.length || a.slug.localeCompare(b.slug))
      .slice(0, 3)
      .map((p) => p.slug);
  } else {
    const slug = val(inputs.perspective);
    if (!perspectives.some((p) => p.slug === slug)) throw new Error(`観点 ${slug} が観点図鑑にありません`);
    preferred = [slug];
  }

  let count = config.count;
  if (!isAuto(inputs.count)) {
    count = Number(val(inputs.count));
    if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
      throw new Error(`count は 1〜${MAX_COUNT} の整数です: ${val(inputs.count)}`);
    }
  }

  const other = { normal: 'spec', spec: 'normal' };
  const start = config.repos.indexOf(firstRepo);
  const slots = Array.from({ length: count }, (_, i) => ({
    repo: autoRepo ? config.repos[(start + i) % config.repos.length] : firstRepo,
    mode: alternate && i % 2 === 1 ? other[firstMode] : firstMode,
  }));
  // 仕様照合モードの問題が割り当てのリポジトリで作れなかったときに試す、ほかのリポジトリ（入力で指定したときは移らない）
  const fallback_repos = autoRepo ? [...config.repos] : [];
  return { problems: slots, fallback_repos, preferred_perspectives: preferred, count };
}

/**
 * 候補を探す検索の条件（SPEC 7「手順」1）。
 * 仕様照合モードは Issue の紐付きが加わって候補が少ないので、コメント数の条件をゆるめる
 */
export function searchQuery(repo, mode) {
  return mode === 'spec'
    ? `repo:${repo} is:pr is:merged review:changes_requested comments:>=3 linked:issue`
    : `repo:${repo} is:pr is:merged review:changes_requested comments:>5`;
}

/** 候補のPRから、機械的に外せるものを外す（SPEC 7「手順」2。残りの選別は Claude が行う） */
export function filterCandidates(prs, { usedUrls }) {
  return prs.filter(
    (pr) =>
      !usedUrls.includes(pr.html_url) &&
      pr.user?.type !== 'Bot' &&
      !/\[bot\]$/.test(pr.user?.login ?? '') &&
      !/^(chore|build|fix)\(deps\)|^bump\b|^update dependency|\btypos?\b/i.test(pr.title) &&
      pr.changed_files >= 1 &&
      pr.changed_files <= 8 &&
      // レビュー後の修正コミットがあるには、少なくとも2コミット要る
      pr.commits >= 2 &&
      pr.commits < 250,
  );
}
