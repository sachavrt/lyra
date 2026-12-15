#!/bin/bash
# Essai de la récupération dans la vraie app, sur des dossiers de données jetables (aucune fenêtre à l'écran).
# Trois lancements :
#   1. fichier de notes tronqué + une sauvegarde : l'app doit se dire prête en moins de 8 s (plus de repli sur
#      l'interface d'usine, plus d'alerte), sans toucher ni au fichier ni aux sauvegardes ;
#   2. fichier absent + une sauvegarde : prête, et aucun espace d'exemples créé en silence ;
#   3. une note abîmée dans un fichier par ailleurs sain : l'espace s'ouvre, l'original est copié dans
#      sauvegardes/ (« avant-reparation ») avant l'écriture, et la note fautive est gardée dans `aRevoir`.
# L'app essayée : coque/.build/Lyra.app par défaut, ou celle donnée en premier argument.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ $# -ge 1 ]; then APP="$1"; else bash outils/construire-coque.sh >/dev/null; APP=coque/.build/Lyra.app; fi
BIN="$APP/Contents/MacOS/Lyra"
[ -x "$BIN" ] || { echo "ÉCHEC : app introuvable ($APP)"; exit 1; }
EXEMPLES=tests/jeux/espace-exemples.json
PID=""
DOSSIERS=()
trap '[ -n "$PID" ] && kill $PID 2>/dev/null || true; for d in "${DOSSIERS[@]}"; do rm -rf "$d"; done' EXIT

# lancer <dossier> <motif attendu dans le journal> <secondes> : lance l'app et attend le motif.
lancer() {
  LYRA_HOME="$1" LYRA_ESSAI=1 "$BIN" >/dev/null 2>&1 &
  PID=$!
  local debut=$SECONDS
  while [ $((SECONDS - debut)) -lt "$3" ]; do
    grep -q "$2" "$1/journal.log" 2>/dev/null && return 0
    kill -0 $PID 2>/dev/null || { echo "ÉCHEC : l'app s'est arrêtée"; cat "$1/journal.log" 2>/dev/null; exit 1; }
    sleep 0.2
  done
  echo "ÉCHEC : « $2 » absent du journal après $3 s"; cut -f2 "$1/journal.log" 2>/dev/null; exit 1
}
arreter() { kill $PID 2>/dev/null || true; wait $PID 2>/dev/null || true; PID=""; }
empreinte() { shasum -a 256 "$1" | cut -d' ' -f1; }

# --- 1. Fichier tronqué + une sauvegarde ---
D1=$(mktemp -d); DOSSIERS+=("$D1")
mkdir -p "$D1/sauvegardes"
cp "$EXEMPLES" "$D1/sauvegardes/espace-2026-12-12-183000.json"
# Tronqué au caractère près : du texte valide, mais plus du JSON.
node -e 'const fs = require("fs"); const t = fs.readFileSync(process.argv[1], "utf8"); fs.writeFileSync(process.argv[2], t.slice(0, Math.floor(t.length * 0.6)))' "$EXEMPLES" "$D1/espace.json"
AVANT=$(empreinte "$D1/espace.json")
lancer "$D1" "pret " 8
sleep 1.5
arreter
[ "$(empreinte "$D1/espace.json")" = "$AVANT" ] || { echo "ÉCHEC : le fichier abîmé a été modifié"; exit 1; }
# Seule la coque y ajoute sa copie « avant-maj » en installant son interface d'origine ; l'interface, elle, n'écrit rien.
[ "$(ls "$D1/sauvegardes" | grep -v -- "-avant-maj-" | wc -l | tr -d ' ')" = "1" ] || { echo "ÉCHEC : le dossier des sauvegardes a changé"; ls "$D1/sauvegardes"; exit 1; }
if grep -q "usine-forcee\|alerte\|erreur" "$D1/journal.log"; then echo "ÉCHEC : repli ou erreur au journal"; cut -f2 "$D1/journal.log"; exit 1; fi

# --- 2. Fichier absent + une sauvegarde ---
D2=$(mktemp -d); DOSSIERS+=("$D2")
mkdir -p "$D2/sauvegardes"
cp "$EXEMPLES" "$D2/sauvegardes/espace-2026-12-12-183000.json"
lancer "$D2" "pret " 8
sleep 1.5
arreter
[ ! -e "$D2/espace.json" ] || { echo "ÉCHEC : un espace a été créé alors que des sauvegardes existent"; exit 1; }
if grep -q "usine-forcee\|alerte\|erreur" "$D2/journal.log"; then echo "ÉCHEC : repli ou erreur au journal"; cut -f2 "$D2/journal.log"; exit 1; fi

# --- 3. Une note abîmée dans un fichier sain ---
D3=$(mktemp -d); DOSSIERS+=("$D3")
node -e '
const fs = require("fs")
const e = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
e.notes[3].edited = null
e.notes.push({ title: "Sans identifiant", body: "<p>à ne pas perdre</p>", tags: [], edited: 5 })
fs.writeFileSync(process.argv[2] + "/espace.json", JSON.stringify(e))
' "$EXEMPLES" "$D3"
AVANT=$(empreinte "$D3/espace.json")
lancer "$D3" "pret " 8
for i in $(seq 1 40); do ls "$D3/sauvegardes" 2>/dev/null | grep -q "avant-reparation" && grep -q '"aRevoir"' "$D3/espace.json" && break; sleep 0.2; done
arreter
COPIE=$(ls "$D3/sauvegardes" 2>/dev/null | grep "avant-reparation" | head -1)
[ -n "$COPIE" ] || { echo "ÉCHEC : pas de copie « avant-reparation » de l'original"; ls "$D3/sauvegardes" 2>/dev/null; exit 1; }
[ "$(empreinte "$D3/sauvegardes/$COPIE")" = "$AVANT" ] || { echo "ÉCHEC : la copie n'est pas le fichier d'origine"; exit 1; }
node -e '
const e = JSON.parse(require("fs").readFileSync(process.argv[1] + "/espace.json", "utf8"))
const ecartees = (e.aRevoir || []).filter((r) => r.sorte === "ecartee")
if (e.notes.length !== 35 || ecartees.length !== 1 || ecartees[0].trouve.title !== "Sans identifiant" || !Number.isFinite(e.notes[3].edited)) process.exit(1)
' "$D3" || { echo "ÉCHEC : l'espace réparé n'est pas celui attendu"; exit 1; }

echo "OK récupération : fichier tronqué, fichier absent, note abîmée"
