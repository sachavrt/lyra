// Accord d'un compteur avec la langue : le français met le pluriel à partir de 2 (« 0 ligne »), l'anglais partout
// sauf à 1 (« 0 rows »). Les deux formes sont des textes déjà traduits, nombre compris :
//   accord(n, tr('{n} ligne', { n }), tr('{n} lignes', { n }))
import { langue } from '../i18n.js'

export const accord = (n, singulier, plusieurs) => ((langue() === 'fr' ? n > 1 : n !== 1) ? plusieurs : singulier)
