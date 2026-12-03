// 公開リポジトリでの制約（SPEC 8）と、変更の経路（SPEC 4）を守るための確認。

/** お題を作るワークフローのコミットの作者 */
export const BOT = {
  name: 'github-actions[bot]',
  email: '41898282+github-actions[bot]@users.noreply.github.com',
};

const PROBLEM_FILE = /^src\/content\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
/** オリジナルのお題の差分（SPEC 5「オリジナルのお題」） */
const DIFF_FILE = /^src\/content\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)\.diff$/;
const ANSWER_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
/** 取り下げたお題のID（SPEC 4「変更の経路」） */
export const RETIRED_IDS_FILE = 'src/content/problems/retired-ids.txt';

/**
 * `git status --porcelain=v1 -uall` の出力を { status, path } の一覧にする
 */
export function parsePorcelain(text) {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => ({ status: line.slice(0, 2), path: line.slice(3) }));
}

/**
 * お題のpushの範囲を確かめる。main は新しい問題ファイルの追加だけ、answers は同じIDの答えの追加だけ。
 * @returns {{ ids: string[], errors: string[] }}
 */
export function checkPublishScope({ mainChanges, answerChanges }) {
  const errors = [];
  const ids = [];
  const diffIds = [];
  for (const c of mainChanges) {
    const m = PROBLEM_FILE.exec(c.path);
    const d = DIFF_FILE.exec(c.path);
    if (c.status === '??' && m) ids.push(m[1]);
    else if (c.status === '??' && d) diffIds.push(d[1]);
    else errors.push(`main で問題ファイルの追加以外の変更があります: ${c.status} ${c.path}`);
  }
  for (const id of diffIds) if (!ids.includes(id)) errors.push(`${id} の差分に対応する問題ファイルがありません`);
  const answerIds = [];
  for (const c of answerChanges) {
    const m = ANSWER_FILE.exec(c.path);
    if (c.status !== '??' || !m) errors.push(`answers で答えの追加以外の変更があります: ${c.status} ${c.path}`);
    else answerIds.push(m[1]);
  }
  for (const id of ids) if (!answerIds.includes(id)) errors.push(`${id} の答えがありません`);
  for (const id of answerIds) if (!ids.includes(id)) errors.push(`${id} の答えに対応する問題がありません`);
  if (ids.length === 0 && errors.length === 0) errors.push('追加する問題がありません');
  return { ids, errors };
}

/**
 * 元のOSSのPR・Issueへの参照（URL と owner/repo#123）を探す。このリポジトリ自身への参照は除く。
 * GitHub はコミットメッセージやPR本文の参照を相手側に記録するため、元のPRに痕跡が残る。
 */
export function findSourceRefs(text, ownRepo = '') {
  const refs = [];
  const own = ownRepo.toLowerCase();
  for (const m of text.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/\d+/gi)) {
    if (m[1].toLowerCase() !== own) refs.push(m[0]);
  }
  for (const m of text.matchAll(/(?<![\w./-])([\w.-]+\/[\w.-]+)#\d+\b/g)) {
    if (m[1].toLowerCase() !== own) refs.push(m[0]);
  }
  return refs;
}

/**
 * お題の取り下げの範囲を確かめる（ADR 0016）。main は指定したIDの問題ファイル・差分の削除と
 * retired-ids.txt の変更だけ、answers は同じIDの答えの削除だけ。
 * @returns {string[]} 問題点（空なら合格）
 */
export function checkRetireScope({ ids, mainChanges, answerChanges }) {
  const errors = [];
  const deleted = [];
  for (const c of mainChanges) {
    const m = PROBLEM_FILE.exec(c.path) ?? DIFF_FILE.exec(c.path);
    if (c.path === RETIRED_IDS_FILE && c.status.trim() === 'M') continue;
    if (c.status.trim() === 'D' && m && ids.includes(m[1])) {
      if (c.path.endsWith('.md')) deleted.push(m[1]);
      continue;
    }
    errors.push(`main で取り下げ以外の変更があります: ${c.status} ${c.path}`);
  }
  for (const id of ids) if (!deleted.includes(id)) errors.push(`${id} の問題ファイルが消えていません`);
  if (!mainChanges.some((c) => c.path === RETIRED_IDS_FILE)) errors.push(`${RETIRED_IDS_FILE} が変わっていません`);
  for (const c of answerChanges) {
    const m = ANSWER_FILE.exec(c.path);
    if (c.status.trim() !== 'D' || !m || !ids.includes(m[1])) errors.push(`answers で取り下げ以外の変更があります: ${c.status} ${c.path}`);
  }
  return errors;
}

/** お題を作るワークフローのコミットが、問題ファイルの追加だけか */
function isPublishCommit(c) {
  return c.files.every((f) => f.status === 'A' && (PROBLEM_FILE.test(f.path) || DIFF_FILE.test(f.path)));
}

/**
 * 取り下げのワークフローのコミットか。問題ファイル（と同じIDの差分）の削除と、
 * retired-ids.txt に消したIDをちょうど書き足すことだけを許す（ADR 0016）。
 */
function isRetireCommit(c) {
  const ids = [];
  const diffIds = [];
  let retiredFile = false;
  for (const f of c.files) {
    const m = PROBLEM_FILE.exec(f.path);
    const d = DIFF_FILE.exec(f.path);
    if (f.status === 'D' && m) ids.push(m[1]);
    else if (f.status === 'D' && d) diffIds.push(d[1]);
    else if (f.status === 'M' && f.path === RETIRED_IDS_FILE) retiredFile = true;
    else return false;
  }
  const { added = [], removed = [] } = c.retiredIdsLines ?? {};
  return (
    ids.length > 0 &&
    retiredFile &&
    diffIds.every((id) => ids.includes(id)) &&
    removed.length === 0 &&
    added.length === ids.length &&
    [...added].sort().join('\n') === [...ids].sort().join('\n')
  );
}

/**
 * main へのpushに含まれるコミットを確かめる。
 * @param {{ sha: string, authorEmail: string, message: string, files: { status: string, path: string }[],
 *   retiredIdsLines?: { added: string[], removed: string[] } }[]} commits
 *   files の status は `git diff-tree --name-status` の1文字（A/M/D…）。
 *   retiredIdsLines は retired-ids.txt で足した行・消した行
 */
export function checkPushedCommits(commits, ownRepo) {
  const errors = [];
  for (const c of commits) {
    const at = c.sha.slice(0, 7);
    const refs = findSourceRefs(c.message, ownRepo);
    if (refs.length) errors.push(`${at}: コミットメッセージに元のPR・Issueへの参照があります（${refs.join(', ')}）`);
    if (c.authorEmail === BOT.email && !isPublishCommit(c) && !isRetireCommit(c)) {
      const files = c.files.map((f) => `${f.status} ${f.path}`).join(', ');
      errors.push(`${at}: ワークフローのコミットが、問題ファイルの追加・取り下げ以外の変更をしています: ${files}`);
    }
  }
  return errors;
}
