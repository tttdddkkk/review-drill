// @ユーザー名 の検出と除去（SPEC 8：メンションで他人に通知が飛ばないようにする）。
// コードスパン・コードブロックの中は GitHub が通知しないので残す。
// メールアドレス（a@b.com）は直前が英数字なので対象にしない。

const MENTION = /(^|[^\w`@/])@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\/[\w-]+)?)/g;
const CODE = /(```[\s\S]*?```|`[^`\n]*`)/g;

const outsideCode = (text, fn) =>
  text
    .split(CODE)
    .map((part, i) => (i % 2 === 1 ? part : fn(part)))
    .join('');

/** コードの外にある @ユーザー名 を返す */
export function findMentions(text) {
  const found = [];
  outsideCode(text ?? '', (part) => {
    for (const m of part.matchAll(MENTION)) found.push(`@${m[2]}`);
    return part;
  });
  return found;
}

/** コードの外にある @ユーザー名 を除去する */
export function stripMentions(text) {
  return outsideCode(text ?? '', (part) =>
    part.replace(MENTION, (_, before) => before).replace(/[ \t]{2,}/g, ' '),
  );
}
