#!/usr/bin/env bash
# ビルドファームの工程（devboard.json の farm.steps）を実行する入口。
# 受け手 Mac の新規チェックアウトでも自己完結するよう、必要な依存とブラウザを揃えてから対象工程を動かす。
set -euo pipefail
cd "$(dirname "$0")/.."

# 受け手 Mac では TMPDIR の上位にサンドボックス外のディレクトリがあるため、
# Node.js が親の package.json を探して境界を越えないよう空の package.json を置く。
if [[ "${DEVBOARD_FARM_JOB:-}" == '1' && -n "${TMPDIR:-}" && -d "${TMPDIR}" && ! -e "${TMPDIR}/package.json" ]]; then
  printf '{}\n' > "${TMPDIR}/package.json"
fi

ensure_node_modules() {
  if [[ -d node_modules/.bin && -f node_modules/typescript-native/bin/tsc && -f node_modules/vitest/vitest.mjs ]]; then
    return 0
  fi
  if ! npm ci --include=dev --no-audit --no-fund --prefer-offline; then
    npm ci --include=dev --no-audit --no-fund
  fi
}

ensure_chromium() {
  npx playwright install chromium
}

step="${1:-}"
if [[ -z "$step" ]]; then
  echo '使い方: bash scripts/farm-run.sh <typecheck|unit-test|build|catalog-test|smoke-test> [引数...]' >&2
  exit 2
fi
shift

ensure_node_modules

case "$step" in
  typecheck)
    exec node node_modules/typescript-native/bin/tsc --noEmit
    ;;
  unit-test)
    exec node node_modules/vitest/vitest.mjs run --dir tests --maxWorkers=2 "$@"
    ;;
  build)
    exec node scripts/build.mjs
    ;;
  catalog-test)
    ensure_chromium
    if [[ "$#" -gt 0 ]]; then
      exec npm run audit:design -- "$@"
    fi
    exec npm run audit:design
    ;;
  smoke-test)
    skip_audit=0
    for arg in "$@"; do
      if [[ "$arg" == '--skip-audit' ]]; then
        skip_audit=1
      fi
    done
    if [[ "$skip_audit" -eq 0 ]]; then
      ensure_chromium
    fi
    node scripts/build.mjs
    exec node scripts/smoke.mjs "$@"
    ;;
  *)
    echo "不明な工程です: $step" >&2
    exit 2
    ;;
esac
