// GitHub の PR での練習（SPEC 6「GitHub の PR での練習」、8「公開リポジトリでの制約」）。
// GitHub API の応答を受け取って判断・整形するだけの関数にして、テストできるようにしている。
import { findSourceRefs } from './guard.mjs';
import { findMentions } from '../../src/lib/mentions.mjs';
import { numberedDocs, parseSpecRef, formatOf, FORMATS, hasCode } from '../../src/lib/spec.mjs';

/** 転載を認めるライセンス（SPDX ID） */
export const PERMISSIVE_LICENSES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD'];
export const isPermissive = (spdx) => PERMISSIVE_LICENSES.includes(spdx ?? '');

export const baseBranch = (id) => `drill-base/${id}`;
export const headBranch = (id) => `drill/${id}`;
/** 練習用ブランチのライセンス表示などの置き場所（元のファイルとぶつからない名前） */
export const META_DIR = '_review-drill';
/**
 * 以前の練習用のPRで、仕様照合モードの仕様を置いていたファイル（1行1文で、行番号が S の番号と同じ）。
 * 今は仕様を PR の本文に書く（ADR 0015）。このファイルがある PR にだけ、仕様の文への行コメントを付ける
 */
export const SPEC_FILE = 'DRILL_SPEC.md';
/** 答え合わせのコメントに付ける目印。2回目の答え合わせを防ぐ */
export const ANSWER_MARKER = '<!-- review-drill:answers -->';

/** 公開サイトのURL（GitHub Pages。リポジトリ名の下層） */
export function siteUrlOf(ownRepo, sub = '') {
  const [owner, name] = ownRepo.split('/');
  return `https://${owner.toLowerCase()}.github.io/${name}/${sub}`;
}
export const problemUrlOf = (ownRepo, id) => siteUrlOf(ownRepo, `problems/${id}/`);

/** 元のリポジトリの設定ファイルは置かない（元のワークフローがこのリポジトリで動くのを防ぐ） */
export const isExcludedPath = (p) => p === '.github' || p.startsWith('.github/');

/**
 * 差分のファイルから、練習用ブランチに置くファイルを決める。
 * @param {{ name: string, oldName: string, status: string }[]} files parseDiff の結果
 * @returns {{ base: string[], head: string[], excluded: string[] }} それぞれのブランチに置くパス
 */
export function drillPaths(files) {
  const base = [];
  const head = [];
  const excluded = [];
  for (const f of files) {
    const oldPath = f.oldName;
    const newPath = f.name;
    if ((f.status !== 'added' && isExcludedPath(oldPath)) || (f.status !== 'deleted' && isExcludedPath(newPath))) {
      excluded.push(newPath);
      continue;
    }
    if (f.status !== 'added') base.push(oldPath);
    if (f.status !== 'deleted') head.push(newPath);
  }
  return { base, head, excluded };
}

/**
 * ファイル全体を文脈に含めた差分（オリジナルのお題）から、変更前と変更後のファイルの中身を組み立てる
 * @returns {{ base: Map<string, string>, head: Map<string, string> }}
 */
export function fileTextsFromDiff(files) {
  const base = new Map();
  const head = new Map();
  for (const f of files) {
    const rows = f.hunks.flatMap((h) => h.rows);
    const text = (keep) => rows.filter(keep).map((r) => r.text).join('\n') + '\n';
    if (f.status !== 'added') base.set(f.oldName, text((r) => r.kind !== 'add'));
    if (f.status !== 'deleted') head.set(f.name, text((r) => r.kind !== 'del'));
  }
  return { base, head };
}

const modeLabel = (problem) =>
  problem.mode === 'spec' ? `仕様照合モード・${FORMATS[formatOf(problem)].label}` : '通常モード';

export function prTitle(problem) {
  return `練習 ${problem.id}（${modeLabel(problem)}）`;
}

/**
 * 練習用のPRの本文。想定される観点や元のPRのURLは書かない。
 * 仕様照合モードでは、文書（仕様書・設計書）を番号付きの文にして本文に載せる（ADR 0015）
 * @param {{ siteUrl: string, excluded: string[], docs?: ReturnType<typeof import('../../src/lib/spec.mjs').splitDocs> }} ctx
 */
export function prBody(problem, { siteUrl, excluded, docs = [] }) {
  const code = hasCode(problem);
  const lines = [
    `お題 **${problem.id}**（${modeLabel(problem)}）のレビュー練習用のPRです。マージしません。`,
    '',
    '## やり方',
    '',
  ];
  if (code) {
    lines.push('1. 「Files changed」で差分を読み、気になった行にレビューコメントを書いて、レビューを提出する');
    if (problem.mode === 'spec') {
      lines.push('   - 仕様（設計書）はこの本文の下にあります。仕様の文への指摘は、番号（`S3`、`A2` など）を引いて、レビューの本文か行コメントに書く');
    }
  } else {
    lines.push(
      '1. この本文の下の設計書を読み、指摘を、番号（`S3`、`A2` など）を引いてこのPRへのコメントかレビューの本文に書く',
      '   - コードの変更はありません（設計書だけのお題）',
    );
  }
  lines.push(
    `2. このPRに \`/答え合わせ\` とコメントすると、実際の指摘が${code ? '同じ行に' : 'コメントで'}付く`,
    '3. 終わったらPRを閉じる',
    '',
    `公開サイトの同じお題：${siteUrl}`,
  );
  if (problem.mode === 'spec' && docs.length) {
    lines.push('', docs.length > 1 ? '## 設計書' : '## 仕様', '', numberedDocs(docs).trimEnd());
  }
  if (excluded.length) {
    lines.push('', `次のファイルは、このPRには置いていません（公開サイトでは見られます）：${excluded.map((p) => `\`${p}\``).join('、')}`);
  }
  lines.push(
    '',
    problem.source.kind === 'original'
      ? `${code ? 'ファイル' : '設計書'}は、練習のために Claude が問題を仕込んで書いたオリジナルのものです。`
      : `ファイルは元のリポジトリのライセンスに従います（\`${META_DIR}/\` を参照）。`,
  );
  return lines.join('\n') + '\n';
}

/** 練習用ブランチに置く、出どころとライセンスの説明 */
export function metaReadme(problem, { spdx, hasNotice } = {}) {
  if (problem.source.kind === 'original') {
    return [
      '# このブランチについて',
      '',
      `review-drill のお題 ${problem.id} の練習用ブランチです。`,
      'ファイルは、練習のために Claude が問題を仕込んで書いたオリジナルのコードです。',
      '',
    ].join('\n');
  }
  return [
    '# このブランチについて',
    '',
    `review-drill のお題 ${problem.id} の練習用ブランチです。`,
    `ファイルは ${problem.source.repo} から取得したもので、そのライセンス（${spdx}）に従います。全文は \`LICENSE\` にあります。`,
    hasNotice ? '元のリポジトリの NOTICE は `NOTICE` にあります。' : '',
    '',
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
}

function docsLines(item) {
  return item.docs.map((d) => `- [${d.title}](${d.url})（${d.checked} 確認）`);
}

function itemBody(item) {
  const lines = [`**実際の指摘**（観点：${item.perspectiveTitle}）`, '', item.note, '', `> 見るところ：${item.lookAt}`];
  if (item.specLabel && item.file !== null) lines.push('', `${item.specLabel} に対応する指摘です。`);
  const docs = docsLines(item);
  if (docs.length) lines.push('', ...docs);
  return lines.join('\n');
}

/**
 * 答え合わせで付けるコメント。
 * @param {{ items: object[], perspectives: string[] }} answer getAnswer と同じ形（perspectiveTitle と specLabel を足したもの）
 * @param {{ mode: string, siteUrl: string, perspectiveUrl: (slug: string) => string, checklist: { slug: string, title: string, look_at: string }[], placed: string[], specFile?: boolean }} ctx
 *   placed は練習用ブランチに置いたファイルのパス（drillPaths の base と head）。
 *   specFile は、PR に以前の形の仕様のファイル（DRILL_SPEC.md）があるか。あれば仕様の文への指摘をその行に付ける
 * @returns {{ inline: { path: string, line?: number, side?: string, subject_type?: string, body: string }[], summary: string }}
 */
export function answerComments(answer, { mode, siteUrl, perspectiveUrl, checklist, placed, specFile = false }) {
  const inline = [];
  const notPlaced = [];
  const specOnly = [];
  for (const item of answer.items) {
    const body = itemBody(item);
    if (item.file !== null && placed.includes(item.file)) {
      if (item.line === null) inline.push({ path: item.file, subject_type: 'file', body });
      else inline.push({ path: item.file, line: item.line, side: item.side, body });
    } else if (item.spec_ref !== null && mode === 'spec' && item.file === null) {
      const ref = parseSpecRef(item.spec_ref);
      if (specFile && ref?.key === 'S') inline.push({ path: SPEC_FILE, line: ref.no, side: 'RIGHT', body });
      // 仕様（設計書）は PR の本文にあるので、まとめのコメントに書く
      else specOnly.push(item);
    } else {
      // 練習用ブランチに置いていないファイル（.github/ など）への指摘
      notPlaced.push(item);
    }
  }

  const expected = new Set([...answer.perspectives, ...answer.items.map((i) => i.perspective)]);
  const lines = [ANSWER_MARKER, `## 答え合わせ（実際の指摘 ${answer.items.length} 件）`, ''];
  answer.items.forEach((item, i) => {
    const place = [item.file && (item.line === null ? item.file : `${item.file}:${item.line}${item.side === 'LEFT' ? '（変更前）' : ''}`), item.specLabel]
      .filter(Boolean)
      .join(' ・ ');
    lines.push(`${i + 1}. **${item.perspectiveTitle}**（\`${place}\`）：${item.note}`);
  });
  if (specOnly.length) {
    lines.push('', '仕様（設計書）の文への指摘は、本文の番号で示しています。行コメントにはしていません。');
  }
  if (notPlaced.length) {
    lines.push('', 'このPRに置いていないファイルへの指摘は、行コメントにしていません。上の一覧と公開サイトで確かめてください。');
  }
  lines.push('', '## 観点チェックリスト', '', 'この問題の観点に ★ を付けています。見なかった観点を確かめてください。', '');
  for (const p of checklist) {
    lines.push(`- [ ] ${expected.has(p.slug) ? '★ ' : ''}[${p.title}](${perspectiveUrl(p.slug)})：${p.look_at}`);
  }
  lines.push('', `公開サイトの同じお題（元のPRへのリンクはこちら）：${siteUrl}`, '', '見落とした観点は観点図鑑（`src/content/perspectives/`）に書き足します。');
  return { inline, summary: lines.join('\n') + '\n' };
}

/** 投稿する前の確認（SPEC 8）。元のPR・Issueへの参照とメンションがあれば、その説明を返す */
export function findLeaks(texts, ownRepo) {
  const errors = [];
  for (const [label, text] of Object.entries(texts)) {
    const refs = findSourceRefs(text, ownRepo);
    if (refs.length) errors.push(`${label}：元のPR・Issueへの参照があります（${refs.join(', ')}）`);
    const mentions = findMentions(text);
    if (mentions.length) errors.push(`${label}：メンションがあります（${mentions.join(', ')}）`);
  }
  return errors;
}
