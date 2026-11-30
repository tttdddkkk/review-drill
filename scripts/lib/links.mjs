// リンクが生きているかの確認。AIが提案するURLには実在しないアンカーが混ざるので、アンカーも確かめる（SPEC 7）。

/** ページの HTML に、そのアンカー（id または name）があるか */
export function hasAnchor(html, anchor) {
  const escaped = decodeURIComponent(anchor).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\s(id|name)=["']?${escaped}["'\\s>]`).test(html);
}

/**
 * URL を確かめ、問題があればその説明を返す（問題なければ null）。
 * 中身がJSで描画されるページでは、アンカーが見つからないことがある。そのときは手で確かめる。
 */
export async function checkLink(url, { fetchImpl = fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(url, { redirect: 'follow', headers: { 'User-Agent': 'review-drill-link-check' } });
  } catch (e) {
    return `取得できません（${e.message}）`;
  }
  if (!res.ok) return `HTTP ${res.status}`;
  const anchor = new URL(url).hash.slice(1);
  if (!anchor) return null;
  const html = await res.text();
  return hasAnchor(html, anchor) ? null : `アンカー #${anchor} がページにありません`;
}

/**
 * 確かめるリンクを集める（SPEC 11「リンク確認のCI」）。同じURLは1回だけ確かめ、どこで使っているかをまとめる。
 * @param {{ answers: { id: string, items: { docs: { url: string }[] }[] }[], perspectives: { slug: string, examples?: { docs?: string }[] }[] }} sources
 * @returns {Map<string, { answers: Set<string>, perspectives: Set<string> }>}
 */
export function collectLinks({ answers, perspectives }) {
  const links = new Map();
  const at = (url) => {
    if (!links.has(url)) links.set(url, { answers: new Set(), perspectives: new Set() });
    return links.get(url);
  };
  for (const a of answers) for (const i of a.items) for (const d of i.docs) at(d.url).answers.add(a.id);
  for (const p of perspectives) for (const e of p.examples ?? []) if (e.docs) at(e.docs).perspectives.add(p.slug);
  return links;
}

/**
 * 切れたリンクの報告（Markdown）。答えは中身の手がかりにならないよう、お題のIDと件数だけを書き、URLは書かない。
 * 観点図鑑は公開している内容なので、観点の slug と URL を書く。
 * @param {{ url: string, problem: string, answers: Set<string>, perspectives: Set<string> }[]} broken
 */
export function linkReport(broken, total) {
  if (broken.length === 0) return `- 確かめたリンク ${total} 件は、すべて生きていました`;
  const lines = [`- 確かめたリンク ${total} 件のうち、${broken.length} 件に問題がありました`];
  const byProblem = new Map();
  for (const b of broken) for (const id of b.answers) byProblem.set(id, (byProblem.get(id) ?? 0) + 1);
  if (byProblem.size) {
    lines.push('', '### 答え（URL は答え合わせの手がかりになるので書きません）');
    for (const [id, n] of [...byProblem].sort()) lines.push(`- ${id}：${n} 件`);
  }
  const persp = broken.filter((b) => b.perspectives.size);
  if (persp.length) {
    lines.push('', '### 観点図鑑');
    for (const b of persp) lines.push(`- ${[...b.perspectives].sort().join(', ')}：${b.url}（${b.problem}）`);
  }
  return lines.join('\n');
}
