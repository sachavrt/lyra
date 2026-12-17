// Réglages → Mises à jour : version en service, mise à jour disponible, historique, retour arrière.
// Une mise à jour est un dossier présent sur le Mac (`mises-a-jour/<version>/`). Avec la coque 2.4.0, « Rechercher en
// ligne » demande à la coque d'interroger github.com et d'y télécharger le paquet : c'est le seul moment où l'app
// touche au réseau, seulement sur ce clic, et c'est la coque qui le fait (l'interface elle-même n'a aucun accès au réseau).
import { appeler, pontNatif } from './pont.js'
import { echapper, bouton } from './outils.js'
import { tr } from './i18n.js'

// Ce que la coque sait des versions. Hors de l'app (navigateur, banc d'essai), il n'y a pas de coque à interroger.
export async function etatMisesAJour({ natif = !!pontNatif, appel = appeler } = {}) {
  if (!natif) return { horsApp: true, coque: null, interface: null, precedente: null, disponible: null, historique: [] }
  const infos = JSON.parse(await appel('info'))
  const trouvee = await appel('majChercher')
  return {
    horsApp: false,
    coque: infos.coque,
    interface: infos.interface,
    precedente: infos.precedente ?? null,
    disponible: trouvee ? JSON.parse(trouvee) : null,
    historique: infos.historique ?? [],
    // Seule la coque 2.4.0 sait chercher en ligne ; une coque plus ancienne ne l'annonce pas.
    enLigne: infos.enLigne === true,
  }
}

// Ce que la coque peut répondre à « majEnLigne ». Tout le reste (acte inconnu, réponse illisible) devient « erreur ».
const REPONSES_EN_LIGNE = ['aJour', 'disponible', 'appRequise', 'injoignable', 'refusee']

// Demande à la coque de chercher en ligne (jusqu'à une trentaine de secondes). Ne rejette jamais.
export async function chercherEnLigne({ appel = appeler } = {}) {
  try {
    const reponse = JSON.parse(await appel('majEnLigne'))
    return REPONSES_EN_LIGNE.includes(reponse?.etat) ? reponse : { etat: 'erreur' }
  } catch {
    return { etat: 'erreur' }
  }
}

// Le bloc « Rechercher en ligne ». `recherche` : rien encore, { etat: 'recherche' } pendant l'attente, puis la réponse.
function blocEnLigne(recherche) {
  const enCours = recherche?.etat === 'recherche'
  const suite = {
    aJour: () => '<p>' + tr('Aucune version plus récente en ligne.') + '</p>',
    appRequise: () =>
      '<p>' +
      tr('Lyra {version} demande une app plus récente : télécharge-la, puis remplace celle-ci. Tes notes ne bougent pas.', {
        version: echapper(String(recherche.version ?? '')),
      }) +
      '</p>' +
      bouton('majOuvrirPage', '', tr('Ouvrir la page de téléchargement'), 'nav'),
    injoignable: () => '<p>' + tr('GitHub ne répond pas. Vérifie ta connexion, puis réessaie.') + '</p>',
    refusee: () =>
      '<p>' + tr('La mise à jour téléchargée a été refusée : {raison}', { raison: echapper(String(recherche.raison ?? '')) }) + '</p>',
    erreur: () => '<p>' + tr('La recherche en ligne n’a pas abouti.') + '</p>',
  }[recherche?.etat]
  return (
    '<button type="button" class="nav" data-a="majEnLigne"' +
    (enCours ? ' disabled' : '') +
    '>' +
    (enCours ? tr('Recherche…', null, 'maj') : tr('Rechercher en ligne')) +
    '</button>' +
    (suite
      ? suite()
      : '<p>' +
        tr(
          'Lyra interroge alors github.com pour connaître la dernière version. Rien d’autre n’est envoyé, et Lyra ne le fait jamais sans ce clic.',
        ) +
        '</p>')
  )
}

const liste = (elements) => '<ul>' + elements.map((e) => '<li>' + echapper(e) + '</li>').join('') + '</ul>'

export function sectionMisesAJour(e, recherche = null) {
  if (e.horsApp) return '<p>' + tr('Mises à jour indisponibles hors de l’app.') + '</p>'
  const disponible = e.disponible
    ? '<p><b>' +
      tr('Lyra {version} est disponible', { version: echapper(e.disponible.version) }) +
      '</b></p>' +
      liste(e.disponible.nouveautes) +
      '<p>' +
      tr('Tes notes sont sauvegardées avant l’installation.') +
      '</p>' +
      bouton('majInstaller', 'Download', tr('Installer la mise à jour'), 'primary')
    : // Une version plus récente trouvée en ligne, mais qui demande une autre app : l'écran ne dit plus « à jour ».
      (e.enLigne && recherche?.etat === 'appRequise' ? '' : '<p>' + tr('Lyra est à jour.') + '</p>') +
      bouton('majChercher', '', tr('Rechercher une mise à jour'), 'nav') +
      (e.enLigne ? blocEnLigne(recherche) : '')
  const retour =
    '<button type="button" class="nav" data-a="majRevenir"' +
    (e.precedente ? '' : ' disabled') +
    '>' +
    (e.precedente
      ? tr('Revenir à la version précédente ({version})', { version: echapper(e.precedente) })
      : tr('Revenir à la version précédente')) +
    '</button>'
  const historique = e.historique.length
    ? '<h5>' +
      tr('Historique') +
      '</h5>' +
      e.historique.map((m) => '<p><b>' + echapper(m.version) + '</b> · ' + echapper(m.date) + '</p>' + liste(m.nouveautes)).join('')
    : ''
  return '<p><b>' + tr('Version {version}', { version: echapper(e.interface ?? e.coque) }) + '</b></p>' + disponible + retour + historique
}
