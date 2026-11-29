import { type Article, getPublished } from "./articles";
import { type ArticleQuery, filterArticles } from "./filter";

export function listArticles(articles: Article[], query: ArticleQuery = {}): Article[] {
  return filterArticles(getPublished(articles), query);
}
