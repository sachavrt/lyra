// Les images qui entrent dans une note (coller, déposer, bouton « Image locale », import Notion) sont allégées
// avant d'être stockées. Une image vit dans le texte de sa note, donc dans le fichier de l'espace, qui est réécrit
// en entier après chaque frappe : quarante photos de 3 Mo font un fichier de 160 Mo et une frappe dix fois plus lente.
//
// La règle : le plus grand côté est ramené à 1 600 points (jamais agrandi) ; une photo part en JPEG ; une image
// transparente, ou une capture d'écran que le PNG compresse bien, reste en PNG, sans perte ; une capture trop dense
// pour cela ne passe en JPEG (de haute qualité) que si elle y gagne un quart ; un GIF animé n'est pas touché ; et
// sans gain d'au moins un dixième, l'original est gardé tel quel.
// Les images déjà dans les notes ne sont jamais retouchées.

export const COTE_MAX = 1600
// Un JPEG d'origine (une photo) repart à 0,86 ; une image venue d'un format sans perte (capture, schéma), à 0,92 :
// à ce réglage, un texte reste net à la largeur d'une note sur un écran Retina.
const QUALITE_PHOTO = 0.86
const QUALITE_DEPUIS_SANS_PERTE = 0.92
// En dessous de ce gain, réencoder n'en vaut pas la peine (et abîmerait un JPEG pour rien).
const GAIN_MINIMAL = 0.9
// Passer d'un format sans perte au JPEG abîme un peu l'image : seulement pour un quart de poids en moins.
const GAIN_AVEC_PERTE = 0.75
// Une image sans transparence reste en PNG, sans perte, tant qu'elle ne pèse pas plus du double de son JPEG :
// c'est le cas des captures d'écran et des schémas (aplats de couleur), pas des photos.
const PNG_ADMIS = 2

// Les dimensions d'arrivée : [largeur, hauteur].
export function tailleCible(largeur, hauteur, max = COTE_MAX) {
  const facteur = Math.min(1, max / Math.max(largeur, hauteur))
  return [Math.max(1, Math.round(largeur * facteur)), Math.max(1, Math.round(hauteur * facteur))]
}

// Un GIF animé : plusieurs images (chacune précédée d'un bloc de contrôle), ou une boucle déclarée.
export function gifAnime(octets) {
  if (octets.length < 6 || octets[0] !== 0x47 || octets[1] !== 0x49 || octets[2] !== 0x46) return false
  let images = 0
  for (let i = 6; i < octets.length - 2; i++) {
    if (octets[i] !== 0x21) continue
    if (octets[i + 1] === 0xf9 && octets[i + 2] === 0x04 && ++images > 1) return true
    if (octets[i + 1] === 0xff && octets[i + 2] === 0x0b && String.fromCharCode(...octets.subarray(i + 3, i + 11)) === 'NETSCAPE') return true
  }
  return false
}

// Ce qu'on garde, d'après les poids (en octets) : 'png', 'jpeg' ou 'origine'. `png` et `jpeg` manquent quand la
// version n'a pas été produite (pas de JPEG pour une image transparente, pas de PNG à partir d'un JPEG).
export function retenir({ origine, png, jpeg, transparente = false }) {
  if (png !== undefined && png <= origine * GAIN_MINIMAL && (transparente || jpeg === undefined || png <= PNG_ADMIS * jpeg)) return 'png'
  if (!transparente && jpeg !== undefined && jpeg <= origine * (png === undefined ? GAIN_MINIMAL : GAIN_AVEC_PERTE)) return 'jpeg'
  return 'origine'
}

// Le poids, en octets, de l'image que porte une adresse « data:…;base64,… ».
export function octetsDuDataUrl(src) {
  const donnees = src.length - src.indexOf(',') - 1
  const bourrage = src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((donnees * 3) / 4) - bourrage)
}

// ---------------------------------------------------------------------------------------------------------
// Dans le navigateur

const charger = (src) =>
  new Promise((ok, non) => {
    const image = new Image()
    ;((image.onload = () => ok(image)), (image.onerror = () => non(Error('image illisible'))), (image.src = src))
  })

// Réduit par moitiés successives, puis à la taille voulue : une seule réduction forte donnerait une image crénelée.
function reduire(image, largeur, hauteur) {
  let source = image,
    l = image.naturalWidth,
    h = image.naturalHeight
  for (;;) {
    l = Math.max(largeur, Math.ceil(l / 2))
    h = Math.max(hauteur, Math.ceil(h / 2))
    const toile = document.createElement('canvas')
    ;((toile.width = l), (toile.height = h))
    const contexte = toile.getContext('2d')
    ;((contexte.imageSmoothingEnabled = true), (contexte.imageSmoothingQuality = 'high'), contexte.drawImage(source, 0, 0, l, h))
    if (l === largeur && h === hauteur) return toile
    source = toile
  }
}

function transparente(toile) {
  const points = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height).data
  for (let i = 3; i < points.length; i += 4) if (points[i] < 250) return true
  return false
}

const octetsDe = (src) => Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0))

// Allège une image donnée par son adresse « data: ». Rend { src, type, octets, origine } ; en cas de doute ou
// d'échec, l'image d'origine, inchangée.
export async function allegerImage(src, type) {
  const origine = octetsDuDataUrl(src)
  const inchangee = { src, type, octets: origine, origine }
  try {
    if (type === 'image/gif' && gifAnime(octetsDe(src))) return inchangee
    const image = await charger(src)
    if (!image.naturalWidth || !image.naturalHeight) return inchangee
    const toile = reduire(image, ...tailleCible(image.naturalWidth, image.naturalHeight))
    const ajouree = type !== 'image/jpeg' && transparente(toile)
    const png = type === 'image/jpeg' ? undefined : toile.toDataURL('image/png')
    const jpeg = ajouree ? undefined : toile.toDataURL('image/jpeg', type === 'image/jpeg' ? QUALITE_PHOTO : QUALITE_DEPUIS_SANS_PERTE)
    const choix = retenir({ origine, png: png && octetsDuDataUrl(png), jpeg: jpeg && octetsDuDataUrl(jpeg), transparente: ajouree })
    if (choix === 'origine') return inchangee
    const retenue = choix === 'png' ? png : jpeg
    // Un navigateur qui ne sait pas produire le format demandé rend autre chose : on ne garde que ce qui est annoncé.
    if (!retenue.startsWith('data:image/' + choix + ';base64,')) return inchangee
    return { src: retenue, type: 'image/' + choix, octets: octetsDuDataUrl(retenue), origine }
  } catch {
    return inchangee
  }
}

// La même chose pour un fichier choisi, collé ou déposé.
export const allegerFichier = (fichier) =>
  new Promise((ok, non) => {
    const lecteur = new FileReader()
    ;((lecteur.onload = () => ok(allegerImage(String(lecteur.result), fichier.type))), (lecteur.onerror = () => non(lecteur.error)), lecteur.readAsDataURL(fichier))
  })
