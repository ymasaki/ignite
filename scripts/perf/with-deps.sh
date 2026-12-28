#!/usr/bin/env bash
# 依存のない新しい作業場所で、通信せずに性能の計測・確認を動かす。使い方: bash scripts/perf/with-deps.sh <コマンド...>
# IGNITE_ORIGIN に依存を入れ終えた作業ツリーを渡すと、package-lock.json が同じときだけ、その依存を使う。
# node_modules は実際のフォルダーにして、中のパッケージだけをリンクする。ビルドとテストが node_modules の直下へ書く一時ファイルは
# この作業場所に残り、元の依存は変わらない。写すと、別のボリュームからでは 1 分近くかかる。
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ ! -e node_modules/.package-lock.json ]]; then
  origin="${IGNITE_ORIGIN:-}"
  if [[ -z "$origin" || ! -e "$origin/node_modules/.package-lock.json" ]]; then
    echo '依存がありません。npm ci を行うか、依存を入れた作業ツリーを IGNITE_ORIGIN で渡してください' >&2
    exit 1
  fi
  if ! cmp -s package-lock.json "$origin/package-lock.json"; then
    echo "package-lock.json が違うため、依存を使えません: $origin" >&2
    exit 1
  fi
  if [[ -L node_modules ]]; then rm node_modules; fi
  mkdir -p node_modules
  shopt -s dotglob nullglob
  for entry in "$origin"/node_modules/*; do
    name="${entry##*/}"
    case "$name" in .vite | .vite-temp | .vitest-cache | .package-lock.json) continue ;; esac
    ln -sfn "$entry" "node_modules/$name"
  done
  # 途中で止まったものを使わないよう、そろったことの印は最後に置く
  ln -sfn "$origin/node_modules/.package-lock.json" node_modules/.package-lock.json
fi
exec "$@"
