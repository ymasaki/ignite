# Ignite の版と公開

<!-- 読むとき: 版を決める・変更履歴を書く・ステージングやプロダクションへ出すとき -->
<!-- 見直した日: 2026-12-14 -->

## 版の付け方

採用アプリは固定版とlockfileで再現し、更新版を明示的に選びます。次の基準で版を決めます。

| 版 | 変更 | 例 |
|---|---|---|
| major | アプリの構成や主要な公開APIなどを抜本的に変える | 全体の移行が必要になる設計刷新、主要API体系の置き換え |
| minor | 部品や機能の追加、局所的な見た目・規約・監査の更新 | 部品・修飾・トークン・スキンの追加、配置や内部HTMLの改善、監査の測定の追加 |
| patch | 決まりどおりでなかったものを直す | 不具合修正、文書の修正 |

局所的な調整が必要という理由だけではmajorにしません。minorでも採用側に調整が必要なら、変更履歴の `### 破壊的変更` に影響と直し方を書きます。版番号だけで互換性を判断せず、更新時にはこの節も確認します。

公開の約束に含まれるのは `src/index.ts` の出力、CSS のクラス名とトークン名、`DESIGN.md` の決まり、`ignite` の命令、`defineIgniteAudit` の設定です。

## 変更履歴

`CHANGELOG.md` に版ごとの節を足します。`ignite upgrade` はこの節を採用アプリの開発者と AI エージェントに見せます。

```md
## 1.2.0（2026-11-15）

### 追加

- ...

### 破壊的変更

- 何が変わったか。アプリの何をどう直すか
```

見出しの形（`## 版`、`### 破壊的変更`）は `ignite upgrade` が読むので変えません。破壊的変更には、直し方を必ず書きます。

## ステージングとプロダクション

ステージングは、検査済みの変更を main に取り込み、そのソースを読むカタログへ反映する段階です。部品変更時はカタログも更新します。取り込み後に `bash scripts/build-catalog.sh` を実行し、未コミット変更と対象コミット（`IGNITE_COMMIT`。未指定なら HEAD）を照合したうえで、その固定コピーから配信用カタログを `catalog-dist/` へビルドします。配信は `bash scripts/start-catalog.sh` で起動し、停止まで動きます。`PORT`・`HOST` を渡すとそこで待ち受けるため、実行環境が割り当てたポートで動かせ、別プロジェクトと固定ポートを奪い合いません（`PORT` 未指定なら5199番、`HOST` 未指定なら127.0.0.1）。既に起動中なら、取り込み後にブラウザを再読み込みすると更新済みの配信用ファイルを表示します。ポート競合時は別ポートへ逃げずに失敗します。ビルド済みカタログはNode.js標準機能で配信し、通常起動にVite・Rolldownや依存の再インストールは不要です。初回ビルドには従来どおり開発依存とネイティブライブラリが必要です。worktreeの一時検証には `bash scripts/start-catalog.sh 15222` のように別ポートを指定し、検証後に停止します。

プロダクションは、人が公開を決めて `node scripts/release.mjs` を実行し、GitHub Releaseへパッケージを配布する段階です。対象コミットは `IGNITE_COMMIT` で指定し、未指定なら HEAD です。リポジトリ `ymasaki/ignite` はPublicで、Releaseの添付は認証なしでも取得できます。`gh` に `ymasaki` アカウントでログインしておきます。ghの有効アカウントが別のアカウント（例: 会社用）に切り替わっていても、`release.mjs` は `gh auth token --user ymasaki` で取り出したトークンだけを `gh` とGitの送信（`gh auth git-credential`）に渡します。`ymasaki` の認証がなければGitHubへ触らずに停止します。GitHubへの読み取りが通信の失敗（接続のタイムアウトなど、HTTPの応答がないもの）で止まったときは、少し待って2回まで再試行します。Releaseの作成・公開・添付は二重にしないよう再試行せず、失敗したら停止し、次の実行で状態を読み直して続けます。`main` へのpushは、GitHubへ接続できずに失敗したときだけ、少し待って `main` を読み直してから2回まで送り直します（同じコミットへの早送りなので、届いていれば読み直しで止まり、二重にはなりません）。それ以外のpushの失敗は再試行せずに停止します。GitHubの `main` が対象コミットより遅れていれば、対象コミットを `main` へ早送りだけで送ります。同じか既に含まれていれば送りません。分岐していて早送りできない場合は、強制上書きせずに停止します。送信後もコミットが見つからない、未コミット変更や対象コミットとの不一致がある場合は停止します。`main` 以外のブランチの送信や可視性の変更は行いません。

固定コミットの一時コピーで `npm ci --include=dev`・一括検査・`npm pack` を実行します。成功したtgz、`SHA256SUMS`、由来のコミットを記した `COMMIT` とローカル限定の `VERIFIED.json` を、一時保存先から `releases/<版>/` へまとめて移します。版単位のロックで並行実行を止めます。同版の保存先がある場合は、検証記録・コミット・全ファイルのハッシュが一致するときだけ再利用し、作り直しません。検証記録がない過去の配布物や内容が違う版は上書きせず停止します。内容を変える場合は版を上げます。

GitHubでは `v<版>` のdraftを作り、不足する3添付（tgz・`SHA256SUMS`・`COMMIT`）だけを追加します。既存添付をダウンロードして照合し、不一致・余分な添付・異なる元コミットなら停止します。全添付が一致し、タグの元コミットを再確認してから公開します。公開済みの場合もタグと3添付を照合し、一致すれば書き換えずに成功します。成功したら、呼び出し元が `release` ブランチをそのコミットへ進めます。生成物はGit管理外です。

通信失敗時は同じコミットで公開を再実行できます。添付や公開が成功した後に応答だけ失われても、既存の状態を読み直して照合します。ロック `releases/.<版>.lock` が残った場合は、該当プロセスが終了していることを人が確認してからそのロックだけを除去してください。稼働中や確認不能のロックは削除しません。不一致時にRelease・添付・タグを消してやり直す運用はしません。

採用側の3添付の取得・照合・相対 vendor への導入は [採用手順](adopting.md#1-固定版を取得する) にまとめます。

ローカル準備だけの場合は `bash scripts/prepare-package.sh` を使います。固定コミットの検査と同じ検証記録による再利用を行い、GitHubには接続しません。この処理も本番処理もレジストリへは発行しません。過去の承認済みアーカイブを新しく作った同版のファイルで置き換えません。

## カタログの公開（GitHub Pages）

カタログは `https://ymasaki.github.io/ignite/` でも公開します。GitHub の `main` が更新されると、`.github/workflows/pages.yml` が `CATALOG_BASE=/ignite/` でカタログをビルドし、Pages へ配信します。`main` は「プロダクションへ」の `release.mjs` だけが送るので、Pages はプロダクションと同じ時点で更新されます。ステージングのカタログは資源を相対パス（`CATALOG_BASE=./`）で参照するようにビルドし、`http://ignite-catalog.localhost:18490/` での配信のほか、`catalog-dist/index.html` をファイルとして資源ごと読む表示（遠隔の端末での閲覧など）でも同じものを開けます。カタログの画面の切り替えはクエリ（`?nav=…`）だけで行うので、相対パスでも深い URL で資源を見失いません。手で配信し直すときは、GitHub の Actions から同じ手順を `workflow_dispatch` で動かします。

最初の一度だけ、人がリポジトリの Settings → Pages の Source を「GitHub Actions」にします。

## 外部パッケージの権利表記

配布物が外部パッケージのコードを同梱したら、その著作権表示・ライセンス文・NOTICE を `THIRD_PARTY_LICENSES.txt` として一緒に配ります。手で書かず、ビルドが同梱したモジュールから毎回作り直します（`scripts/third-party-notices.mjs`）。依存を足す・上げるだけで表記も追従します。

| 配布物 | 同梱する外部コード | 表記 |
|---|---|---|
| パッケージ（tgz） | `@tabler/icons-react` の使用するアイコン。React・Playwright・axe は外部依存。`@tabler/icons-react` はアプリでも使えるよう従来どおり必須の peer に指定する | `scripts/build.mjs` が `dist/THIRD_PARTY_LICENSES.txt` を作る |
| カタログ（ステージング・GitHub Pages） | `react`・`react-dom`・`scheduler`・`@tabler/icons-react` と、Vite・Rolldown が差し込む補助コード | `catalog/vite.config.ts` が毎回 `THIRD_PARTY_LICENSES.txt` を出し、`index.html` の `<link rel="license">` から指す |

開発依存（ビルド・型・テスト・解析の道具）は配布物に入らないので表記の対象外です。台帳で Apache-2.0・LGPL・MPL に分類される TypeScript・Playwright・ESLint 系・`eslint-plugin-sonarjs`・`axe-core`・`lightningcss` などもこれに当たります。`@axe-core/playwright`（MPL-2.0）は任意の peer で、利用者が入れたものを使い、配布物には含めません。

同梱したパッケージのライセンスが表記の同梱だけで済むもの（MIT・ISC・BSD・0BSD・Apache-2.0・Zlib・BlueOak-1.0.0・CC0-1.0）でない場合や、ライセンス文のファイルがない場合は、ビルドが止まります。止まったら、同梱をやめる（外部依存として残す・peer にする）か、置き換えを検討します。GPL・LGPL・MPL などのソース公開の義務がかかるものを許可に足すのは、オーナーの判断を経てからにします。ライセンスの記載は `package.json` を手がかりにしつつ、食い違いがあれば取得元の LICENSE を正とします。

## 代替経路: レジストリへの発行

現在の公開手順（`scripts/release.mjs`）はレジストリへ発行しません。以下は GitHub Packages を使う場合の手動手順です。切り替え条件は [採用手順](adopting.md#github-packagesへ切り替える条件)を確認します。

1. `package.json` の版と `CHANGELOG.md` を直す
2. `bash scripts/test.sh` を通す。`npm pack --pack-destination /tmp` で公開せず配布物も確認する
3. `git tag v1.2.0` を付けて push する
4. `npm publish`（`publishConfig` で GitHub Packages へ。`write:packages` の権限が要る）

`npm pack` と `npm publish` は `prepack` でビルドしてから配布物を作ります。開発依存を含めて `npm ci` しておきます。`--ignore-scripts` はこの保証を省くため、通常の配布では付けません。`prepare` は開発時と Git 経由の導入に備えて維持しています。

### レジストリへ初めて発行する前に

リポジトリ `ymasaki/ignite` が存在することを確認し、`package.json` の `repository` と一致させます。パッケージの名前の範囲 `@ymasaki` は GitHub のアカウント名と一致する必要があります。

### 初回固定版と認証の確認記録（2026-11-01）

当時の gh 認証は Packages 権限がなく一覧取得が403で、レジストリ配布の成立を確認できませんでした。現在の公開スクリプトによる Release 配布とは別の記録です。初回固定版1.1.1の元コミット・ハッシュは [採用手順の記録](adopting.md#初回固定版の記録2026-11-01) に残しています。本棚卸しでは外部の発行・取得状態を再確認していません。

発行は人が行います。classic PATのwrite:packagesとパッケージへのWrite権限を用意し、秘密管理から環境変数へ渡したうえでユーザー設定（Git管理外）でnpm.pkg.github.comへの認証を設定します。上の確認とpackを通してから発行し、パッケージのVisibilityがPrivateであること、採用者のRead権限を確認します。新規パッケージは既定でPrivateですが、既存の可視性も確認し、Publicへの変更はしません。発行済みの同じ版を上書きせず、内容変更時はpatch版を上げます。

固定コミットは由来の記録です。distを含まないGit依存は、ignore-scriptsでの取得経路の代わりにはしません。`npm run smoke` は相対vendor依存のlockfileを別ディレクトリへコピーし、空キャッシュのci（include=dev・ignore-scripts）から公開入口・型・ビルド・CLIを検証します。

### 承認済みアーカイブをそのまま発行する

1.1.1を移す場合はチェックアウトから再packせず、承認済み `ymasaki-ignite-1.1.1.tgz` のSHA256をadopting.mdと照合します。人が認証設定後、そのファイルを指定して実行します。

```sh
npm publish ./ymasaki-ignite-1.1.1.tgz --ignore-scripts --registry=https://npm.pkg.github.com
```

この場合はビルド・検証済みのtgzをそのまま発行するためスクリプトを無効にします。発行後は別フォルダ・空キャッシュから `npm pack @ymasaki/ignite@1.1.1 --ignore-scripts --registry=https://npm.pkg.github.com --cache ./empty-cache` で取得し、SHA256の一致を確認します。既存1.1.1が異なる内容なら切替を止め、上書きしません。今回の文書変更を含めて配布する場合はpatch版を上げ、新版のアーカイブ・ハッシュ・変更履歴を更新として確認します。
