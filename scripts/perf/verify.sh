#!/usr/bin/env bash
# 性能の変更で機能・型・見た目・読み上げ・操作が変わっていないかを、通信なしでまとめて確かめる（スウォームの失格の判定にも使う）。
# 取り込み前の全件確認は scripts/test.sh。引数は guard.mjs にそのまま渡す。
set -uo pipefail
cd "$(dirname "$0")/../.."
logs="$(mktemp -d "${TMPDIR:-/tmp}/ignite-verify.XXXXXX")"
trap 'rm -rf "$logs"' EXIT
pids=() names=()
start() {
  local name="$1"
  shift
  "$@" >"$logs/$name" 2>&1 &
  pids+=("$!") names+=("$name")
}
start types node node_modules/typescript-native/bin/tsc --noEmit
start unit node node_modules/vitest/vitest.mjs run --dir tests --maxWorkers=2
start docs node scripts/docs.mjs
start design bash -c 'node scripts/build.mjs && node dist/cli.js check'
start guard node scripts/perf/guard.mjs "$@"
status=0
for i in "${!pids[@]}"; do
  if wait "${pids[$i]}"; then
    echo "ok: ${names[$i]}"
  else
    status=1
    echo "NG: ${names[$i]}"
    tail -n 60 "$logs/${names[$i]}"
  fi
done
exit "$status"
