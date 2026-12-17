#!/bin/bash
# Essai, dans la vraie app, de la langue de la coque (acte « lang »), sur un dossier de données jetable.
# Une petite interface d'essai interroge la coque et compare, mot pour mot, les textes qu'elle rend :
#   1. tant que la coque n'a rien reçu, elle parle anglais ; « lang fr » la fait passer au français tout de suite
#      (textes rendus, nouveautés des versions, barre des menus) ; une valeur inconnue est ignorée ;
#   2. au lancement suivant, la langue retenue vaut d'emblée, sans nouvel appel ; « lang en » la ramène à l'anglais.
# La langue est retenue dans le dossier d'essai (langue.txt), jamais dans les préférences de la vraie app.
set -euo pipefail
cd "$(dirname "$0")/.."
. outils/cle-essai.sh
bash outils/construire-coque.sh >/dev/null
HOMEL=$(mktemp -d)
IFACE="$HOMEL/iface"; mkdir -p "$IFACE"
cat > "$IFACE/index.html" <<'HTML'
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'"><title>Lyra</title></head><body><script src="app.js"></script></body></html>
HTML
cat > "$IFACE/app.js" <<'JS'
const pont = window.webkit.messageHandlers.lyra
const appeler = (act, data = '', name = '') => pont.postMessage({ act, data, name })
const marquer = (nom) => appeler('sauvegarder', '', nom)
// Le message d'un refus de la coque, ou '' si elle n'a pas refusé.
const refus = async (act, data, name) => { try { await appeler(act, data, name); return '' } catch (e) { return e.message } }

// Ce que la coque rend à l'interface, dans chacune des deux langues.
const ATTENDU = {
  en: {
    lien: 'Only http and https addresses can be opened.',
    dossier: 'The path must be absolute or start with ~/.',
    depot: 'Invalid dropped file name.',
    ecriture: 'Write refused: the data is not a Lyra space.',
    usine: 'Lyra updates itself from the',
    ancien: 'Essai de la langue',
  },
  fr: {
    lien: 'Seules les adresses http et https s\'ouvrent.',
    dossier: 'Le chemin doit être absolu ou commencer par ~/.',
    depot: 'Nom de dépôt invalide.',
    ecriture: 'Écriture refusée : les données ne sont pas un espace Lyra.',
    usine: 'Lyra se met à jour depuis le menu',
    ancien: 'Essai de la langue',
  },
}

// Le nom du premier texte qui n'est pas celui attendu dans cette langue, ou '' si tout y est.
async function ecart(langue) {
  const infos = JSON.parse(await appeler('info'))
  const version = (v) => infos.historique.find((m) => m.version === v) ?? { nouveautes: [] }
  const obtenu = {
    lien: await appeler('ouvrirLien', 'ftp://exemple.test/fichier'),
    dossier: await appeler('projetOuvrirDossier', 'chemin/relatif'),
    depot: await refus('depotLire', '', '../hors-de-la-boite.md'),
    ecriture: await refus('write', 'ceci n\'est pas un espace'),
    // Version d'usine : fabriquée avec les deux langues. Version 2.0.1 : paquet sans anglais, le français vaut pour les deux.
    usine: version('2.0.0').nouveautes[0] ?? '',
    ancien: version('2.0.1').nouveautes[0] ?? '',
  }
  for (const [cle, texte] of Object.entries(ATTENDU[langue])) if (!String(obtenu[cle]).startsWith(texte)) return cle
  // L'interface ne voit jamais la clé « nouveautesEn » : la coque a déjà choisi.
  if (infos.historique.some((m) => 'nouveautesEn' in m)) return 'cle'
  if (infos.coque !== '2.4.0') return 'coque'
  return ''
}

;(async () => {
  await appeler('ready', '2.0.1')
  let etape = 1
  const echec = (quoi) => marquer('langue-' + etape + '-echec-' + quoi)
  try {
    const trouvee = await appeler('majChercher')
    let e
    if (!trouvee) {
      // Premier passage : la coque n'a encore rien reçu.
      if ((e = await ecart('en'))) return echec('defaut-' + e)
      if ((await appeler('majInstaller')) !== 'No update available.') return echec('defaut-installer')
      if ((await appeler('lang', 'fr')) !== 'ok') return echec('reponse')
      if ((e = await ecart('fr'))) return echec('francais-' + e)
      if ((await appeler('majInstaller')) !== 'Aucune mise à jour disponible.') return echec('francais-installer')
      // Une valeur inconnue est ignorée, sans erreur : la coque reste en français.
      for (const inconnue of ['de', '', 'FR', 'english']) if ((await appeler('lang', inconnue)) !== 'ok') return echec('inconnue-reponse')
      if ((e = await ecart('fr'))) return echec('inconnue-' + e)
      return marquer('langue-1-ok')
    }
    // Second passage : un paquet 2.0.2 à deux langues attend, et la coque a retenu le français.
    etape = 2
    const nouveautes = async () => { const m = JSON.parse(await appeler('majChercher')); return 'nouveautesEn' in m ? 'cle' : m.nouveautes.join('|') }
    if ((e = await ecart('fr'))) return echec('retenue-' + e)
    if ((await nouveautes()) !== 'Second paquet') return echec('retenue-chercher')
    if ((await appeler('lang', 'en')) !== 'ok') return echec('reponse')
    if ((e = await ecart('en'))) return echec('anglais-' + e)
    if ((await nouveautes()) !== 'Second package') return echec('anglais-chercher')
    return marquer('langue-2-ok')
  } catch (erreur) { await echec('exception') }
})()
JS
PID=""
lancer() { env LYRA_HOME="$HOMEL" LYRA_ESSAI=1 ${1:+LYRA_ESSAI_ACTION=$1} coque/.build/Lyra.app/Contents/MacOS/Lyra >/dev/null 2>&1 & PID=$!; }
arreter() { [ -n "$PID" ] && { kill $PID 2>/dev/null || true; wait $PID 2>/dev/null || true; }; PID=""; }
attendre() { for i in $(seq 1 120); do ls "$HOMEL/sauvegardes" 2>/dev/null | grep -q "$1" && return 0; grep -q "$1" "$HOMEL/journal.log" 2>/dev/null && return 0; sleep 0.2; done; return 1; }
resultat() { ls "$HOMEL/sauvegardes" | grep -o "langue-$1-[a-z0-9-]*" | head -1; }
echec() { echo "ÉCHEC : $1"; cut -f2 "$HOMEL/journal.log" 2>/dev/null || true; exit 1; }
trap 'arreter; rm -rf "$HOMEL"' EXIT

# Premier lancement : interface d'usine. La coque n'a rien reçu : elle parle anglais et ne retient encore rien.
lancer ""; attendre "pret 2.0.0" || echec "la coque ne démarre pas"; sleep 1; arreter
grep -q "lancement coque 2.4.0" "$HOMEL/journal.log" || echec "la coque n'annonce pas la version 2.4.0"
[ "$(grep -c "	langue " "$HOMEL/journal.log")" = 1 ] && grep -q "	langue en$" "$HOMEL/journal.log" || echec "sans rien avoir reçu, la coque ne parle pas anglais"

# 1. L'interface d'essai est installée (paquet sans anglais) et joue le premier passage.
node outils/paquet.mjs 2.0.1 "Essai de la langue" --depuis "$IFACE" --vers "$HOMEL/mises-a-jour" >/dev/null
DEBUT=$(wc -l < "$HOMEL/journal.log")
lancer majInstaller; attendre "langue-1-" || echec "le premier passage n'a pas abouti"; sleep 0.5; arreter
[ "$(resultat 1)" = "langue-1-ok" ] || echec "$(resultat 1)"
[ "$(cat "$HOMEL/langue.txt")" = "fr" ] || echec "la langue n'est pas retenue dans le dossier d'essai"
PASSAGE=$(tail -n +$((DEBUT + 1)) "$HOMEL/journal.log" | cut -f2)
[ "$(echo "$PASSAGE" | grep "^langue ")" = "langue en
langue fr" ] || echec "le journal ne montre pas le passage de l'anglais au français (une valeur inconnue ne doit rien changer)"
# La barre relue après « lang fr ». (macOS ajoute ses propres entrées à la suite des nôtres : on ne compare que les nôtres.)
MENUS=$(echo "$PASSAGE" | grep "^menus " || true)
[[ "$MENUS" == "menus Lyra : À propos de Lyra, Rechercher une mise à jour…, Revenir à la version précédente, Masquer Lyra, Quitter Lyra | Édition : Annuler, Rétablir, Couper, Copier, Coller, Tout sélectionner"*" | Fenêtre : Réduire, Agrandir, Plein écran, Fermer"* ]] || echec "la barre des menus n'a pas été refaite en français"

# 2. Un paquet à deux langues attend. Au lancement suivant, la langue retenue vaut d'emblée, puis « lang en ».
node outils/paquet.mjs 2.0.2 "Second paquet" --en "Second package" --depuis "$IFACE" --vers "$HOMEL/mises-a-jour" >/dev/null
DEBUT=$(wc -l < "$HOMEL/journal.log")
lancer ""; attendre "langue-2-" || echec "le second passage n'a pas abouti"; sleep 0.5; arreter
[ "$(resultat 2)" = "langue-2-ok" ] || echec "$(resultat 2)"
[ "$(cat "$HOMEL/langue.txt")" = "en" ] || echec "le retour à l'anglais n'est pas retenu"
PASSAGE=$(tail -n +$((DEBUT + 1)) "$HOMEL/journal.log" | cut -f2)
[ "$(echo "$PASSAGE" | grep "^langue ")" = "langue fr
langue en" ] || echec "au second lancement, la coque ne repart pas du français retenu"
echo "$PASSAGE" | grep -q "^systeme fr" || echec "les textes fournis par macOS ne suivent pas la langue retenue"
MENUS=$(echo "$PASSAGE" | grep "^menus " || true)
[[ "$MENUS" == "menus Lyra : About Lyra, Check for Updates…, Go Back to the Previous Version, Hide Lyra, Quit Lyra | Edit : Undo, Redo, Cut, Copy, Paste, Select All"*" | Window : Minimize, Zoom, Enter Full Screen, Close"* ]] || echec "la barre des menus n'a pas été refaite en anglais"
echo "OK langue : anglais par défaut, « lang fr » puis « lang en » changent les textes rendus, les nouveautés et les menus ; langue retenue d'un lancement à l'autre ; valeur inconnue ignorée"
