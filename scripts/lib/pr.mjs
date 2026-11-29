// 取得スクリプトの決まった手順（SPEC 7「手順」3〜4）。
// GitHub API の応答を受け取って判断するだけの関数にして、テストできるようにしている。
import { stripMentions } from '../../src/lib/mentions.mjs';
import { hasLine } from '../../src/lib/diff.mjs';

export function parsePrUrl(url) {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)\/?(?:[?#].*)?$/.exec(url ?? '');
  if (!m) throw new Error(`PRのURLとして読めません: ${url}（例: https://github.com/vitejs/vite/pull/12345）`);
  return { owner: m[1], repo: m[2], number: Number(m[3]) };
}

export const isBot = (user) => !user || user.type === 'Bot' || /\[bot\]$/.test(user.login ?? '');

/** レビューとして数える人か（PRの作者自身とbotは除く） */
const isReviewer = (user, author) => !isBot(user) && user.login !== author;

/** 最初のレビュー（作者・bot以外が最初に提出したレビュー） */
export function firstReview(reviews, author) {
  return (
    reviews
      .filter((r) => r.submitted_at && r.state !== 'PENDING' && isReviewer(r.user, author))
      .sort((a, b) => Date.parse(a.submitted_at) - Date.parse(b.submitted_at))[0] ?? null
  );
}

/**
 * レビュー前の差分の終点（head_sha）を決める。
 * 最初のレビュー日時より前の最後のコミット。force-push で履歴が消えているPRは扱わない。
 * @returns {{ sha: string, warnings: string[], fixCommits: number }}
 */
export function decideHeadSha(commits, review) {
  if (!review) throw new Error('作者・bot以外のレビューがないPRです');
  const reviewedAt = Date.parse(review.submitted_at);
  const shas = commits.map((c) => c.sha);
  // レビューが付いたコミットがPRのコミット一覧にない＝force-pushで書き換えられている
  if (!shas.includes(review.commit_id)) {
    throw new Error('最初のレビューが付いたコミットがPRの履歴にありません（force-pushで履歴が消えています）');
  }
  const dateOf = (c) => Date.parse(c.commit.committer?.date ?? c.commit.author?.date);
  let index = -1;
  commits.forEach((c, i) => {
    if (dateOf(c) < reviewedAt) index = i;
  });
  if (index < 0) throw new Error('最初のレビューより前のコミットがありません');
  const warnings = [];
  const sha = shas[index];
  if (sha !== review.commit_id) {
    warnings.push(
      `日時で決めたコミット（${sha.slice(0, 7)}）と、最初のレビューが付いたコミット（${review.commit_id.slice(0, 7)}）が違います。コミット日時が書き換えられている可能性があります`,
    );
  }
  const fixCommits = commits.length - 1 - index;
  if (fixCommits === 0) warnings.push('レビュー後の修正コミットがありません（選別の条件に合いません）');
  return { sha, warnings, fixCommits };
}

/**
 * 答えの元データ。レビューコメントの本文を含むので .work/ にだけ置き、コミットしない。
 * 行番号は head_sha の時点のもの（original_line）を使うので、head_sha に付いたコメントだけを採る。
 */
export function rawAnswer({ id, author, headSha, comments, reviews, files }) {
  const byReviewer = comments.filter((c) => isReviewer(c.user, author));
  const tops = byReviewer.filter((c) => !c.in_reply_to_id);
  const replies = (c) => comments.filter((r) => r.in_reply_to_id === c.id).map((r) => stripMentions(r.body));
  const usable = tops.filter((c) => c.original_commit_id === headSha);
  const items = usable.map((c) => {
    const line = c.subject_type === 'file' ? null : (c.original_line ?? null);
    const side = c.side === 'LEFT' ? 'LEFT' : 'RIGHT';
    return {
      file: c.path,
      line,
      side,
      start_line: c.original_start_line ?? null,
      in_diff: line === null ? files.some((f) => f.name === c.path) : hasLine(files, c.path, side, line),
      body: stripMentions(c.body),
      replies: replies(c),
    };
  });
  const general = reviews
    .filter((r) => isReviewer(r.user, author) && r.commit_id === headSha && r.body?.trim())
    .map((r) => ({ state: r.state, body: stripMentions(r.body) }));
  return {
    id,
    note: 'レビューコメントの本文を含む作業ファイル。公開しない（.work/ は .gitignore 済み）',
    items,
    general,
    excluded: {
      later_commits: tops.length - usable.length,
    },
  };
}

/** answers ブランチに置く答えの下書き。perspective・note・docs を埋めて使う */
export function draftAnswer(raw) {
  return {
    id: raw.id,
    items: raw.items
      .filter((i) => i.in_diff)
      .map((i) => ({ file: i.file, line: i.line, side: i.side, spec_ref: null, perspective: '', note: '', docs: [] })),
  };
}

/** 選別の目安に合わないものを警告する（SPEC 7「手順」2） */
export function selectionWarnings({ pr, files }) {
  const w = [];
  if (isBot(pr.user)) w.push('botのPRです');
  if (/^(chore|build|fix)\(deps\)|^bump\b|^update dependency/i.test(pr.title)) w.push('依存パッケージの更新に見えます');
  if (/\btypos?\b/i.test(pr.title)) w.push('typo修正に見えます');
  if (files.length > 8) w.push(`変更ファイルが ${files.length} 個あります（数個程度が目安）`);
  if (!pr.merged_at) w.push('マージされていないPRです');
  return w;
}

/** 次の問題ID（<prefix>-0001 形式の連番） */
export function nextId(prefix, existingIds) {
  const nums = existingIds
    .map((id) => new RegExp(`^${prefix}-(\\d{4})$`).exec(id)?.[1])
    .filter(Boolean)
    .map(Number);
  return `${prefix}-${String(Math.max(0, ...nums) + 1).padStart(4, '0')}`;
}

export const idPrefix = (repo) => repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** 問題のメタ情報（Markdown）。SHA は数字だけでも文字列として読まれるように引用符で囲む */
export function problemMarkdown({ id, mode, owner, repo, number, baseSha, headSha, created }) {
  const lines = [
    '---',
    `id: ${id}`,
    `mode: ${mode}`,
    'source:',
    `  repo: ${owner}/${repo}`,
    `  pr: ${number}`,
    `  url: https://github.com/${owner}/${repo}/pull/${number}`,
    `  base_sha: "${baseSha}"`,
    `  head_sha: "${headSha}"`,
    'perspectives: []',
    `created: ${created}`,
    '---',
  ];
  if (mode === 'spec') {
    lines.push('<!-- 紐付いたIssueの本文を、仕様として自分の言葉で要約して書く（元の文をそのまま貼らない） -->');
  }
  return lines.join('\n') + '\n';
}

/** 取り下げたお題のIDの一覧（# で始まる行と空行は読み飛ばす） */
export function parseRetiredIds(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}
