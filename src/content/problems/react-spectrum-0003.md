---
id: react-spectrum-0003
mode: normal
source:
  repo: adobe/react-spectrum
  pr: 1695
  url: https://github.com/adobe/react-spectrum/pull/1695
  base_sha: "efbc96af731b0820a50731049fabc17d20536edd"
  head_sha: "5058429d0ede6b2189eaf2dd84599bdfd72a4ae4"
perspectives: [correctness-general]
created: 2026-11-28
---
オーバーレイの位置を計算する処理で、初回マウント時にちらつきが起きることがある。
初期位置が最初に返され、本来の位置の計算は後から実行されるのが原因である。
初回マウント時にオーバーレイがちらついてはならない。
ブラウザが描画する前に位置を計算し、正しい位置で表示する。
