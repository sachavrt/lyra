#!/bin/bash
# Lance l'app construite sur un dossier de données jetable et vérifie qu'elle démarre :
# l'interface signale « prête », l'espace est créé au format 2.
set -euo pipefail
cd "$(dirname "$0")/.."
bash outils/construire-coque.sh >/dev/null
DOSSIER=$(mktemp -d)
LYRA_HOME="$DOSSIER" LYRA_ESSAI=1 coque/.build/Lyra.app/Contents/MacOS/Lyra >/dev/null 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true; rm -rf "$DOSSIER"' EXIT
for i in $(seq 1 75); do
  grep -q "pret 2.0.0" "$DOSSIER/journal.log" 2>/dev/null && break
  kill -0 $PID 2>/dev/null || { echo "ÉCHEC : l'app s'est arrêtée"; cat "$DOSSIER/journal.log" 2>/dev/null; exit 1; }
  sleep 0.2
done
grep -q "pret 2.0.0" "$DOSSIER/journal.log" || { echo "ÉCHEC : pas de signal « prête » en 15 s"; cat "$DOSSIER/journal.log" 2>/dev/null; exit 1; }
for i in $(seq 1 25); do [ -s "$DOSSIER/espace.json" ] && break; sleep 0.2; done
node -e 'const e=JSON.parse(require("fs").readFileSync(process.argv[1]+"/espace.json","utf8")); if(e.version!==2||!Array.isArray(e.notes)||!Array.isArray(e.projects)) process.exit(1)' "$DOSSIER" || { echo "ÉCHEC : espace.json n'est pas un espace version 2"; exit 1; }
[ "$(cat "$DOSSIER/interface/actuelle.json")" != "" ] || { echo "ÉCHEC : interface non installée"; exit 1; }
echo "OK pret 2.0.0"
