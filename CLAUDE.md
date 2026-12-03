# review-drill

コードレビューの練習サイト。仕様は `SPEC.md`、使い方は `README.md`、判断の経緯は `docs/adr/` にある。見送った案を再導入する前に ADR を確認し、判断を変えたら ADR を追加する。

## コミット前に

`npm test`、`npm run typecheck`、`npm run dup`、`npm run knip` を実行する（CI の `test` と同じ）。`npm run dup` が失敗したら、`.jscpd.json` に除外を足さずに共通化する（ADR 0017）。

## どこに何を置くか

- スクリプトとサイトのビルドの両方が使う処理は `src/lib/*.mjs` に置く（`.ts` にしない。Node 22.12 で直接読めるようにする）
- ブラウザでも使う処理（場所のキーなど）は `src/lib/place.mjs` のように、Node の機能を使わないモジュールに置く
- 表示名（モード・形式・場所のラベル）は `src/lib/spec.mjs` と `src/lib/place.mjs` に置き、画面やスクリプトで書き直さない
- スクリプトからの gh の呼び出しは `scripts/lib/github.mjs`、git は `scripts/lib/git.mjs` を通す
- 問題ファイル・観点図鑑の読み込みは `scripts/lib/content.mjs`、依頼の内容（`.work/request.json`）は `scripts/lib/request-file.mjs` を使う
- 同じ処理を2か所に書く前に、既存のモジュールを探す

## 気をつけること

- **スクリプトのファイル名と引数を変えない**。ワークフローの Claude が使えるツールは、`--allowedTools` でスクリプトのファイル名まで指定している（ADR 0006）。変えるときはワークフローの許可リストも合わせる
- **答えを問題のページに漏らさない**。問題のページには答えがあるか（`hasAnswer`）だけを渡し、答えは「答え合わせ」を押したあとに `/answers/<id>.json` から読む（ADR 0002）
- **元の OSS の PR・Issue への参照と `@` メンションを、コミットメッセージ・PR・公開する文章に書かない**（SPEC 8）。`findSourceRefs` と `findLeaks` で確かめる
- **ワークフローが `main` に直接 push できる形を広げない**。デプロイキーで書けるのは、お題の追加と取り下げだけ（ADR 0003・0016）。`scripts/lib/guard.mjs` の条件を変えるときはテストも足す
