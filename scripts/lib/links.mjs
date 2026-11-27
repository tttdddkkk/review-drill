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
