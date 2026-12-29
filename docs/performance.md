# 性能計測と改善履歴

<!-- 読むとき: 性能の定期点検で変更前後を比較する・負荷と残った制約を確認するとき -->
<!-- 見直した日: 2026-12-29 -->

## 定期点検の進め方

1. 始めるときに基準を今の `main` にそろえる。`scripts/perf/guard-base.txt` に `main` のコミットを書き、`node scripts/perf/score.mjs --save`（約 7 分）で `scripts/perf/baseline.json` を測り直す。端末・ブラウザーの版が変わったときも測り直す。
2. `npm run perf:score -- --out 前.json` で総合点（基準が 100、小さいほど良い）を測る。約 3 分。
3. 値の大きい項目から、`disabled-by-default-devtools.timeline` を含む記録（CDP の `Tracing`）で内訳を取る。`RasterTask` が多ければ塗り直しの範囲、`SoftwareRenderer::DoDrawQuad` が多ければ合成する面の数と頻度、`UpdateLayoutTree`・`Layout` が多ければ測る・書くの往復を疑う。
4. 直したら `npm run perf:guard`（約 2 分）と `npm run perf:guard -- --variant` で見た目・読み上げ・操作が変わっていないことを確かめ、総合点を測り直す。
5. 結果と、見送った案の理由をこの文書に書く。前の版の節は `docs/performance-history-*.md` へ移す。

総合点（`scripts/perf/score.mjs`）は時間ではなく、ブラウザーと Node.js が実行した命令の数、GC 後のヒープ、配布の大きさを、項目ごとに基準との比にして平均する。ほかの作業で端末が混んでいても、同じ版の値は ±0.5 に収まる。画面の描画は CPU で行う設定なので、GPU を使う実機では塗りと合成の差は小さく出る。項目ごとの値は 5〜20% ぶれるため、1 項目だけの差は測り直してから判断する。

見た目の確認（`scripts/perf/guard.mjs`）は、`guard-base.txt` のコミットをその場でビルドし、カタログの全画面・全部品・大量データの操作後を、画素と読み上げの内容で比べ、部品の操作の検査（`catalog/e2e/parts.e2e.ts`）も動かす。今の `guard-base.txt` は 1.53.1 のコミットで、1.54.0 とは大量データの散布図 1 件だけが違いとして出る（[下の節](#悪くなった所)の、意図した変更）。次の点検で手順 1 を行えば消える。

`bash scripts/perf/verify.sh` は、型・単体テスト・文書・ソースの検査と合わせてまとめて行う。通信もプロセス間の接続も拒む隔離の中（DevBoard のスウォームの採点など）でも動くよう、Chromium は `--single-process` で開き、1 つのブラウザーに組（context）を 1 つだけ作る。依存のない場所では `bash scripts/perf/with-deps.sh <コマンド>` を使う。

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
- 以前の計測の数値と、試して戻した案は過去の記録（[1.48.0](performance-history-1.48.md)・[1.47.0 以前](performance-history.md)）にある。同じ案を試す前に読む。

## 2026-12-29　1.54.0 の性能改善（#164）

基準は `ca2d3ab`（1.53.1）。arm64 の macOS、Node.js 26.15.1、Chromium 161。複数のモデルに 129 の候補を総合点で競わせ、最良の案を読んで直したうえで取り込み、点に表れにくい所を追加で直した。同じ場所で前後を続けて測った総合点は **99.9 → 91.9**。

| 場面 | 基準 | 変更後 |
|---|---:|---:|
| 散布図 2,000 点で、近い点を 40 回選ぶ | 19,346 | 2,658 |
| 720 点 × 2 系列の折れ線と縦棒を開く / 幅を変える | 6,687 / 3,614 | 2,237 / 2,096 |
| 図（`Canvas`）をつかんで動かす / ツリーを動かす | 3,257 / 4,307 | 1,103 / 2,091 |
| ダッシュボードを開く / 幅 / 配色 | 2,294 / 5,025 / 2,132 | 1,109 / 1,810 / 795 |
| カタログの概要を開く / 何もしない 1 秒 | 17,966 / 11,419 | 4,748 / 1,846 |
| 8 画面を巡って概要に戻る行き来を 4 周 | 74,672 | 25,267 |

単位は百万命令。GC 後のヒープは、散布図 2,000 点の画面が 7,394 → 4,799 KiB、1 個あたりでは `BoxPlot` 49 → 30、`ScatterChart` 42 → 27、`Waterfall` 39 → 26 KiB。

### 直したことと、効く理由

| 所 | 直し方 | 効く理由 |
|---|---|---|
| 幅を測って描くグラフ（`Chart.tsx`・`Plot.tsx`） | ブラウザーで新しく現れるときは仮の幅で描かず、測った幅で 1 度だけ描く（サーバーの描画とその引き継ぎでは、従来どおり仮の幅で先に描く）。横の罫線は 1 つのパスにする | 現れるときに 2 回作っていた図が 1 回になる |
| 読み上げの表（`SrTable`） | 文字が同じなら作り直さず、`contain:strict` で外の幅の変更から切り離す | 幅・補間・強調の描き直しでは文字が変わらない |
| 散布図の選んだ点（`plot.css`） | 選んでいる間だけ別の面に描く | 重なり順が変わり、同じ面の残りの点まで塗り直していた |
| 図・ツリーと縮図（`Canvas.tsx`） | つかんで動かす間は別の面を画素の単位でずらす。縮図は節・線と窓の枠を分ける | 動くたびの節と文字の塗り直しがなくなる |
| 縦棒の入場と値の変更（`ColumnChart`） | 最初から正の棒が 48 本以上ある系列は、系列ごとに 1 つの面で動かす。少ない系列は従来どおり 1 本ずつ動かす | 棒 1 本ずつの合成がまとまる |
| 切り替えのつまみ・`ScrollBar`・`ScrollMap` の大きさの監視と測る順（`frame.ts`） | `ResizeObserver` を 1 つに共有し、測る・書くを部品をまたいでまとめる（グラフ・`Canvas`・`Collapse` などは部品ごとの監視のまま） | レイアウトの往復が部品の数に比例しない |
| 固定見出し・ダッシュボードの上端（`layout.css`・`panel.css`） | マスクとぼかしは、送っている間だけ掛ける | 送っていなくても掛かっていて、開く・幅や配色を変えるたびに画面全体を重ね直していた |
| 余白の変数（`tokens.css`） | JavaScript が読まない 9 個の `@property` 登録を外し、文字と数だけを受け取るグラフなどの入口で継承を打ち切る | 幅の変更で全要素のスタイルを計算し直していた |
| 回る数字（`rollingText`） | 変わらない桁の要素を共有する（上限 320 個） | 同じ数字の要素を何度も作っていた |
| カタログの概要の背景 | 4 枚を同じ拍で毎秒 6 回動かす | 毎秒 60 回の全画面の重ね直しが減る。1 段の色の差は 1/255 未満 |

取り込み前の確認では、実行基盤の検査が 54 → 16 秒。期限を待つだけの場面が 1 つのロックを共有して順番に動いていたので、場面ごとに分けて同時に動かした。型・ソース・文書の検査とビルドは各 1 秒未満、単体テストは 2〜7 秒、カタログ監査は約 3 分、配布の通し確認は約 90 秒。

### 悪くなった所

- 配布の大きさ: グラフだけを使うアプリの JS は gzip 後 6,493 → 7,162 バイト、全部品では約 2% 増。CSS は 0.3% 増。
- `Collapse` を 1 個置くときのヒープは 3.5 → 3.9 KiB（`AnimatedList`・`Accordion` も約 1 割）。入れ子で余計な動きを始めないための記録の分。
- 散布図で点を選んでいる間、ほかの半透明の点の縁のなめらかさが 1 画素の単位で変わる。位置・色は同じで、見分けられる差ではない。

### 長く使ったとき

6 画面の行き来を 48 周くり返し、要素とイベントは増えなかった。GC 後のヒープは最初の 8 周で増えたあと、1 周 3〜10 KiB まで落ち着く。残りは主にブラウザーのコンパイル結果。表のある部品を付け外しするたびに `MediaQuerySet` が 1 個（約 200 バイト）残るが、部品の JavaScript と CSS を外した同じ HTML でも残るので、Chromium の内部の記録と判断した。

### 測ったうえで見送ったもの

| 候補 | 測った値 | 見送った理由 |
|---|---|---|
| 読み上げの表を HTML の文字列で渡す | 総合点で約 0.9 | 値が変わるたびに表を作り直し、読み上げの位置を失う。Trusted Types を使うアプリで動かない |
| 吹き出しのイベントを文書全体で 1 つにまとめる | 94.97 → 95.01 | 効果がない |
| 読み上げの表の列幅を固定で決める | 94.97 → 95.09 | 効果がない |
| 吹き出しの状態を全グラフで共有する・表の行の配列を残さない | 96.23 → 96.31〜96.35 | 効果がない |
| 選んだ点を別の面に描くのを、ヒートマップ・タイムライン・レーダーにも広げる | ヒートマップは 26 → 35、ほかは差がないか小さい（百万命令 / 回） | 塗り直す範囲がもともと小さく、面を増やす費用が勝つ |
| 概要の背景のぼかしをグラデーションに替える | 何もしない間の仕事 −11% | 動かす頻度を下げるほうが大きく効き、見た目も変わらない |
| 監査のホバーの待ち時間 | 測定の合計 1,020 秒のうち 388 秒 | 遅れて出る見た目の変化を見つけるための待ち（[1.48.0 の判断](performance-history-1.48.md#測ったうえで見送ったもの)と同じ） |

残る大きな項目は、数字 400 個を同時に回す・骨組み 30 個を動かし続けるなど、動かす数に比例する分。記録では 1 コマあたり 4 ミリ秒以内で、突出した処理は残っていない。GPU を使う実機・モバイル端末の電力・数日間の連続稼働は測っていない。
