// 読み込み先のディレクトリ。テストでは環境変数で fixtures に差し替える。
import path from 'node:path';

const root = process.cwd();
const fromEnv = (name, fallback) => path.resolve(root, process.env[name] ?? fallback);

export const paths = {
  problems: fromEnv('PROBLEMS_DIR', 'src/content/problems'),
  perspectives: fromEnv('PERSPECTIVES_DIR', 'src/content/perspectives'),
  // answers ブランチのチェックアウト先
  answers: fromEnv('ANSWERS_DIR', 'answers'),
  // 取得した差分のキャッシュ。デプロイでは Actions のキャッシュに載せる
  diffCache: fromEnv('DIFF_CACHE_DIR', '.cache/diffs'),
  config: fromEnv('CONFIG_FILE', 'config.yml'),
  // 取り下げたお題のID。連番で使い回さない
  retiredIds: fromEnv('RETIRED_IDS_FILE', 'src/content/problems/retired-ids.txt'),
};
