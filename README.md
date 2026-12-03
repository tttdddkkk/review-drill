# review-drill

コードレビューの力を鍛えるための、個人用のリポジトリ。OSSのマージ済みPRを題材に自分でレビューし、実際のレビューの指摘と答え合わせをする。仕様は [SPEC.md](SPEC.md)、判断の経緯は [docs/adr/](docs/adr/) を参照。

公開URL：https://tttdddkkk.github.io/review-drill/

## 構成

| 場所 | 中身 |
| --- | --- |
| `src/content/problems/` | 問題のメタ情報（1問1ファイル）。コードは持たず、PRのURLとSHAだけ |
| `src/content/perspectives/` | 観点図鑑（1観点1ファイル） |
| `src/components/` | 練習画面（Vue） |
| `src/lib/` | データの形（`schema.mjs`）、差分の取得と解析、答えの検証。ビルドとスクリプトの両方が使う |
| `scripts/` | 取得スクリプト・答えの検証スクリプト |
| `config.yml` | お題生成の初期値と、陳腐化アラートの期間 |
| `docs/adr/` | 判断の記録（経緯と検討した他の案）。判断を変えたら ADR を足す |
| `answers` ブランチ | 答えのJSONだけ。main には置かない（うっかり見ないため） |

## 使い方

Node 22.12 以上。

```sh
npm install
npm run demo        # テスト用のお題（tests/fixtures）で練習画面を開く
npm test            # 単体テスト
npm run build:demo  # テスト用のお題でビルド
npm run typecheck   # 型の検査（astro check）
npm run dup         # 重複したコードの検出（jscpd）
npm run knip        # 使っていないファイル・export・依存の検出（knip）
```

### 本物のお題で動かす

```sh
git worktree add answers answers        # answers ブランチを answers/ に置く（初回のみ）
GITHUB_TOKEN=$(gh auth token) npm run dev
```

- 差分はビルド時に GitHub API から取得し、`.cache/diffs/` に保存する（SHA がキーなので一度取れば再取得しない）
- 答えがない問題は、ビルド時に警告を出し、練習画面では答え合わせができない状態で表示する
- 答えが差分・観点図鑑と合わない（行が差分にない、観点が図鑑にない、メンションが残っている など）ときもビルドは失敗する

## お題を作る（取得スクリプト）

ローカルの `gh`（認証済み）で動く。Claude は使わない。

```sh
npm run fetch-problem -- https://github.com/vitejs/vite/pull/12345            # 通常モード
npm run fetch-problem -- https://github.com/vitejs/vite/pull/12345 --mode spec  # 仕様照合モード（手で作るときだけ。ワークフローは通常モードだけ）
```

1. 最初のレビュー（作者・bot以外）より前の最後のコミットを `head_sha` にし、base との分岐点を `base_sha` にする。force-push で履歴が消えているPRは止める
2. `src/content/problems/<id>.md` を書き出す。`perspectives` は空なので、答えを作るときに埋める
3. `.work/<id>.raw.json` に答えの元データ（`head_sha` に付いた行コメントと、レビュー全体のコメント。`@ユーザー名` は除去済み）、`.work/<id>.draft.json` に答えの下書きを書き出す
   - `.work/` はレビューコメントの本文を含むので、コミットしない（`.gitignore` 済み）
   - 答えを見ないよう、スクリプトは本文を画面に出さない。要約は自分以外（Claude）に任せる
4. 下書きの `perspective`・`note`・`docs` を埋め、検証してから `answers` ブランチに置く

```sh
npm run check-answer -- answers/vite-0001.json --links   # --links でリンクとアンカーも確かめる
```

選別の目安（変更ファイルが数個、レビュー後に修正コミットがある、依存更新・typo・botのPRでない）に合わないPRは、注意として表示する。

## データの補足

- `base_sha` / `head_sha` は必ず引用符で囲む（数字だけのSHAが数値として読まれるのを防ぐ）
- 答えの `side`：`RIGHT`（既定）なら `line` は変更後の行番号、`LEFT` なら変更前（削除行）の行番号。GitHub の行コメントと同じ
- 答えの `file`・`line` は null にできる。`line` が null ならファイル全体への指摘、両方 null なら仕様の文（`spec_ref`）だけへの指摘（仕様の「抜け」など）
- `spec_ref` は、文書が1つなら文の番号（数）、複数の設計書なら文書の記号と番号（`"A3"`）。複数の設計書は、問題ファイルの本文を `# 文書の名前` の見出しで区切る
- `spec_ref` は練習画面の仕様に付く S1, S2… の番号。問題ファイルの本文を、段落・行と「。」で区切って数える

## お題を作るワークフロー（手動実行）

`.github/workflows/make-problem.yml`。Actions タブ・スマホの GitHub アプリ・`gh workflow run make-problem.yml` から実行する。入力欄はすべて `auto`（初期値）入り。

| 入力 | auto のとき |
| --- | --- |
| repo | 1問ごとに `config.yml` の `repos` を順番に回す（今までの問題が少ないリポジトリから） |
| perspective | 観点図鑑で具体例が多い観点を優先する |
| count | `config.yml` の `count` |

3つのジョブに分けている。

1. **generate**：Claude が候補を選び、答えを作る。渡すのは読み取り専用の `GITHUB_TOKEN` だけで、Claude が使えるのはファイルの読み書きと3つのスクリプト（`search-candidates` / `fetch-problem` / `check-answer`）だけ。指示文は `.github/prompts/make-problem.md`
2. **verify**：別の Claude が、答えを渡されずに差分だけをレビューし（`.github/prompts/review-blind.md`）、さらに別の実行で答えと突き合わせる（`.github/prompts/reconcile-oss.md`）。要約が差分と食い違う指摘と、差分だけから導けない指摘を答えから外し、指摘が残らないお題は取りやめる。レビューが見つけた答えにない問題は足さない。手順は `.github/workflows/verify-problems.yml` にあり、オリジナルのお題のワークフローと共通
3. **publish**：Claude を使わずに検証し（`scripts/check-publish.mjs`）、問題を `main`、答えを `answers` ブランチへデプロイキーで push する。変更が新しい問題と答えの追加だけでなければ push しない。続けて練習用の PR を作る（下の「GitHub の PR での練習」）。手順は `.github/workflows/publish-problems.yml` にあり、オリジナルのお題のワークフローと共通

OSS のお題は通常モードだけで作る。OSS のレビューには仕様とのずれの指摘がほとんどないため、仕様照合モードのお題は下の「オリジナルのお題」で作る。

Claude のやりとりが上限を超えると、作業のステップは失敗扱いになるが、それまでにできたお題は次へ渡して公開する（公開の前に `check-publish` が確かめる）。

### 初期設定

1. **Claude のトークン**：手元で `claude setup-token` を実行し、出たトークンをリポジトリのシークレット `CLAUDE_CODE_OAUTH_TOKEN` に登録する
2. **デプロイキー**：手元で鍵を作る
   ```sh
   ssh-keygen -t ed25519 -N "" -C review-drill-make-problem -f review-drill-deploy-key
   ```
   - 公開鍵（`.pub`）を Settings → Deploy keys に登録し、「Allow write access」を付ける
   - 秘密鍵をシークレット `DRILL_DEPLOY_KEY` に登録し、手元のファイルは消す
   - デプロイキーはこの1本だけにする（ルールセットの例外がすべてのデプロイキーに及ぶため）
3. **main のルールセット**（Settings → Rules → Rulesets → New branch ruleset）
   - 対象：`main`
   - Require a pull request before merging
   - Require status checks to pass：`test` と `guard`（CI が一度動いたあとで候補に出る）
   - Bypass list：`Repository admin` と `Deploy keys` だけ。`Claude` アプリは入れない
4. **練習用の PR のマージ禁止**（New branch ruleset をもう1つ）
   - 対象：「Include by pattern」で `drill-base/**`
   - Bypass list：空
   - Restrict updates：有効（Restrict creations と Restrict deletions は無効）
5. **PR の作成の許可**：Settings → Actions → General → Workflow permissions の「Allow GitHub Actions to create and approve pull requests」にチェックを入れる（練習用の PR を作るため）

ワークフローは `main` に入るまで Actions タブに出ない（手動実行のワークフローは既定のブランチにあるものだけが動く）。

## オリジナルのお題（手動実行）

`.github/workflows/make-original.yml`。Claude が題材（仕様書・設計書・コード）を書き、問題を仕込み、答えを書く。仕様照合モードのお題は、これで作る。

| 入力 | auto のとき |
| --- | --- |
| mode | 仕様照合モード（通常モードは指定したときだけ） |
| format | 仕様照合モードの形式を、今までのお題が少ないものから順に回す（下の表） |
| tech | `config.yml` の `originals.techs` を、今までのお題が少ないものから順に回す |
| perspective | 仕様照合モードは「仕様との整合」の観点から形式に合うもの、通常モードは具体例が多い観点 |
| count | 1 |

| format | 見せるもの | 見抜くもの |
| --- | --- | --- |
| `spec-impl`（仕様書と実装） | 仕様書と差分 | 仕様と実装のずれ |
| `spec-only`（仕様書だけ） | 仕様書 | 仕様書そのものの不備（矛盾、決まっていない場合など） |
| `docs`（複数の設計書） | 画面設計書とI/F定義書 などの2〜3つ | 設計書どうしの食い違いと、設計書の不備 |
| `docs-impl`（複数の設計書と実装） | 設計書2〜3つと差分 | 設計書どうしの食い違いと、設計書と実装のずれ |

観点を指定すると答えの見当がつくので、ふだんは形式と技術だけを指定する。

3つのジョブに分けている。答えを見ないよう、Claude Code のセッション（スキル）ではなくワークフローで作る。

1. **generate**：Claude が仕様・設計書を問題ファイルの本文に、コードを `.work/orig/<id>/base/` と `head/` に書き、`scripts/original.mjs finish` がファイル全体を含む差分を `src/content/problems/<id>.diff` に書く（設計書だけの形式はコードを書かない）。指示文は `.github/prompts/make-original.md`
2. **verify**：お題を作るワークフローと同じ手順（`verify-problems.yml`）で、別の Claude が答えを見ずにレビューし、答えと突き合わせる。オリジナルのお題では、読み取れない指摘を外すだけでなく、仕込んでいない本物の問題を答えに足す（`.github/prompts/reconcile-original.md`）
3. **publish**：お題を作るワークフローと同じ（`publish-problems.yml`）

規模の上限（ファイル数、変更行数、仕込む問題の数）は `config.yml` の `originals` で決める。ID は `orig-0001` の形。お題を作るワークフローと同時には動かない（main への push がぶつかるため）。

## メンションで頼む

Issue の本文かコメントで `@claude` に頼むと、「お題を作る」か「オリジナルのお題を作る」を、読み取った入力で実行する（`.github/workflows/mention.yml`）。書き込み権限を持つ人が書いたものにだけ反応する。

- 例：`@claude Viteのa11yで1問`、`@claude Vueで仕様照合のオリジナルを1問`、`@claude Reactのオリジナルを2問`
- 読み取った内容と、実行の進み具合のリンクを、github-actions がコメントで返す。観点は答えの手がかりになるので、指定したかどうかだけを返す。読み取れなかったときは理由を返す
- オリジナルのお題は形式も頼める（例：`@claude 仕様書だけのレビューを1問`、`@claude 画面設計書とI/F定義書の食い違いのお題を1問`）。仕込む問題の中身まで書くと答えを自分で決めることになるので、形式と技術だけにする
- お題作りが終わると、同じ Issue に結果をコメントする（できたお題の ID と、問題ページ・練習用の PR へのリンク。作れなかったときは止まったところと実行の記録）。手動実行のときは報告しない（入力の `issue` が空のため）
- 読み取りは Claude（`.github/prompts/parse-mention.md`）が行い、入力は手動実行と同じ検証（`scripts/mention.mjs`）を通してから使う
- PR へのコメントには反応しない（練習用の PR の `/答え合わせ` と分けるため）

## お題を取り下げる

答えが差分だけから導けないなど、お題として成り立たないものは取り下げる。

Actions の「お題を取り下げる」ワークフロー（`retire-problem.yml`）を手動実行し、ID を入れる（空白区切りで複数可）。次の3つをまとめて行う（ADR 0016）。

1. `src/content/problems/<id>.md`（オリジナルのお題は `<id>.diff` も）を消し、`src/content/problems/retired-ids.txt` に ID を書き足して、`main` に直接 push する
2. `answers` ブランチの `<id>.json` を消す
3. 練習用の PR（`drill/<id>`）を閉じる

`retired-ids.txt` に書いた ID は、連番を決めるときに数えて使い回さない（残っている練習用のブランチや PR とぶつかるため）。

## GitHub の PR での練習

公開サイトと同じお題を、このリポジトリの PR でも解ける。お題ごとに次の2つのブランチと PR がある。

- `drill-base/<id>`：変更されたファイルの変更前の状態と、元のリポジトリのライセンス表示（`_review-drill/`）
- `drill/<id>`：変更後の状態。設計書だけのお題は、空のコミットだけ（差分のない PR になる）
- 仕様照合モードの仕様・設計書は、番号付きの文（`S1`、`A1`、`B2` …）にして PR の本文に載せる。仕様の文への指摘は、番号を引いてレビューの本文や行コメントに書く（以前の PR には仕様のファイル `DRILL_SPEC.md` を置いていた）
- PR は `drill/<id>` から `drill-base/<id>` へ向ける。`main` には向けず、マージしない

やり方：

1. 「Files changed」でレビューし、レビューを提出する
2. PR に `/答え合わせ` とコメントする。`.github/workflows/drill-answer.yml` が、実際の指摘を同じ行にコメントし、観点チェックリストをまとめて1件コメントする（1つの PR で1回だけ）
3. 終わったら PR を閉じる

元の OSS に通知や参照が残らないように（SPEC 8）：

- PR の本文、コミットメッセージ、答えのコメントには、元の PR の URL や `owner/repo#123`、メンションを書かない。投稿の前にスクリプトが確かめる
- 元のリポジトリの `.github/` の中のファイルは練習用ブランチに置かない（元のワークフローがこのリポジトリで動くのを防ぐ）
- 元のコミットは持ち込まず、ファイルの中身だけを bot として新しくコミットする
- 自分のレビューコメントにも、元の PR の URL を貼らない

元のリポジトリのライセンスが MIT・Apache-2.0・BSD・ISC でないお題は、PR を作らない（公開サイトだけで出題する）。

既存のお題に後から PR を作るときは、Actions の「練習用のPRを作る」（`.github/workflows/make-drill-pr.yml`）を、お題の ID を入れて実行する。

## CI

`.github/workflows/ci.yml`。PR と `main` への push で動く。

- `test`：単体テスト、型の検査、重複と未使用のコードの検出、テスト用のお題でのビルド
- `guard`：コミットメッセージや PR の本文に元の OSS の PR・Issue への参照（URL や `owner/repo#123`）がないこと、ワークフローのコミットが問題ファイルの追加か取り下げだけであることを確かめる

### リンク確認

`.github/workflows/link-check.yml`。年に1回（12月1日）と手動実行で動き、公開済みの答えと観点図鑑の `docs` のリンクが切れていないかを確かめる（`node scripts/check-links.mjs`）。切れたリンクがあれば失敗する。

- 答えのリンクは、お題の ID と件数だけを Summary に出す（URL は答え合わせの手がかりになるため）。直すときは、答え合わせを済ませてから `answers` ブランチの `<id>.json` を開く
- 観点図鑑のリンクは、観点と URL を出す
- 公開リポジトリでは、60日間リポジトリに動きがないと定期実行が自動で止まる。止まったら Actions のタブで有効にし直す

## デプロイ

`.github/workflows/deploy.yml`。`main` への push（お題の追加を含む）と手動実行で動き、テストとビルドが通ったときだけ GitHub Pages に公開する。

- `main` と `answers` の両方をチェックアウトしてビルドする
- 差分は `.cache/diffs/` に SHA をキーにして保存し、Actions のキャッシュで引き継ぐ（一度取得した差分は再取得しない）
- `answers` ブランチだけを直したときは自動では動かないので、Actions タブから手動で実行する

事前の設定：Settings → Pages → Build and deployment の Source を「GitHub Actions」にする。
