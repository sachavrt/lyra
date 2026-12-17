#!/bin/bash
# Essai, dans la vraie app (vrai WKWebView), de la sélection multiple : deux ⌘ + clic sur des cartes de la liste
# doivent sélectionner deux notes, afficher la barre d'actions et ne pas ouvrir de note.
# Les clics sont fabriqués par un script ajouté à l'interface : cela éprouve le moteur de l'app, pas la souris.
set -euo pipefail
cd "$(dirname "$0")/.."
. outils/cle-essai.sh
bash outils/construire-coque.sh >/dev/null
HOMEL=$(mktemp -d); IFACE="$HOMEL/iface"
# L'interface d'essai est la vraie, construite sous le numéro 2.0.1 (la coque refuse une interface qui annonce un autre numéro que celui installé).
node -e "import('./outils/construire-interface.mjs').then(m => m.construire({ version: '2.0.1', nouveautes: ['essai'], sortie: process.argv[1] }))" "$IFACE"
rm -f "$IFACE/manifeste.json"
cat >> "$IFACE/app.js" <<'JS'
;(async () => {
  const attendre = ms => new Promise(ok => setTimeout(ok, ms))
  const marquer = nom => window.webkit.messageHandlers.lyra.postMessage({ act: 'sauvegarder', data: '', name: nom })
  await attendre(1500)
  try {
    document.querySelector('[data-a="notes"]').click()
    await attendre(600)
    const cartes = [...document.querySelectorAll('#items article')]
    if (cartes.length < 3) return marquer('sel-echec-cartes-' + cartes.length)
    const clic = (el, options) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }))
    clic(cartes[0], { metaKey: true }); clic(cartes[2], { metaKey: true })
    await attendre(400)
    const choisies = document.querySelectorAll('#items article[aria-selected="true"]').length
    const barre = document.querySelector('#selection')
    if (!document.querySelector('#items')) return marquer('sel-echec-note-ouverte')
    if (choisies !== 2 || !barre) return marquer('sel-echec-' + choisies + '-notes-barre-' + (barre ? 'oui' : 'non'))
    // Le conteneur #selection a une hauteur nulle par construction : c'est son contenu (.glass) qui se voit.
    const r = barre.querySelector('.glass').getBoundingClientRect()
    const dansLaFenetre = r.height > 20 && r.width > 200 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth
    marquer(dansLaFenetre ? 'sel-ok' : `sel-echec-hors-ecran-haut${Math.round(r.top)}-bas${Math.round(r.bottom)}-h${Math.round(r.height)}-l${Math.round(r.width)}-fenetre${innerWidth}x${innerHeight}`)
  } catch (e) { marquer('sel-echec-exception') }
})()
JS
lancer() { env LYRA_HOME="$HOMEL" LYRA_ESSAI=1 ${1:+LYRA_ESSAI_ACTION=$1} coque/.build/Lyra.app/Contents/MacOS/Lyra >/dev/null 2>&1 & PID=$!; }
attendre() { for i in $(seq 1 120); do ls "$HOMEL/sauvegardes" 2>/dev/null | grep -q "$1" && return 0; grep -q "$1" "$HOMEL/journal.log" 2>/dev/null && return 0; sleep 0.2; done; return 1; }
trap 'kill $PID 2>/dev/null || true; rm -rf "$HOMEL"' EXIT
lancer ""; attendre "pret 2.0.0" || { echo "ÉCHEC : la coque ne démarre pas"; exit 1; }; sleep 1.5; kill $PID; sleep 0.5
node outils/paquet.mjs 2.0.1 "Essai de la sélection" --depuis "$IFACE" --vers "$HOMEL/mises-a-jour" >/dev/null
lancer majInstaller
attendre "sel-" || { echo "ÉCHEC : le scénario n'a pas abouti"; cut -f2 "$HOMEL/journal.log"; exit 1; }
RES=$(ls "$HOMEL/sauvegardes" | grep -o "sel-[a-z0-9.-]*" | head -1 | sed "s/.json$//")
[ "$RES" = "sel-ok" ] && echo "OK sélection : deux ⌘ + clic sélectionnent deux notes, la barre s'affiche, aucune note ne s'ouvre" || { echo "ÉCHEC : $RES"; exit 1; }
