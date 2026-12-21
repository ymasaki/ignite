# 性能計測と改善履歴

<!-- 読むとき: 性能の定期点検で変更前後を比較する・負荷と残った制約を確認するとき -->
<!-- 見直した日: 2026-12-22 -->

## 同じ入力で比較する

`git archive <コミット>` で基準を一時ディレクトリに展開し、同じ lockfile の依存を使って前後をビルドする。リポジトリの根で**今回の計測スクリプト**に基準の場所を渡し、JSON は前後で分ける。ブラウザーはヘッドレス。混雑に左右される時間と併せて、結果、要素・呼び出しの数、GC 後ヒープ、CPU 時間、最大 RSS を比べる。

```sh
npm run build
node scripts/perf/startup.mjs
for kind in cli code search kpi avatar
do
  NODE_ENV=production node --expose-gc scripts/perf/scaling.mjs "$kind"
done
node --expose-gc scripts/perf/geometry.mjs
node --expose-gc scripts/perf/check.mjs shell
node --expose-gc scripts/perf/check.mjs worktree
node --expose-gc scripts/perf/check.mjs index
node --expose-gc scripts/perf/check.mjs audit
node scripts/perf/io.mjs hash
node scripts/perf/io.mjs HEAD
node scripts/perf/io.mjs GET
node scripts/perf/io.mjs GET6
npm run perf:parts -- --cases kpi,kpi8 --runs 3
npm run perf:parts -- --cases faces,marks,columns,timeline,code,tree --runs 3
npm run perf:parts -- --cases live,toast,focus,select,menu,series,charts,table --runs 3
npm run perf:parts -- --cases grid,branch,narrow,scene,plain,scatter,combo,small,day,wave --runs 3
npm run perf:parts -- --runs 1 --out /tmp/ignite-parts.json
npm run perf:many -- --out /tmp/ignite-many.json
npm run perf:catalog -- --runs 1 --rounds 16 --out /tmp/ignite-catalog.json
```

上の Node コマンドは最後に比較元のディレクトリを指定できる。`perf:parts` と `perf:many` は `--src`、カタログは `--dist` で同条件のビルド済み資源を渡す。既存の検索・候補・タイル・字句分けの定点計測は[コード品質の計測](code-health.md)を参照する。

点検は次の順で進める。`perf:many`（全部品を同じ数だけ並べる総当たり、約1分）で、レイアウトの回数が個数に比例する部品を探す → 該当する部品だけ直す → `perf:parts` と `perf:catalog` で実際の画面と操作を前後で比べる。

- `perf:many` の見方：取り付け・幅の変更の「レイアウト」が100個で100回以上なら、測る処理と書く処理が交互に走っている。`src/ui/frame.ts` の `measureThenWrite` に測る処理を渡し、書き込みを返す形にすると1〜数回になる。測った結果で状態を変えて描き直すもの（`setState`）は、先に出た画面がちらつくのでその場に残し、DOM への書き込みだけを後ろへまとめる。
- 新しい部品は `scripts/perf/parts/many.tsx` に見本を足す（載せ漏れは `tests/coverage.test.ts` が止める）。`tests/perf-many.test.tsx` が、全部品を2個と8個並べて「書いたあとに測る」往復の回数が同じことを確かめる。1画面に1つだけ置く前提の `Canvas`・`StackTimeline`・`ScrollMap` は対象外。
- 以前の計測の数値と、試して戻した案は[過去の記録](performance-history.md)にある。同じ案を試す前に読む。

## 2026-12-22　1.48.0 の性能改善（#156）

基準は `9b41777`（1.47.3）。arm64 の macOS、Node.js 26.15.1、同じ lockfile の Chromium。ほかの作業と端末を共有しているので、時間の小差は判断に使わない。矢印は基準 → 変更後。

### 同じ部品を100個並べる

全99例を `perf:many` で比べた。取り付けのレイアウトの合計は2,728 → 336回、スタイルの計算は4,332 → 1,443回、幅を1回変えたときのレイアウトは750 → 450回。要素の少ない見本なので、取り付けのタスク時間の合計は1,743 → 1,774msで差がない。レイアウト1回の費用は画面の要素数に比例するので、効くのは要素の多い画面になる。1個あたりのヒープの合計は972 → 974 KiB、取り外した後に残る要素とリスナーは前後とも0。

| 部品 | 取り付けのレイアウト | 原因と直し方 |
|---|---:|---|
| `Segmented`・`Tabs` | 401 → 2 | つまみの位置を1つずつ測って書いていた。全部測ってから書く |
| `Pagination` | 301 → 2 | 同上 |
| `Expandable` | 101 → 2 | 高さの書き込みだけを後ろへまとめる |
| `CollapseInline` | スタイル計算 101 → 2 | 同上 |
| `Panel` | 203 → 5 | 見出しの固定の判定とスクロールバーをまとめる |
| `ScrollMap` | 202 → 3 | 窓の位置と属性の書き込みをまとめる |
| `Canvas` | 501 → 101 | 縮図を位置決めの前に測り、同じ値の属性を書かない。重複していた窓の `resize` の購読も外した（リスナー13 → 12） |
| `StackTimeline` | 502 → 104 | 大きさが変わらないときは並べ直しの描画を省く。縮図の色は canvas の寸法を変える前に読む |

`Canvas` と `StackTimeline` は測った結果で描き直すので、1個につき約1回が残る。1画面に1つの部品なので、これ以上は分けない。

### 表の選択と監査の入力の照合

- `DataTable` の行を `memo` で分け、選択で変わった行だけを描く。1,000行で10回選ぶスクリプトは71 → 9ms、タスク時間は203 → 136ms。GC後ヒープは6,561 → 6,730 KiBに増える。値が変わり `rows` を毎回作り直す更新は19 → 21msで、差はわずか。
- 監査は1回の実行で同じ入力を最大3回照合し、そのたびに `node_modules`（28,746件）の全バイトを読んでいた。同じプロセスの中では、装置・番号・大きさ・更新時刻・変更時刻がナノ秒まで同じファイルを読み直さない。2回目以降の照合の CPU は4.3 → 0.4秒、経過は3.6 → 0.4秒。最初の照合は従来どおり全バイトを読み、そのファイルを読み始める前の2秒以内に変わっていたものは記録せず、次の照合でも読み直す。

### カタログの前後

（変更後のカタログのビルド待ち。計測後に書く）

### 測ったうえで見送ったもの

| 候補 | 測った値 | 見送った理由 |
|---|---|---|
| CSS のセレクターの書き換え | 照合はスタイル計算の約5%（`maps` で987ms中45ms） | 全部なくしても効果が小さく、読みやすさを失う |
| グラフの選択・ホバー時の全体の描き直し | ツリーを6回選んでスクリプト15ms | 1回あたり3ms以下で、1フレームに収まる |
| ショートカット付きのボタンの共有の購読 | 200個で10回押して4ms | 個数に対して十分小さい |
| `Steps`・`LoginForm` などのスタイル計算 | 100個で約100回、タスク時間9〜19ms | コンテナクエリの仕組みによるもの。レイアウトは1回 |
| 監査のホバーの待ち時間 | 測定時間の合計1,540秒のうち394秒 | 配布先の遅延付きの見た目の変化を見つけるための待ち。短縮すると見落とす |
| CLI・文書の検査 | `ignite check` 0.09秒・最大 RSS 約51 MiB、`docs.mjs` 0.19秒 | 起動の時間がほとんど |
| カタログのページの遅延読み込み・行や点の部分表示・配信の要求の統合 | [過去の記録](performance-history.md#残る費用と判断) | 前回までに試して、開く時間の悪化や操作対象の欠けがあり戻した |

実アプリの通信の遅れ、モバイル端末の電力、数日間の連続稼働は測っていない。限界まで共有端末に負荷を掛ける試験もしていない。
