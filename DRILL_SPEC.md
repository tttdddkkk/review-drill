S1 ■ 期待する挙動
S2 KeepAlive の中で transition に包まれた子が一度も表示されないとき、after-enter イベントは発火しない。
S3 transition が実際には適用されていない場合は、enter 系のフックを呼ばない。
