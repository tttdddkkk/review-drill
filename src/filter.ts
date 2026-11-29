import type { Article } from "./articles";

export type ArticleQuery = {
  keyword?: string;
  tags?: string[];
};

function splitKeywords(keyword: string): string[] {
  return keyword
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);
}

export function filterArticles(articles: Article[], query: ArticleQuery): Article[] {
  const words = splitKeywords(query.keyword ?? "");
  const tags = query.tags ?? [];

  return articles.filter((article) => {
    const text = `${article.title}\n${article.body}`.toLowerCase();
    const matchesKeyword = words.length === 0 || words.some((word) => text.includes(word));
    const matchesTags = tags.length === 0 || tags.some((tag) => article.tags.includes(tag));
    return matchesKeyword && matchesTags;
  });
}
