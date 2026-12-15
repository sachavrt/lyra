#!/bin/bash
# Essai de bout en bout de l'import Notion dans l'app construite, sur un dossier de données jetable :
# l'interface réelle demande l'export à la coque (dossier, puis archive ZIP), affiche l'aperçu et importe.
# On vérifie la sauvegarde « avant-import », les notes écrites, et qu'un second import ne crée rien.
set -euo pipefail
cd "$(dirname "$0")/.."
bash outils/construire-coque.sh >/dev/null
APP=coque/.build/Lyra.app/Contents/MacOS/Lyra
EXPORT="$PWD/tests/jeux/notion"
TRAVAIL=$(mktemp -d)
PID=""
trap '[ -n "$PID" ] && kill $PID 2>/dev/null || true; rm -rf "$TRAVAIL"' EXIT

# Nombre de lignes du journal de $2 qui contiennent $1.
lignes() { local n; n=$(grep -c "$1" "$2/journal.log" 2>/dev/null || true); echo "${n:-0}"; }

# Lance l'app sur le dossier de données $1 avec l'export $2, et attend que le journal contienne $4 lignes « $3 ».
lancer() {
  LYRA_HOME="$1" LYRA_ESSAI=1 LYRA_ESSAI_ACTION=importNotion LYRA_ESSAI_IMPORT="$2" "$APP" >/dev/null 2>&1 &
  PID=$!
  for i in $(seq 1 150); do
    [ "$(lignes "$3" "$1")" -ge "$4" ] && break
    kill -0 $PID 2>/dev/null || { echo "ÉCHEC : l'app s'est arrêtée"; cat "$1/journal.log" 2>/dev/null; exit 1; }
    sleep 0.2
  done
  sleep 1
  kill $PID 2>/dev/null || true
  wait $PID 2>/dev/null || true
  PID=""
  [ "$(lignes "$3" "$1")" -ge "$4" ] || { echo "ÉCHEC : « $3 » absent du journal"; cat "$1/journal.log"; exit 1; }
}

# Notes venues de Notion, notes avec une mère, notes avec des propriétés.
compter() {
  node -e 'const e=JSON.parse(require("fs").readFileSync(process.argv[1]+"/espace.json","utf8")); console.log([e.notes.filter(n=>n.source&&n.source.type==="notion").length, e.notes.filter(n=>n.parent).length, e.notes.filter(n=>n.props).length].join(" "))' "$1"
}

# 1. Depuis le dossier décompressé.
A="$TRAVAIL/dossier"
mkdir -p "$A"
lancer "$A" "$EXPORT" "import-essai" 1
grep "import-essai" "$A/journal.log" | grep -q erreur && { echo "ÉCHEC : l'import a échoué"; cat "$A/journal.log"; exit 1; }
[ "$(compter "$A")" = "20 8 5" ] || { echo "ÉCHEC : attendu 20 notes Notion, 8 avec mère, 5 avec propriétés ; obtenu $(compter "$A")"; exit 1; }
ls "$A/sauvegardes" | grep -q "avant-import" || { echo "ÉCHEC : pas de sauvegarde avant-import"; exit 1; }
grep -q "import-lu 23 fichiers" "$A/journal.log" || { echo "ÉCHEC : la coque n'a pas lu 23 fichiers"; exit 1; }

# 2. Second import du même export dans le même espace : la coque relit l'export, rien n'est créé.
lancer "$A" "$EXPORT" "import-lu" 2
[ "$(compter "$A")" = "20 8 5" ] || { echo "ÉCHEC : le second import a créé des notes ($(compter "$A"))"; exit 1; }

# 3. Depuis l'archive ZIP du même export.
B="$TRAVAIL/zip"
mkdir -p "$B"
/usr/bin/ditto -c -k "$EXPORT" "$TRAVAIL/export.zip"
lancer "$B" "$TRAVAIL/export.zip" "import-essai" 1
[ "$(compter "$B")" = "20 8 5" ] || { echo "ÉCHEC (ZIP) : obtenu $(compter "$B")"; exit 1; }

echo "OK import 20 notes (dossier et ZIP), sauvegarde avant-import, second import sans doublon"
