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
 * main へのpushに含まれるコミットを確かめる。
 * @param {{ sha: string, authorEmail: string, message: string, files: { status: string, path: string }[] }[]} commits
 *   files の status は `git diff-tree --name-status` の1文字（A/M/D…）
 */
export function checkPushedCommits(commits, ownRepo) {
  const errors = [];
  for (const c of commits) {
    const at = c.sha.slice(0, 7);
    const refs = findSourceRefs(c.message, ownRepo);
    if (refs.length) errors.push(`${at}: コミットメッセージに元のPR・Issueへの参照があります（${refs.join(', ')}）`);
    if (c.authorEmail === BOT.email) {
      for (const f of c.files) {
        if (f.status !== 'A' || !(PROBLEM_FILE.test(f.path) || DIFF_FILE.test(f.path))) {
          errors.push(`${at}: お題のワークフローが問題ファイルの追加以外の変更をしています: ${f.status} ${f.path}`);
        }
      }
    }
  }
  return errors;
}
