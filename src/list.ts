import { type Article, getPublished, sortByPublishedAt } from "./articles";

export function listArticles(articles: Article[]): Article[] {
  return sortByPublishedAt(getPublished(articles));
}
