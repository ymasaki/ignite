#!/usr/bin/env bash
# 依存のない新しい作業場所で、通信せずに性能の計測・確認を動かす。使い方: bash scripts/perf/with-deps.sh <コマンド...>
# IGNITE_ORIGIN に依存を入れ終えた作業ツリーを渡すと、package-lock.json が同じときだけ node_modules を写して使う。
# リンクにしないのは、ビルドとテストが node_modules の中へ一時ファイルを書くため（写しは APFS の複製なので場所をほとんど取らない）。
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ ! -e node_modules/.package-lock.json ]]; then
  origin="${IGNITE_ORIGIN:-}"
  if [[ -z "$origin" || ! -e "$origin/node_modules/.package-lock.json" ]]; then
    echo '依存がありません。npm ci を行うか、依存を入れた作業ツリーを IGNITE_ORIGIN で渡してください' >&2
    exit 1
  fi
  if ! cmp -s package-lock.json "$origin/package-lock.json"; then
    echo "package-lock.json が違うため、依存を写せません: $origin" >&2
    exit 1
  fi
  # 途中で止まった写しを使わないよう、写し終えてから名前を付ける。先に同じ写しができていればそれを使う
  if [[ -L node_modules ]]; then rm node_modules; fi
  copy="$(mktemp -d "$PWD/.node_modules.XXXXXX")"
  trap 'rm -rf "$copy"' EXIT
  cp -cR "$origin/node_modules/." "$copy/"
  rm -rf "$copy/.vite" "$copy/.vite-temp" "$copy/.vitest-cache"
  if [[ ! -e node_modules/.package-lock.json ]]; then
    rm -rf node_modules
    mv "$copy" node_modules
  fi
  rm -rf "$copy"
  trap - EXIT
fi
"$@"
