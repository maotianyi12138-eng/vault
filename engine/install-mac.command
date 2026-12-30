#!/bin/bash
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
HOME_DIR="$HOME/VAULT-engine"
mkdir -p "$HOME_DIR" "$HOME/Library/LaunchAgents"
chmod 700 "$HOME_DIR"
cp "$HERE/engine.py" "$HERE/config.example.json" "$HOME_DIR/"
PYTHON="$(command -v python3)"
"$PYTHON" "$HOME_DIR/engine.py" init
"$PYTHON" - "$HOME_DIR" "$PYTHON" <<'PY'
import plistlib,sys,pathlib
root,p=sys.argv[1:]; target=pathlib.Path.home()/'Library/LaunchAgents/com.vault.media-engine.plist'
with target.open('wb') as f: plistlib.dump({'Label':'com.vault.media-engine','ProgramArguments':[p,root+'/engine.py','serve'],'RunAtLoad':True,'KeepAlive':True,'StandardOutPath':root+'/engine.log','StandardErrorPath':root+'/engine.log'},f)
PY
launchctl bootout "gui/$(id -u)/com.vault.media-engine" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.vault.media-engine.plist"
echo "VAULT 后台已启动。请在 config.json 中配置已授权来源。"
