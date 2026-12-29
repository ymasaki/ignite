# Ignite の構成

<!-- 読むとき: Ignite 自身の構成・公開入口・ビルドを変えるとき、変更に対応する確認を探すとき -->
<!-- 見直した日: 2026-12-29 -->

Ignite 自身を変更するときの案内。デザインの規約は [DESIGN.md](DESIGN.md)、作業ルールは [AGENTS.md](AGENTS.md)、アプリへの組み込みは [採用手順](docs/adopting.md) を正本とする。プロジェクト概要は [README.md](README.md)、どの文書をいつ読むかは [docs/README.md](docs/README.md) に置き、同じ内容の `PROJECT.md` は設けない。

## 責務と依存の向き

| 場所 | 持つもの | 境界 |
|---|---|---|
| `src/ui/`・`src/format/` | React の部品・配置計算・日付・検索・ファイルの大きさの処理 | 業務の語・採用アプリのデータ型やコードを持たない |
| `src/styles/` | トークン・スキン・モード・部品の CSS | 読み順は `index.css`、層の規約は DESIGN 0 章 |
| `src/skin.ts`・`src/assist.ts`・`src/contrast.ts` | テーマ・表示の補助・コントラストの測定規則 | 部品と監査で共通の定義を使う |
| `cli/` | `init`・`check`・`sync`・`upgrade`・`version` | 採用アプリのソースや設定を扱う Node.js 用の入口 |
| `audit/` | Playwright・axe による描画の測定と集計 | 共通の定義を `src/` から読み、アプリは公開設定で測定を接続する |
| `templates/` | アプリのひな形・規約節・監査スキル・拡張例 | コピー後にアプリが持つものと、同期で更新するものを分ける |
| `catalog/` | 全部品の実例・操作テスト・共通監査の対象 | Vite の alias で `src/` を直接読む。パッケージには配布しない |
| `tests/`・`scripts/` | 単体テスト・ビルド・監査実行・配布検証・表示の負荷の測定（`scripts/perf/`） | 採用側の業務テストを持ち込まない |

採用アプリは Ignite の公開入口を使い、その上にテーマと固有部品・画面を重ねる。Ignite から採用アプリへは依存しない。詳細は [DESIGN 0 章](DESIGN.md#0-層とカスケード)、拡張の所有範囲は [拡張ガイド](docs/extensions.md) を参照する。

## 公開入口とビルド

公開入口と配布対象の定義は `package.json` の `exports`・`bin`・`files`。

| 使う入口 | 元ソース | 配布物 |
|---|---|---|
| `@ymasaki/ignite` | `src/index.ts` | `dist/index.js`・`dist/src/index.d.ts` |
| `@ymasaki/ignite/styles.css` | `src/styles/index.css` | import 順に展開した `dist/styles.css` |
| `@ymasaki/ignite/tokens.css` | `src/styles/tokens.css` | `dist/tokens.css` |
| `@ymasaki/ignite/audit` | `audit/index.ts` | `dist/audit.js`・`dist/audit/index.d.ts` |
| `ignite` | `cli/index.ts` | `dist/cli.js` |
| `@ymasaki/ignite/DESIGN.md`・`@ymasaki/ignite/package.json` | 同名ファイル | 規約の入口（章の本文は配布する `docs/design/`）と版・入口の定義 |

`npm run build` は `scripts/build.mjs` を実行する。JavaScript は esbuild、型定義は `tsconfig.build.json` による TypeScript 7、CSS は import の順を保った展開で作る。React、監査の Playwright・axe は外部依存として残す。使用したアイコンは部品に同梱し、その権利表記を `dist/THIRD_PARTY_LICENSES.txt` に添える。カタログのビルドは同梱した React などの権利表記を毎回出す（[外部パッケージの権利表記](docs/releasing.md#外部パッケージの権利表記)）。`prepack` も同じビルドを行う。 TypeScript 7 は `typescript-native` の npm alias で導入し、型検査・型定義出力・コミット前検査は `node node_modules/typescript-native/bin/tsc` を明示し、6系と共通の `.bin/tsc` の導入順には依存しない。解析パーサが任意で使う実験版の `@typescript/native` とは名前を分ける。JavaScript API を必要とする品質解析には、`typescript` の alias で公式の `@typescript/typescript6` 互換APIを残す。

`dist/` とともに `DESIGN.md`・`CHANGELOG.md`・`docs/`・`templates/` を配る。README は npm が同梱する。AGENTS・CLAUDE・この文書は開発リポジトリ用で、配布対象に加えない。生成した `dist/`・`catalog-dist/`・検査結果・`releases/` は Git に追加しない。

部品とカタログのアイコンは `@tabler/icons-react/dist/esm/icons/*.mjs` から個別に読み込む。全アイコンを Node の起動時に読み込むことを避ける。`scripts/smoke.mjs` は配布する型にアイコンの個別パスがないことと、ESM と CommonJS 変換後のサーバー描画が一致することを確認する。開発時は個別ファイルに型を提供する Tabler 3.52.0 以降を使う。

カタログの変更履歴は設定の詳細を開くときに読み込む。Vite が生成した履歴用の JavaScript も配信用ファイルに含める。負荷条件ごとの計測と比較手順は[性能計測と改善履歴](docs/performance.md)を参照する。

## 同期するものとアプリが保つもの

- `init` はまだないひな形・設定を置く。既存のひな形・設定とスクリプト定義を保持し、規約の管理節・スキルは同期する。
- `sync` の正本は `templates/agent/`。`cli/sync.ts` が AGENTS（CLAUDE があればそれも）の管理節と、`.claude/skills/ignite-audit`・`.agents/skills/ignite-audit` を更新する。管理節の外は保つ。
- コピー後のアプリ・テーマ・監査設定・拡張例は採用側が保つ。更新の際にひな形全体をコピーし直さない。
- `upgrade` は依存更新後、新版の CLI に変更履歴の表示・同期・静的検査を渡す。vendor 運用ではアーカイブのパスを明示する。失敗時の扱いは [採用手順](docs/adopting.md#更新を確定する) を参照する。

## 変更と確認の対応

開発には jsdom の必要版を満たす Node.js `^24.15.0 || >=26.0.0` と `bash scripts/setup.sh` を使う。各系列の最新パッチを適用する。採用アプリが配布物を使うときの下限は `package.json` の `engines` を正本とする。依存の導入前に、共通Gitディレクトリへ完成済みの pre-commit 入口を排他的に配置する。別のhookや `core.hooksPath` があれば上書きせず停止する。コミット時は同じ入口の `--commit` がステージした全内容（skip-worktreeを含む）を一時コピーへ取り出して空白・文書・型を検査し、成功・失敗時にコピーを消す。依存はそのworktreeのものを利用し、定義変更時の再導入と全件確認は取り込み前に行う。全件成功票は作らない。必須の一括確認は `bash scripts/test.sh`。進み具合の行の頭は `IGNITE_PROGRESS_PREFIX` で呼び出し元の書式に合わせられる（既定は `progress:`）。途中の確認には次の対応を使い、一括確認の代わりにはしない。

| 変更 | 関連する確認 |
|---|---|
| 部品・トークン・公開 API | `npm run typecheck`、`npm test -- --maxWorkers=2`。`tests/coverage.test.ts` が DESIGN（`docs/design/` を含む）・公開入口・カタログの載せ漏れを検査する |
| UIの状態・通知・後片付け | `tests/ui-*.test.tsx` は各テストの `@vitest-environment jsdom` と `tests/dom.tsx` で、ウィンドウを開かずに実行する。`npm test -- --maxWorkers=2` と既存の行カバレッジ計測の両方で動く。寸法・Observer・アニメーションの代替はテスト内だけに置き、実描画・実入力は下記のカタログE2Eで確認する |
| キー操作・フォーカス・描画 | `catalog/e2e/parts.e2e.ts` とカタログ監査。例: `npm run audit:design -- --grep DatePicker` |
| 静的検査 | `tests/check.test.ts`・`tests/staged.test.ts` と、ビルド後の `npm run check:design` |
| 初期化・同期・更新 | `tests/cli.test.ts` と `npm run smoke` |
| 画面の測定・前後処理 | `tests/audit.test.ts`、`catalog/e2e/audit-extension.e2e.ts`、カタログ監査 |
| 監査の実行・配信・公開処理 | `node --test --test-concurrency=3 scripts/hooks.test.mjs scripts/test-entry.test.mjs scripts/health.test.mjs scripts/audit-cache.test.mjs scripts/audit-runner.test.mjs scripts/serve-catalog.test.mjs scripts/release.test.mjs scripts/third-party-notices.test.mjs scripts/docs.test.mjs` |
| コード品質の計測 | `scripts/health/` の各コマンドが解析・行カバレッジ・計算の速さを測る。対象と実行方法は [コード品質の計測](docs/code-health.md)を正本とし、`scripts/health.test.mjs` で出力と失敗時の扱いを確認する |
| 表示の速さ・要素数・メモリ | まとめて比べるときは `npm run perf:score`（命令の数・ヒープ・配布の大きさの総合点）と `npm run perf:guard`（見た目・読み上げ・操作が基準と同じことの確認）。進め方は [性能計測](docs/performance.md#定期点検の進め方)。内訳は `npm run perf:parts`（部品を数百個並べた見本。`scripts/perf/parts/`）と、ビルド済みカタログを渡す `npm run perf:catalog -- --dist <ディレクトリ>`。ウィンドウを開かない Chromium で、レイアウト・スタイルの計算の回数、要素数、ヒープ、何もしない間の処理を出す。時間は端末の負荷でぶれるので合否には使わず、同じ端末で変更の前後（`perf:parts -- --src <前の作業ツリー>`）を比べる。同じ部品を多数並べたときの費用は `npm run perf:many`（全部品の総当たり。見本は `scripts/perf/parts/many.tsx`）。増やさない決まりの回帰は `tests/perf.test.tsx` と `tests/perf-many.test.tsx`（書いたあとに測る往復が個数に比例しない） |
| 文書 | `node scripts/docs.mjs`（大きさ・行の長さ・索引・リンクと節・パス・`DESIGN.md N 章` の参照・見直した日）。自己テストは `scripts/docs.test.mjs`。索引の作り直しは `--write`、見直しの一覧は `--report`。決まりは [AGENTS.md の「文書を保つ」](AGENTS.md#文書を保つ) |
| パッケージ・ひな形・ビルド | `npm run smoke`。実際に pack して、空環境への導入・同期・模擬次版への更新を確かめる |

一括確認は、スクリプトのテスト → 文書の検査 → 型 → 単体テスト → ビルド → 静的検査 → Chromium の準備 → カタログ監査 → smoke の順に実行する。実行基盤のテストは同時に3ファイルまで起動する。単体テストは `vitest.config.mjs` の `vmForks` プール・最大2 workerでワーカーを再利用しながらファイルごとに隔離して実行し、カタログ監査の測定は6 workerで実行する（判定は測定のあとに記録を集計する）。各工程の時間・終了値と監査のロック待ち時間を出す。カタログ監査だけは同じ保存済み入力・環境での成功を24時間まで再利用できる。条件と強制再測定は [カタログ監査](docs/catalog-audit.md#同じ成功結果の再利用)を参照する。単体・型・ビルド・smoke は毎回実行する。カタログだけではパッケージのビルドや配布後の動作は確かめられない。

重い検証（`typecheck`・`unit-test`・`build`・`catalog-test`・`smoke-test`）は `devboard.json` の `farm.steps` に `scripts/farm-run.sh` 経由で登録しており、`devboard-farm run <工程名>` で別の Mac で実行できる（`unit-test` は `--test-name-pattern` / `--exclude`（DevBoard は `--` で始まる英小文字・数字・`-` だけのフラグを受け付けるため、`-t` や `--testNamePattern` は登録しない）、`catalog-test` は `--grep` / `--grep-invert`、`smoke-test` は `--skip-audit` を渡せる）。`scripts/test.sh` は `DEVBOARD_FARM_CHECKS=1` かつ `DEVBOARD_RESOURCE_FARM` があるとき（受け手ジョブ内 `DEVBOARD_FARM_JOB=1` を除く）だけ `types`・`unit`・`catalog`・`smoke` を `devboard-farm run` へ委譲し、終了コード 64 のときはこの Mac で実行する。共通 Git フック・`/tmp` ロック・公開処理を検証する `harness` とローカルの `dist/` を使う `build`・`check` はこの Mac 専用として残す。

監査の実行入口・共通ロック・復旧時の確認は [カタログ監査](docs/catalog-audit.md)、開発用と常用カタログのポート・ビルド・起動は [公開手順](docs/releasing.md#ステージングとプロダクション) にまとめる。版の判断と配布方式も同文書を正本とする。
