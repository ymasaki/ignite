#!/usr/bin/env bash
# 取り込み前の確認。実行基盤の検査 → 文書の検査 → 型 → 単体テスト → ビルド → ソースの検査 → カタログの監査 → 配布から更新までの通し確認
set -euo pipefail
cd "$(dirname "$0")/.."

# pre-commitは軽い型・空白検査。全件成功票は発行せず、取り込みは従来どおり全件を確認する。
if [[ "$#" -eq 1 && "$1" == '--commit' ]]; then
  exec node scripts/pre-commit.mjs
fi
if [[ "$#" -ne 0 ]]; then
  echo '使い方: bash scripts/test.sh [--commit]' >&2
  exit 2
fi

# 全件を毎回実行する。時間は整数秒で記録し、失敗した工程の終了値をそのまま返す。
# 進み具合の行の頭は IGNITE_PROGRESS_PREFIX で替えられる（呼び出し元の書式に合わせる）。
# この Mac 専用の工程（共通 Git フック・/tmp ロック・公開処理を検証する harness、ローカル dist を使う build/check、
# 軽量の docs、ローカルフォールバック用の browser）はこの Mac で実行する。
LOCAL_ONLY_STAGES=(harness docs build check browser)
progress="${IGNITE_PROGRESS_PREFIX:-progress:}"
stage=0

can_use_farm() {
  [[ "${DEVBOARD_FARM_CHECKS:-}" == '1' && -n "${DEVBOARD_RESOURCE_FARM:-}" && "${DEVBOARD_FARM_JOB:-}" != '1' ]] \
    && command -v devboard-farm >/dev/null 2>&1
}

run() {
  local name="$1" title="$2" started=$SECONDS rc
  shift 2
  stage=$((stage + 1))
  printf '%s %s/9 %s\n' "$progress" "$stage" "$title"
  if "$@"; then rc=0; else rc=$?; fi
  printf 'harness-metric: stage=%s seconds=%s status=%s\n' "$name" "$((SECONDS - started))" "$rc"
  return "$rc"
}

run_farm() {
  local name="$1" title="$2" step="$3" started=$SECONDS rc
  shift 3
  stage=$((stage + 1))
  printf '%s %s/9 %s\n' "$progress" "$stage" "$title"
  if can_use_farm; then
    if devboard-farm run "$step"; then
      rc=0
    else
      rc=$?
      # 終了コード 64 は古いプロトコル・基準ブランチに工程がまだない段階のため、この Mac で実行する。
      if [[ "$rc" -eq 64 ]]; then
        if "$@"; then rc=0; else rc=$?; fi
      fi
    fi
  else
    if "$@"; then rc=0; else rc=$?; fi
  fi
  printf 'harness-metric: stage=%s seconds=%s status=%s\n' "$name" "$((SECONDS - started))" "$rc"
  return "$rc"
}

run harness '実行基盤の検査' node --test --test-concurrency=2 scripts/hooks.test.mjs scripts/test-entry.test.mjs scripts/health.test.mjs scripts/audit-cache.test.mjs scripts/audit-runner.test.mjs scripts/serve-catalog.test.mjs scripts/release.test.mjs scripts/third-party-notices.test.mjs scripts/docs.test.mjs
run docs '文書の検査' node scripts/docs.mjs
run_farm types '型の検査' typecheck node node_modules/typescript-native/bin/tsc --noEmit
run_farm unit '単体テスト' unit-test node node_modules/vitest/vitest.mjs run --dir tests --maxWorkers=2
run build '配布物のビルド' node scripts/build.mjs
run check 'ソースの検査' node dist/cli.js check
run browser '監査ブラウザの準備' npx playwright install chromium
run_farm catalog 'カタログの全件監査' catalog-test npm run audit:design
run_farm smoke '配布から更新までの通し確認' smoke-test node scripts/smoke.mjs
