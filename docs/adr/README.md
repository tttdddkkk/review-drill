# Architecture Decision Records

このリポジトリで行った判断と、その理由・検討した他の案を残す。1判断1ファイル。仕様書（`SPEC.md`）には今の仕様とその理由だけを書き、経緯はここに置く。

- 判断を変えるときは既存ファイルを書き換えず、新しい ADR を追加し、古い方の「状態」を「置き換え（00XX）」にする
- 書式は [template.md](template.md) を使う

| No. | 判断 | 状態 |
| --- | --- | --- |
| [0001](0001-astro-and-vue.md) | 静的サイトに Astro と Vue を使い、Next.js は使わない | 採用 |
| [0002](0002-answers-branch.md) | 答えを `answers` ブランチに分け、「答え合わせ」を押したときに読み込む | 採用 |
| [0003](0003-push-problems-directly.md) | お題は PR にせず、デプロイキーで `main` に直接 push する | 採用 |
| [0004](0004-build-without-answers.md) | 答えがまだない問題でビルドを止めない | 採用 |
| [0005](0005-practice-on-github-pr.md) | GitHub の PR でも練習できるようにし、練習用の PR はマージできなくする | 採用 |
| [0006](0006-restrict-claude-tools.md) | お題を作る Claude が使えるツールを、許可リストで厳密に絞る | 採用 |
| [0007](0007-general-perspectives.md) | カテゴリごとに「全般」の観点を置く | 採用 |
| [0008](0008-rotate-repos-per-problem.md) | 対象のリポジトリを1問ごとに回し、作れなければ次のリポジトリで試す | 採用 |
| [0009](0009-originals-in-workflow.md) | オリジナルのお題を、スキルではなくワークフローで作る | 採用 |
| [0010](0010-oss-normal-mode-only.md) | OSS のお題は通常モードだけにし、仕様照合モードはオリジナルのお題で作る | 採用 |
| [0011](0011-show-checklist-before-answers.md) | 観点チェックリストを答え合わせの前から表示する | 採用 |
| [0012](0012-blind-review-for-oss.md) | OSS のお題も答えを見ずにレビューして確かめ、取り下げたお題の ID は使い回さない | 採用 |
| [0013](0013-yearly-link-check.md) | 公開済みのリンクは、年に1回の定期実行で確かめる | 採用 |
| [0014](0014-mention-dispatches-workflows.md) | メンションの依頼は、Claude が読み取り、手動実行と同じワークフローを呼び出す | 採用 |
| [0015](0015-spec-formats.md) | 仕様照合モードに4つの形式を置き、仕様・設計書は PR の本文に載せる | 採用 |
| [0016](0016-retire-by-workflow.md) | お題の取り下げをワークフローで行い、`main` に直接 push する | 採用 |
| [0017](0017-keep-code-clean-in-ci.md) | 型・重複・未使用のコードを CI で検出し、置き場所の決まりを CLAUDE.md に書く | 採用 |
