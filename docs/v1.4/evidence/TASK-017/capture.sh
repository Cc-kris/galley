#!/usr/bin/env bash
# TASK-017 — regenerate every evidence artefact for the card.
#
#   schema.txt     验收 #1  迁移 045 应用到临时库后的表结构（7 列）
#   p2p-test.log   验收 #2/#3/#4/#5/#6/#8  core/tests/p2p_test.rs 全部用例
#   loopback.log   验收 #7  两个真实进程（host / guest）回环互联
#   cargo-test.log 验收 #9  cargo test 全量，退出码写在末尾
#
# 用法：bash docs/v1.4/evidence/TASK-017/capture.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
CORE="$REPO/core"
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
cd "$CORE" || exit 1

echo "== #1 migration 045 schema =="
DB="$(mktemp -t p2p_schema)"
rm -f "$DB"; DB="$DB.db"
sqlite3 "$DB" < migrations/045_p2p_peers.sql
{
  echo "# 验收 #1 — migration 045 applied to a scratch SQLite database"
  echo "#   source : core/migrations/045_p2p_peers.sql"
  echo "#   sqlite3: $(sqlite3 --version)"
  echo
  echo "## .schema p2p_peers"
  sqlite3 "$DB" ".schema p2p_peers"
  echo
  echo "## PRAGMA table_info(p2p_peers)"
  sqlite3 -header -column "$DB" "PRAGMA table_info(p2p_peers);"
  echo
  echo "## column count (expect 7)"
  sqlite3 "$DB" "SELECT COUNT(*) FROM pragma_table_info('p2p_peers');"
} > "$HERE/schema.txt" 2>&1
rm -f "$DB"

echo "== #2..#6,#8 core p2p unit tests =="
cargo test --test p2p_test -- --nocapture > "$HERE/p2p-test.log" 2>&1
P2P_RC=$?
echo "p2p_test exit=$P2P_RC" >> "$HERE/p2p-test.log"

echo "== #7 two-process loopback =="
BIN="$(find target/debug/deps -maxdepth 1 -type f -name 'p2p_test-*' -perm -111 | head -1)"
PORTFILE="$(mktemp -t p2p_port)"
rm -f "$PORTFILE"
HOSTLOG="$(mktemp -t p2p_host)"
GUESTLOG="$(mktemp -t p2p_guest)"

P2P_ROLE=host P2P_PORT_FILE="$PORTFILE" "$BIN" loopback_two_processes --exact --ignored --nocapture > "$HOSTLOG" 2>&1 &
HOSTPID=$!
sleep 2
P2P_ROLE=guest P2P_PORT_FILE="$PORTFILE" "$BIN" loopback_two_processes --exact --ignored --nocapture > "$GUESTLOG" 2>&1
GUEST_RC=$?
wait $HOSTPID
HOST_RC=$?

{
  echo "# 验收 #7 — two OS processes, WS + pairing code GALLEYAB + AES-GCM frames"
  echo "#   binary : $BIN"
  echo "#   host   : pid $HOSTPID, exit $HOST_RC"
  echo "#   guest  : exit $GUEST_RC"
  echo
  echo "## host process"
  cat "$HOSTLOG"
  echo
  echo "## guest process"
  cat "$GUESTLOG"
  echo
  if [ "$HOST_RC" -eq 0 ] && [ "$GUEST_RC" -eq 0 ]; then
    echo "RESULT: PASS — both processes saw the other as online"
  else
    echo "RESULT: FAIL — host=$HOST_RC guest=$GUEST_RC"
  fi
} > "$HERE/loopback.log" 2>&1
rm -f "$PORTFILE" "$HOSTLOG" "$GUESTLOG"

echo "== #9 full cargo test =="
cargo test > "$HERE/cargo-test.log" 2>&1
FULL_RC=$?
{
  echo
  echo "## exit code: $FULL_RC"
  grep -E "^test result:" "$HERE/cargo-test.log" | tail -20
} >> "$HERE/cargo-test.log"

echo "DONE p2p_test=$P2P_RC full=$FULL_RC"
