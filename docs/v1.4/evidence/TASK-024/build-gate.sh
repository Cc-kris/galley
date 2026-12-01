#!/bin/bash
# TASK-024 build regression: one command, five checks, exit 0 only when all pass.
# Two commands in the card need an explicit target in this repo layout:
#   pnpm test  -> root package.json has no "test" script (gui does)
#   cargo test -> there is no root Cargo.toml (core/Cargo.toml is the workspace)
set -u
cd "$(cd "$(dirname "$0")" && git rev-parse --show-toplevel)" || exit 1
export PATH="/opt/homebrew/bin:$PATH"
declare -a NAMES=() CODES=()
run() {
  local name="$1"; shift
  echo "=== $name: $*"
  "$@" >/tmp/gate-"$name".log 2>&1
  local rc=$?
  NAMES+=("$name"); CODES+=("$rc")
  echo " --- exit $rc"
  return 0
}
run typecheck pnpm typecheck
run lint      pnpm lint
run test      pnpm --dir gui test
run cargo     cargo test --manifest-path core/Cargo.toml
run payload   node scripts/check-managed-ga-payload.mjs
echo
echo "===== SUMMARY ====="
fail=0
for i in "${!NAMES[@]}"; do
  printf '%-10s exit=%s\n' "${NAMES[$i]}" "${CODES[$i]}"
  [ "${CODES[$i]}" -ne 0 ] && fail=1
done
echo "RESULT: $([ $fail -eq 0 ] && echo PASS || echo FAIL)"
exit $fail
