#!/bin/bash
# Essai de la boîte de dépôt dans la vraie app, sur un dossier de données jetable (aucune fenêtre à l'écran) :
# deux fichiers attendent dans depot/ au lancement, l'un valide, l'autre illisible. On vérifie que la note
# arrive dans l'espace IA, que le projet est créé, et que les fichiers sont rangés dans traite/ et refuse/.
set -euo pipefail
cd "$(dirname "$0")/.."
bash outils/construire-coque.sh >/dev/null
DOSSIER=$(mktemp -d)
mkdir -p "$DOSSIER/depot"
cat > "$DOSSIER/depot/essai.md" <<'DEPOT'
---
id: essai-depot-1
projet: Projet essai
type: compte-rendu            # note | compte-rendu | projet
titre: Compte-rendu du banc
date: 2026-12-13
etiquettes: [essai, depot]
---
## Ce qui a été fait

- Un **dépôt** lu par la vraie app.
DEPOT
printf 'Un fichier sans en-tête.\n' > "$DOSSIER/depot/illisible.md"

LYRA_HOME="$DOSSIER" LYRA_ESSAI=1 coque/.build/Lyra.app/Contents/MacOS/Lyra >/dev/null 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true; rm -rf "$DOSSIER"' EXIT
for i in $(seq 1 100); do
  grep -q "depot-traite" "$DOSSIER/journal.log" 2>/dev/null && grep -q "depot-refuse" "$DOSSIER/journal.log" 2>/dev/null && break
  kill -0 $PID 2>/dev/null || { echo "ÉCHEC : l'app s'est arrêtée"; cat "$DOSSIER/journal.log" 2>/dev/null; exit 1; }
  sleep 0.2
done
grep -q "depot-traite" "$DOSSIER/journal.log" || { echo "ÉCHEC : dépôt non traité en 20 s"; cat "$DOSSIER/journal.log" 2>/dev/null; exit 1; }
grep -q "depot-refuse" "$DOSSIER/journal.log" || { echo "ÉCHEC : dépôt illisible non refusé"; cat "$DOSSIER/journal.log"; exit 1; }

node -e '
const fs = require("fs"), d = process.argv[1]
const echec = (m) => { console.error("ÉCHEC : " + m); process.exit(1) }
const e = JSON.parse(fs.readFileSync(d + "/espace.json", "utf8"))
const projet = e.projects.find((p) => p.name === "Projet essai")
if (!projet || !/^[a-f0-9]{24}$/.test(projet.id)) echec("projet non créé")
const note = e.notes.find((n) => n.source && n.source.id === "essai-depot-1")
if (!note) echec("note absente de espace.json")
for (const [champ, attendu] of Object.entries({ title: "Compte-rendu du banc", space: "ia", project: projet.id, author: "claude", kind: "compte-rendu", seen: false }))
  if (note[champ] !== attendu) echec("champ " + champ + " = " + JSON.stringify(note[champ]))
if (!note.body.includes("<h2>Ce qui a été fait</h2>") || !note.body.includes("<strong>dépôt</strong>")) echec("Markdown non converti : " + note.body)
if (note.tags.join() !== "essai,depot") echec("étiquettes : " + note.tags)
if (!/^[a-f0-9]{64}$/.test(note.source.empreinte)) echec("empreinte absente")
if (e.notes.length !== 36) echec("nombre de notes inattendu : " + e.notes.length)
if (!fs.existsSync(d + "/depot/traite/essai.md")) echec("essai.md non rangé dans traite/")
if (!fs.existsSync(d + "/depot/refuse/illisible.md")) echec("illisible.md non rangé dans refuse/")
const raison = fs.readFileSync(d + "/depot/refuse/illisible.md.raison.txt", "utf8")
// La raison suit la langue des notes ; un espace neuf, comme celui de cet essai, est en anglais.
if (!(e.prefs.lang === "fr" ? /en-tête/ : /header/).test(raison)) echec("raison du refus : " + raison)
if (fs.readdirSync(d + "/depot").some((f) => f.endsWith(".md"))) echec("il reste des fichiers dans depot/")
' "$DOSSIER"
echo "OK dépôt traité, dépôt illisible refusé avec sa raison"
