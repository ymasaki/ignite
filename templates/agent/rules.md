## Ignite（デザインシステム）

このアプリの画面は Ignite（`@ymasaki/ignite`）で作る。見た目と操作を Ignite を使うほかのアプリとそろえるため、次を守る。

- 決まりの正本は `node_modules/@ymasaki/ignite/DESIGN.md`。UI を足す・直す前に読む（0 章の手順: 画面の型 → 部品 → 文言）。DESIGN.md は入口で、色・余白・部品・画面の型などの章の本文は同じ場所の `docs/design/` にある。作業する章の文書を DESIGN.md のリンクから読む。この版の決まりに従う。
- 部品は `@ymasaki/ignite` から使う。ほかの UI ライブラリ・CSS フレームワークを入れない。画面に `<button>`・`<input>`・`<p>` などを直接書かない。
- 色・文字の大きさ・余白・角丸はトークン（`var(--…)`）だけを使う。Ignite の部品の見た目をアプリの CSS で上書きしない。足りなければアプリの部品を作るか、Ignite に修飾を足す。
- 書体はトークンで選ぶ。金額・KPI などの数字は `.num`、コードは `Code`・`CodeBlock` を使い、`font-family` を直接書かない。
- 操作は対象のそばに置く。追加・作成・保存の主ボタンを画面の右上（`AppShell` の `actions`・`tools`）に置かず、`Section` の `action`（枠線の通常の `Button`）か一覧の帯の先頭に置く（`docs/design/screens.md`「操作の置き場所」）。
- ボタンは、押すと決まる操作（保存・送信・窓の中の確定）だけを `variant="primary"`（主要色で塗る）にし、1 つの画面・窓に 1 つまで。押すと始まる・開く操作（「＋ 人を追加」・編集）は枠線の通常の `Button` にする（同「塗ったボタンと枠線のボタン」）。
- 枠は `AppShell` に任せ、窓の幅を `matchMedia` で見ない。左メニュー（`side`）か上部のグローバルヘッダー（`header`）かは、アプリごとに 1 つ選ぶ（`docs/design/screens.md`「枠の選び方」）。
- コミットの前に `npx ignite check`、大きな UI の変更のあとに `npm run ignite:audit` を実行する。監査は `ignite-audit` スキルで行える。
- Ignite の更新は、取得した次の版のアーカイブを渡して `npx ignite upgrade ./vendor/次の版.tgz` で取り込む（引数なしはレジストリ配布のときだけ）。この節と `ignite-audit` スキルは Ignite が管理するので、手で直さない（アプリ固有の決まりはこの節の外に書く）。
