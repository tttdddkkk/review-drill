# review-drill

コードレビューの力を鍛えるための、個人用のリポジトリ。OSSのマージ済みPRを題材に自分でレビューし、実際のレビューの指摘と答え合わせをする。仕様は作者の手元の仕様書（SPEC.md）にある。

## 構成

| 場所 | 中身 |
| --- | --- |
| `src/content/problems/` | 問題のメタ情報（1問1ファイル）。コードは持たず、PRのURLとSHAだけ |
| `src/content/perspectives/` | 観点図鑑（1観点1ファイル） |
| `src/components/` | 練習画面（Vue） |
| `src/lib/` | データの形（`schema.mjs`）、差分の取得と解析、答えの検証。ビルドとスクリプトの両方が使う |
| `scripts/` | 取得スクリプト・答えの検証スクリプト |
| `config.yml` | お題生成の初期値と、陳腐化アラートの期間 |
| `answers` ブランチ | 答えのJSONだけ。main には置かない（うっかり見ないため） |

## 使い方

Node 22.12 以上。

```sh
npm install
npm run demo        # テスト用のお題（tests/fixtures）で練習画面を開く
npm test            # 単体テスト
npm run build:demo  # テスト用のお題でビルド
```

### 本物のお題で動かす

```sh
git worktree add answers answers        # answers ブランチを answers/ に置く（初回のみ）
GITHUB_TOKEN=$(gh auth token) npm run dev
```

- 差分はビルド時に GitHub API から取得し、`.cache/diffs/` に保存する（SHA がキーなので一度取れば再取得しない）
- 答えがない問題があるとビルドは失敗する。答えなしで確かめるだけなら `ALLOW_MISSING_ANSWERS=1` を付ける
- 答えが差分・観点図鑑と合わない（行が差分にない、観点が図鑑にない、メンションが残っている など）ときもビルドは失敗する

## お題を作る（取得スクリプト）

ローカルの `gh`（認証済み）で動く。Claude は使わない。

```sh
npm run fetch-problem -- https://github.com/vitejs/vite/pull/12345            # 通常モード
npm run fetch-problem -- https://github.com/vitejs/vite/pull/12345 --mode spec  # 仕様照合モード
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
- `spec_ref` は練習画面の仕様に付く S1, S2… の番号。問題ファイルの本文を、段落・行と「。」で区切って数える
