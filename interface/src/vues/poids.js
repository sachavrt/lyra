// Réglages → Données : le poids de l'espace et la part des images, dit en une phrase. Rien n'est fait d'office :
// c'est une information, et un conseil discret quand l'espace devient lourd.
import { etat } from '../etat.js'
import { tr, langue, localeDates } from '../i18n.js'
import { poidsEspace, arrondirPoids, SEUIL_LOURD } from '../donnees/poids.js'

// Les unités ne passent pas par le dictionnaire : « Go » ou « Mo » y seraient des clés trop courtes pour être sûres.
const UNITES = { fr: { Ko: 'Ko', Mo: 'Mo', Go: 'Go' }, en: { Ko: 'KB', Mo: 'MB', Go: 'GB' } }

// « 1,4 Mo » en français, « 1.4 MB » en anglais.
export function poidsLisible(octets) {
  const [nombre, unite] = arrondirPoids(octets)
  return nombre.toLocaleString(localeDates(), { maximumFractionDigits: 1 }) + ' ' + UNITES[langue()][unite]
}

export function lignePoids(espace = etat.espace) {
  const { total, images } = poidsEspace(espace)
  return (
    '<p class="poids">' +
    (images >= 1000
      ? tr('Ton espace pèse {total}, dont {images} d’images.', { total: poidsLisible(total), images: poidsLisible(images) })
      : tr('Ton espace pèse {total}.', { total: poidsLisible(total) })) +
    '</p>' +
    (total >= SEUIL_LOURD
      ? '<p class="conseilPoids">' +
        tr('Au-delà de 50 Mo, Lyra enregistre et démarre moins vite. Ce sont les images qui pèsent : retire celles dont tu n’as plus besoin.') +
        '</p>'
      : '')
  )
}
