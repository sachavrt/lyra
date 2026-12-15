// Réglages → Mises à jour : version en service, mise à jour disponible, historique, retour arrière.
// Une mise à jour est un dossier déposé sur le Mac ; rien n'est téléchargé.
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
  }
}

const liste = (elements) => '<ul>' + elements.map((e) => '<li>' + echapper(e) + '</li>').join('') + '</ul>'

export function sectionMisesAJour(e) {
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
    : '<p>' + tr('Lyra est à jour.') + '</p>' + bouton('majChercher', '', tr('Rechercher une mise à jour'), 'nav')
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
