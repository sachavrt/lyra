#!/bin/bash
# Essai, dans la vraie app, des actes de l'onglet Structure (lecture et écriture des vrais fichiers d'un projet).
# Une petite interface d'essai joue le scénario contre un faux projet ; on vérifie le disque et le journal.
set -euo pipefail
cd "$(dirname "$0")/.."
. outils/cle-essai.sh
bash outils/construire-coque.sh >/dev/null
HOMEL=$(mktemp -d)
PROJET="$PWD/coque/.build/essai-projet"            # sous le dossier personnel : un emplacement que la coque accepte
rm -rf "$PROJET"; mkdir -p "$PROJET/.claude/skills/demo"
printf '# Skill de démonstration\n' > "$PROJET/.claude/skills/demo/SKILL.md"
printf '# Instructions\n' > "$PROJET/CLAUDE.md"
IFACE="$HOMEL/iface"; mkdir -p "$IFACE"
cat > "$IFACE/index.html" <<'HTML'
<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'"><title>Lyra</title></head><body><script src="app.js"></script></body></html>
HTML
cat > "$IFACE/app.js" <<JS
const pont = window.webkit.messageHandlers.lyra
const appeler = (act, data = '', name = '') => pont.postMessage({ act, data: typeof data === 'string' ? data : JSON.stringify(data), name })
const racines = { instructions: ['$PROJET'], skills: ['$PROJET/.claude/skills'], agents: [], memory: [], docs: [] }
const marquer = nom => appeler('sauvegarder', '', nom)
;(async () => {
  await appeler('ready', '2.0.1')
  try {
    const liste = JSON.parse(await appeler('projetFichiers', { racines }))
    const skill = liste.fichiers.find(f => f.chemin.endsWith('/demo/SKILL.md'))
    if (!skill || !liste.fichiers.some(f => f.chemin.endsWith('/CLAUDE.md'))) return marquer('structure-echec-liste')
    const lu = JSON.parse(await appeler('projetFichierLire', { racines, chemin: skill.chemin }))
    if (!lu.texte.includes('démonstration') || lu.lectureSeule) return marquer('structure-echec-lecture')
    const ecrit = JSON.parse(await appeler('projetFichierEcrire', { racines, chemin: skill.chemin, texte: '# Skill modifié dans Lyra\n', empreinte: lu.empreinte }))
    if (ecrit.conflit || !ecrit.empreinte) return marquer('structure-echec-ecriture')
    const conflit = JSON.parse(await appeler('projetFichierEcrire', { racines, chemin: skill.chemin, texte: 'écrasement', empreinte: lu.empreinte }))
    if (!conflit.conflit) return marquer('structure-echec-conflit')
    let refuse = false
    try { await appeler('projetFichierLire', { racines, chemin: '/etc/hosts' }) } catch { refuse = true }
    if (!refuse) return marquer('structure-echec-hors-racine')
    let refuse2 = false
    try { await appeler('projetFichierEcrire', { racines, chemin: '$HOMEL/espace.json', texte: 'x', empreinte: '' }) } catch { refuse2 = true }
    if (!refuse2) return marquer('structure-echec-ecriture-hors-racine')
    await marquer('structure-ok')
  } catch (e) { await marquer('structure-echec-exception') }
})()
JS
lancer() { env LYRA_HOME="$HOMEL" LYRA_ESSAI=1 ${1:+LYRA_ESSAI_ACTION=$1} coque/.build/Lyra.app/Contents/MacOS/Lyra >/dev/null 2>&1 & PID=$!; }
attendre() { for i in $(seq 1 100); do ls "$HOMEL/sauvegardes" 2>/dev/null | grep -q "$1" && return 0; grep -q "$1" "$HOMEL/journal.log" 2>/dev/null && return 0; sleep 0.2; done; return 1; }
trap 'kill $PID 2>/dev/null || true; rm -rf "$HOMEL" "$PROJET"' EXIT
lancer ""; attendre "pret 2.0.0" || { echo "ÉCHEC : la coque ne démarre pas"; exit 1; }; sleep 1; kill $PID; sleep 0.5
node outils/paquet.mjs 2.0.1 "Essai de l'onglet Structure" --depuis "$IFACE" --vers "$HOMEL/mises-a-jour" >/dev/null
lancer majInstaller
attendre "structure-" || { echo "ÉCHEC : le scénario n'a pas abouti"; cut -f2 "$HOMEL/journal.log"; exit 1; }
RES=$(ls "$HOMEL/sauvegardes" | grep -o "structure-[a-z-]*" | head -1)
[ "$RES" = "structure-ok" ] || { echo "ÉCHEC : $RES"; cut -f2 "$HOMEL/journal.log"; exit 1; }
grep -q "Skill modifié dans Lyra" "$PROJET/.claude/skills/demo/SKILL.md" || { echo "ÉCHEC : le vrai fichier n'a pas été modifié"; exit 1; }
[ "$(cat "$PROJET/CLAUDE.md")" = "# Instructions" ] || { echo "ÉCHEC : un autre fichier a changé"; exit 1; }
ls "$HOMEL/sauvegardes/fichiers" | grep -q . || { echo "ÉCHEC : pas de copie de l'ancienne version"; exit 1; }
grep -q "fichier-ecrit" "$HOMEL/journal.log" && grep -q "fichier-conflit" "$HOMEL/journal.log" || { echo "ÉCHEC : journal incomplet"; exit 1; }
echo "OK structure : lecture, écriture avec copie, conflit détecté, lecture et écriture hors du projet refusées"
