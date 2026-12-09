#!/usr/bin/env bash
# Run the live suite (tests/live, a test-only add-on) against the built plugin in a
# headless Zotero with a fresh, throwaway profile and data directory. It never
# touches the user's profile, library, installed plugins or running Zotero.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TEST_ROOT="${ZOTERO_VIM_TEST_ROOT:-$HOME/.local/share/zotero-vim-test}"
PROFILE="$TEST_ROOT/profile"
DATA="$TEST_ROOT/data"
REPORT="$TEST_ROOT/report.json"
LOG="$TEST_ROOT/zotero.log"
ID=$(jq -r .applications.zotero.id "$ROOT/manifest.json")
TEST_ID=$(jq -r .applications.zotero.id "$ROOT/tests/live/manifest.json")
TIMEOUT=240

rm -rf "$TEST_ROOT"
mkdir -p "$PROFILE/extensions" "$DATA"

cat >"$PROFILE/user.js" <<EOF
user_pref("extensions.autoDisableScopes", 0);
user_pref("extensions.startupScanScopes", 15);
user_pref("extensions.zotero.dataDir", "$DATA");
user_pref("extensions.zotero.useDataDir", true);
user_pref("extensions.zotero.automaticScraperUpdates", false);
user_pref("extensions.update.enabled", false);
user_pref("extensions.zoteroOpenOfficeIntegration.skipInstallation", true);
user_pref("extensions.zotero-vim@zotero-vim.reader.jumplist", true);
EOF
# skipInstallation: a fresh profile otherwise runs unopkg, which reinstalls Zotero's
# add-in into the user's real LibreOffice profile (jaehho/zotero#21).

make -C "$ROOT" xpi >/dev/null
cp "$(ls -t "$ROOT"/build/zotero-vim-*.xpi | head -1)" "$PROFILE/extensions/$ID.xpi"
(cd "$ROOT/tests/live" && zip -qrX "$PROFILE/extensions/$TEST_ID.xpi" .)

# The suite reads this, deletes it, and writes $REPORT. searchWord occurs only on
# searchPage of the fixture.
jq -n --arg fixture "$ROOT/tests/fixtures/wonderland_short.pdf" --arg report "$REPORT" \
  '{fixture: $fixture, report: $report, searchWord: "saucepans", searchPage: 15}' \
  >"$DATA/zotero-vim-livetest.json"

ZPID=""
cleanup() {
  if [[ -n "$ZPID" ]] && kill -0 "$ZPID" 2>/dev/null; then
    kill "$ZPID"
    for _ in $(seq 1 50); do kill -0 "$ZPID" 2>/dev/null || break; sleep 0.2; done
    if kill -0 "$ZPID" 2>/dev/null; then kill -9 "$ZPID"; fi
  fi
}
trap cleanup EXIT

# /usr/bin/zotero is a wrapper script that runs zotero-bin as a child; stop the child by its PID.
zotero -headless -profile "$PROFILE" -datadir "$DATA" -no-remote -purgecaches -ZoteroDebugText >"$LOG" 2>&1 &
WRAPPER=$!
for _ in $(seq 1 50); do
  ZPID=$(pgrep -P "$WRAPPER" -x zotero-bin || true)
  [[ -n "$ZPID" ]] && break
  sleep 0.1
done
echo "headless test Zotero (pid ${ZPID:-?}) in $TEST_ROOT"

for _ in $(seq 1 "$TIMEOUT"); do
  [[ -f "$REPORT" ]] && break
  if ! kill -0 "$WRAPPER" 2>/dev/null; then
    echo "Zotero exited before writing the report; last lines of $LOG:"
    tail -40 "$LOG"
    exit 1
  fi
  sleep 1
done
if [[ ! -f "$REPORT" ]]; then
  echo "no report after ${TIMEOUT}s, in: $(grep -a '\[livetest\] start' "$LOG" | tail -1 | sed 's/.*\[livetest\] start //')"
  echo "ZoteroVim lines in $LOG:"
  grep -a "ZoteroVim" "$LOG" | tail -20 || true
  exit 1
fi

jq -r '"\(.passed) passed, \(.failed | length) failed",
  (.checks[] | "  \(if .pass then "ok  " else "FAIL" end) \(.name)\(if .detail != "" then "  (\(.detail))" else "" end)")' "$REPORT"
jq -e '.failed | length == 0' "$REPORT" >/dev/null
