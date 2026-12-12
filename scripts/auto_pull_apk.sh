#!/bin/bash
# Auto-pull APK dari GitHub Actions -> /storage/emulated/0/Termux/CosmicAi
# Aman untuk dijalankan berulang (hanya download jika ada run baru).
# Token disimpan di scripts/.gh_token (tidak di-commit).

REPO="AndikaDwiPradita/CosmicAi"
DEST="/storage/emulated/0/Termux/CosmicAi"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
STATE_FILE="$SCRIPT_DIR/.last_pull_run"
TOKEN_FILE="$SCRIPT_DIR/.gh_token"

if [ -f "$TOKEN_FILE" ]; then
  TOKEN=$(head -n1 "$TOKEN_FILE")
else
  echo "TOKEN MISSING: put your GitHub token in $TOKEN_FILE"
  exit 1
fi

# 1. Ambil run android.yml terbaru yang SUCCEED
INFO=$(curl -s -H "Authorization: token $TOKEN" \
  "https://api.github.com/repos/$REPO/actions/workflows/android.yml/runs?per_page=1")
RUN_ID=$(echo "$INFO" | python3 -c "
import sys, json
d = json.load(sys.stdin)
runs = [r for r in d.get('workflow_runs', []) if r['status']=='completed' and r.get('conclusion')=='success']
print(runs[0]['id'] if runs else '0')
" 2>/dev/null)

if [ -z "$RUN_ID" ] || [ "$RUN_ID" = "0" ]; then
  echo "no successful run found"; exit 0
fi

LAST=$(cat "$STATE_FILE" 2>/dev/null || echo 0)
if [ "$LAST" = "$RUN_ID" ]; then
  echo "up-to-date (already pulled run $RUN_ID)"; exit 0
fi

echo "new successful run: $RUN_ID (last pulled: $LAST)"

# 2. Download artifact
ARTIFACT=$(curl -s -H "Authorization: token $TOKEN" \
  "https://api.github.com/repos/$REPO/actions/runs/$RUN_ID/artifacts" \
  | python3 -c "
import sys, json
d = json.load(sys.stdin)
arts = [a for a in d.get('artifacts', []) if a['name'] == 'cosmic-ai-debug-apk']
print(arts[0]['id'] if arts else '0')
" 2>/dev/null)

if [ -z "$ARTIFACT" ] || [ "$ARTIFACT" = "0" ]; then
  echo "artifact not found for run $RUN_ID"; exit 1
fi

mkdir -p "$DEST"
ZIP="/tmp/cosmic-apk-$RUN_ID.zip"

# 3. Download dulu, baru extract
if curl -sL -H "Authorization: token $TOKEN" -o "$ZIP" \
  "https://api.github.com/repos/$REPO/actions/artifacts/$ARTIFACT/zip"; then
  UNZIP_DIR="/tmp/cosmic-unzip-$RUN_ID"
  rm -rf "$UNZIP_DIR"; mkdir -p "$UNZIP_DIR"
  unzip -o "$ZIP" -d "$UNZIP_DIR" > /dev/null
  APK=$(find "$UNZIP_DIR" -name "*.apk" -type f | head -1)
  if [ -n "$APK" ] && [ -f "$APK" ]; then
    cp "$APK" "$DEST/CosmicAI-debug.apk"
    echo "$RUN_ID" > "$STATE_FILE"
    rm -f "$ZIP"; rm -rf "$UNZIP_DIR"
    echo "PULLED: $DEST/CosmicAI-debug.apk (run $RUN_ID)"
  else
    echo "APK not found inside artifact"; exit 1
  fi
else
  echo "download failed"; exit 1
fi