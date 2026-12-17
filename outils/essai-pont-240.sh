#!/bin/bash
# Essai, dans la vraie app, des actes du pont ajoutés par la coque 2.4.0, sur un dossier de données jetable :
# ce que « info » annonce, le dossier de secours (choisir, copier, arrêter, dossier refusé) et la recherche en ligne
# (ici une publication locale qui annonce une version demandant une app plus récente). Une petite interface d'essai
# appelle chaque acte comme le fait la vraie interface et vérifie les réponses.
set -euo pipefail
cd "$(dirname "$0")/.."
. outils/cle-essai.sh
bash outils/construire-coque.sh >/dev/null
HOMEL=$(mktemp -d)
SECOURS=$(mktemp -d)
PUBLICATION=$(mktemp -d)
echo '{"version":"9.0.0","coqueMin":"9.0.0"}' > "$PUBLICATION/lyra-update.json"
IFACE="$HOMEL/iface"; mkdir -p "$IFACE"
cat > "$IFACE/index.html" <<'HTML'
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'"><title>Lyra</title></head><body><script src="app.js"></script></body></html>
HTML
cat > "$IFACE/app.js" <<JS
const SECOURS = $(node -e 'console.log(JSON.stringify(process.argv[1]))' "$SECOURS")
const LYRA = $(node -e 'console.log(JSON.stringify(process.argv[1]))' "$HOMEL")
JS
cat >> "$IFACE/app.js" <<'JS'
const pont = window.webkit.messageHandlers.lyra
const appeler = (act, data = '', name = '') => pont.postMessage({ act, data, name })
const marquer = (nom) => appeler('sauvegarder', '', nom)
const refus = async (act, data) => { try { await appeler(act, data); return '' } catch (e) { return e.message } }
;(async () => {
  await appeler('ready', '2.0.1')
  const echec = (quoi) => marquer('pont-echec-' + quoi)
  try {
    const infos = JSON.parse(await appeler('info'))
    if (infos.coque !== '2.4.0' || infos.enLigne !== true || infos.secours !== true) return echec('info')
    let e = JSON.parse(await appeler('secoursInfo'))
    if (e.dossier !== null || e.copies !== 0 || e.derniere !== null || e.erreur !== null) return echec('secours-eteint')
    // Un dossier dans celui de Lyra est refusé, avec une phrase à montrer ; le réglage ne change pas.
    if (!(await refus('secoursChoisir', LYRA + '/sauvegardes'))) return echec('secours-dans-lyra')
    if (JSON.parse(await appeler('secoursInfo')).dossier !== null) return echec('secours-refus-retenu')
    e = JSON.parse(await appeler('secoursChoisir', SECOURS))
    if (e.dossier !== SECOURS || e.copies !== 1 || !/^\d{4}-\d\d-\d\d$/.test(e.derniere) || e.erreur !== null) return echec('secours-choisir')
    e = JSON.parse(await appeler('secoursMaintenant'))
    if (e.copies !== 1 || e.erreur !== null) return echec('secours-maintenant')
    e = JSON.parse(await appeler('secoursArreter'))
    if (e.dossier !== null) return echec('secours-arreter')
    // Recherche en ligne : la publication annonce une version qui demande une app plus récente.
    const r = JSON.parse(await appeler('majEnLigne'))
    if (r.etat !== 'appRequise' || r.version !== '9.0.0') return echec('en-ligne-' + r.etat)
    if ((await appeler('majChercher')) !== '') return echec('rien-a-installer')
    if ((await appeler('majOuvrirPage')) !== 'ok') return echec('page')
    return marquer('pont-ok')
  } catch (erreur) { await echec('exception') }
})()
JS
PID=""
lancer() { env LYRA_HOME="$HOMEL" LYRA_ESSAI=1 LYRA_PUBLICATION="file://$PUBLICATION" ${1:+LYRA_ESSAI_ACTION=$1} coque/.build/Lyra.app/Contents/MacOS/Lyra >/dev/null 2>&1 & PID=$!; }
arreter() { [ -n "$PID" ] && { kill $PID 2>/dev/null || true; wait $PID 2>/dev/null || true; }; PID=""; }
attendre() { for i in $(seq 1 150); do ls "$HOMEL/sauvegardes" 2>/dev/null | grep -q "$1" && return 0; grep -q "$1" "$HOMEL/journal.log" 2>/dev/null && return 0; sleep 0.2; done; return 1; }
echec() { echo "ÉCHEC : $1"; cut -f2 "$HOMEL/journal.log" 2>/dev/null || true; exit 1; }
trap 'arreter; rm -rf "$HOMEL" "$SECOURS" "$PUBLICATION"' EXIT

lancer ""; attendre "pret 2.0.0" || echec "la coque ne démarre pas"; sleep 1; arreter
node outils/paquet.mjs 2.0.1 "Essai du pont" --depuis "$IFACE" --vers "$HOMEL/mises-a-jour" >/dev/null
lancer majInstaller; attendre "pont-" || echec "l'interface d'essai n'a pas répondu"; sleep 0.5; arreter
RESULTAT=$(ls "$HOMEL/sauvegardes" | grep -o "pont-[a-z0-9-]*" | head -1)
[ "$RESULTAT" = "pont-ok" ] || echec "$RESULTAT"
ls "$SECOURS/Lyra Backup" | grep -Eq '^lyra-[0-9]{4}-[0-9]{2}-[0-9]{2}\.json$' || echec "aucune copie dans le dossier de secours"
cmp -s "$SECOURS/Lyra Backup/"lyra-*.json "$HOMEL/espace.json" || echec "la copie de secours n'est pas le fichier de notes"
grep -q "page-de-telechargement" "$HOMEL/journal.log" || echec "l'ouverture de la page de téléchargement n'est pas journalisée"
echo "OK pont 2.4.0 : info annonce la recherche en ligne et le secours ; dossier de secours choisi, copié, arrêté, dossier de Lyra refusé ; recherche en ligne « app requise »"
