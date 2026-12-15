// Fausse toile pour essayer le moteur de l'Univers (galaxie.js) sans navigateur : chaque appel au contexte 2D
// est versé dans une empreinte. Deux moteurs qui dessinent exactement la même chose ont la même empreinte.
// À importer dans un test « @vitest-environment jsdom ».
import { createHash } from 'node:crypto'

const ecrit = (v) =>
  typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean'
    ? String(v)
    : v?.nomDeToile || (v?.tagName ? '<' + v.tagName.toLowerCase() + '>' : Object.prototype.toString.call(v))

// `pixels` : le contexte se présente comme un vrai CanvasRenderingContext2D, qui sait lire et poser des pixels
// (le moteur y pose alors la poussière dans un tampon). Sans lui : le chemin d'origine, par fillRect.
export function installerToile({ largeur = 1201, hauteur = 900, pixels = false } = {}) {
  class Contexte {}
  if (pixels) globalThis.CanvasRenderingContext2D = Contexte
  else delete globalThis.CanvasRenderingContext2D
  const imageDePixels = (l, h) => ({ width: l, height: h, data: new Uint8ClampedArray(l * h * 4) })
  let poses = null // les pixels de la dernière putImageData
  let empreinte = createHash('sha256')
  let appels = 0
  let releve = null // quand un test veut regarder les appels eux-mêmes : [[nom, arguments]]
  let degrades = 0
  const noter = (nom, args) => {
    appels++
    empreinte.update(nom + '(' + args.map(ecrit).join(',') + ')\n')
    releve?.push([nom, args])
  }

  const contextes = new WeakMap()
  function contexte(toile) {
    const prefixe = toile.principale ? 'p.' : 'f.'
    const etat = { globalAlpha: 1 }
    const pile = []
    return new Proxy(
      Object.create(Contexte.prototype),
      {
        get(cible, nom) {
          if (typeof nom === 'symbol') return undefined
          if (pixels && nom === 'getImageData') return (x, y, l, h) => (noter(prefixe + nom, [x, y, l, h]), imageDePixels(l, h))
          if (pixels && nom === 'createImageData') return (l, h) => (noter(prefixe + nom, [l, h]), imageDePixels(l, h))
          if (pixels && nom === 'putImageData') return (image, x, y) => (noter(prefixe + nom, [x, y]), (poses = image.data.slice()))
          if (nom === 'globalAlpha') return etat.globalAlpha
          if (nom === 'save') return () => (pile.push({ ...etat }), noter(prefixe + 'save', []))
          if (nom === 'restore') return () => (Object.assign(etat, pile.pop()), noter(prefixe + 'restore', []))
          if (nom === 'measureText') return (texte) => ({ width: texte.length * 6.5 })
          if (nom === 'createRadialGradient' || nom === 'createLinearGradient')
            return (...args) => {
              const nomDeToile = 'degrade' + ++degrades
              noter(prefixe + nom, args)
              return { nomDeToile, addColorStop: (...a) => noter(nomDeToile + '.addColorStop', a) }
            }
          return (...args) => noter(prefixe + nom, args)
        },
        set(cible, nom, valeur) {
          // Comme un vrai canvas : une opacité hors de [0, 1] est ignorée.
          if (nom === 'globalAlpha') valeur >= 0 && valeur <= 1 && (etat.globalAlpha = valeur)
          noter(prefixe + nom + '=', [valeur])
          return true
        },
      },
    )
  }
  HTMLCanvasElement.prototype.getContext = function () {
    if (!contextes.has(this)) contextes.set(this, contexte(this))
    return contextes.get(this)
  }
  HTMLCanvasElement.prototype.setPointerCapture = () => {}

  // Images : le moteur demande une image après l'autre, le test les fait défiler à la main.
  let attente = []
  let numero = 0
  globalThis.requestAnimationFrame = (f) => (attente.push([++numero, f]), numero)
  globalThis.cancelAnimationFrame = (id) => (attente = attente.filter(([n]) => n !== id))
  const observateurs = new Set()
  globalThis.ResizeObserver = class {
    constructor(rappel) {
      this.rappel = rappel
    }
    observe() {
      observateurs.add(this)
    }
    disconnect() {
      observateurs.delete(this)
    }
  }
  Object.defineProperty(document, 'hidden', { value: false, configurable: true })

  const toile = document.createElement('canvas')
  toile.principale = true
  const dimensionner = (l, h) => {
    Object.defineProperty(toile, 'clientWidth', { value: l, configurable: true })
    Object.defineProperty(toile, 'clientHeight', { value: h, configurable: true })
  }
  dimensionner(largeur, hauteur)

  return {
    toile,
    // Fait passer les images demandées, à l'instant `t` (millisecondes).
    image(t) {
      const dues = attente
      attente = []
      for (const [, f] of dues) f(t)
      return dues.length
    },
    imagesEnAttente: () => attente.length,
    // La fenêtre change de taille : la toile aussi, et le moteur en est prévenu.
    redimensionner(l, h) {
      dimensionner(l, h)
      for (const observateur of [...observateurs]) observateur.rappel()
    },
    // Les pixels posés par la dernière image (banc `pixels`).
    pixels: () => poses,
    // Rend l'empreinte de tout ce qui a été dessiné depuis le dernier appel.
    empreinte() {
      const rendu = appels + ':' + empreinte.digest('hex').slice(0, 20)
      empreinte = createHash('sha256')
      appels = 0
      return rendu
    },
    // L'empreinte d'un relevé, sans le numéro des dégradés : pour comparer deux dessins faits sur le même banc.
    empreinteDe: (appels) =>
      createHash('sha256')
        .update(appels.map(([nom, args]) => nom.replace(/^degrade\d+/, 'degrade') + '(' + args.map((v) => (v?.nomDeToile ? 'degrade' : ecrit(v))).join(',') + ')').join('\n'))
        .digest('hex'),
    // Relève les appels faits pendant `action` : [[nom, arguments], …].
    relever(action) {
      releve = []
      action()
      const rendu = releve
      releve = null
      return rendu
    },
  }
}

// Un jeu synthétique : `tailles` donne le nombre de notes de chaque collection.
const COULEURS = ['#ab8aff', '#5ec8ff', '#ff8eb9', '#ffba70', '#56dfbc', '#7c98ff', '#d5ec77', '#ff8876']
const ETIQUETTES = ['idee', 'lecture', 'projet', 'voyage', 'recette']
export function jeuDeNotes(tailles) {
  let rang = 0
  const groupes = tailles.map((taille, g) => ({
    id: 'g' + g,
    name: 'Collection ' + (g + 1),
    color: COULEURS[g % COULEURS.length],
    notes: Array.from({ length: taille }, () => {
      const k = rang++
      return {
        id: 'n' + k,
        title: 'Note ' + k,
        tags: k % 7 === 3 ? [] : [ETIQUETTES[(k * 3 + g) % ETIQUETTES.length]],
        edited: 1700000000000 + ((k * 7919) % 1000) * 86400000,
        ...(k % 3 ? { created: 1690000000000 + ((k * 104729) % 1000) * 86400000 } : {}),
      }
    }),
  }))
  const notes = groupes.flatMap((g) => g.notes)
  const liens = []
  for (let k = 0; k < notes.length; k++)
    for (const pas of [1, 5, 11]) if ((k * pas) % 3 === 0 && k + pas < notes.length) liens.push([notes[k].id, notes[k + pas].id])
  return { groupes, notes, liens }
}

export const REGLAGES_1_0 = { automatic: false, dust: 85, lines: 65, labels: true, shape: 0, palette: 'Collections', stars: true }

// Le parcours qui sert d'étalon : ouverture, survol d'une étoile, zoom, rotation à la souris, rotation automatique, réglage changé.
export function parcours(creerGalaxie, banc, { tailles, reglages }) {
  const { groupes, liens } = jeuDeNotes(tailles)
  const prefs = { ...REGLAGES_1_0, ...reglages }
  const { toile } = banc
  const choisies = []
  const empreintes = []
  let arcs = []
  // `chrono` : dessiner ne coûte rien, pour que le garde-fou de la 2.3.1 ne saute aucune image (la 1.0 l'ignore).
  const galaxie = creerGalaxie(toile, groupes, liens, prefs, { zoom: () => {}, pick: (n) => choisies.push(n?.id), chrono: () => 0 })
  empreintes.push(banc.empreinte())
  // Survol : on vise le centre d'une étoile, lu dans les cercles tracés à l'ouverture.
  arcs = banc.relever(() => galaxie.scale(1)).filter(([nom]) => nom === 'p.arc')
  banc.empreinte()
  const [x, y] = arcs.length ? arcs[Math.floor(arcs.length / 2)][1] : [600, 450]
  toile.onpointermove({ offsetX: x, offsetY: y, clientX: x, clientY: y })
  empreintes.push(banc.empreinte())
  toile.onpointerdown({ clientX: x, clientY: y, pointerId: 1 })
  toile.onpointerup({ offsetX: x, offsetY: y })
  toile.onpointerleave()
  toile.onwheel({ preventDefault() {}, deltaY: -120 })
  toile.onpointerdown({ clientX: 300, clientY: 300, pointerId: 1 })
  toile.onpointermove({ clientX: 420, clientY: 260, offsetX: 420, offsetY: 260 })
  toile.onpointerup({ offsetX: 420, offsetY: 260 })
  empreintes.push(banc.empreinte())
  // Une image toutes les 50 ms : le rythme réel de la 1.0 sur un écran à 60 Hz (elle attendait 42 ms, soit trois
  // rafraîchissements). À ce rythme, la rotation au temps écoulé de la 2.3.1 fait exactement les mêmes pas.
  // Un Univers qui tourne dès l'ouverture tourne ici ; les autres n'ont encore demandé aucune image.
  for (const t of [0, 50, 100, 150]) banc.image(t)
  galaxie.play()
  for (const t of [0, 50, 100, 150]) banc.image(t)
  galaxie.play()
  empreintes.push(banc.empreinte())
  prefs.lines = 20
  galaxie.refresh()
  galaxie.reset()
  galaxie.dispose()
  empreintes.push(banc.empreinte())
  return { empreintes, choisies }
}

export const ETALONS = [
  { tailles: [7, 6, 6, 5, 5, 6], reglages: {} },
  { tailles: [7, 6, 6, 5, 5, 6], reglages: { shape: 1 } },
  { tailles: [7, 6, 6, 5, 5, 6], reglages: { shape: 2 } },
  { tailles: [12], reglages: {} },
  { tailles: [12], reglages: { shape: 2 } },
  { tailles: [9, 4, 14], reglages: { palette: 'Émeraude' } },
  { tailles: [9, 4, 14], reglages: { shape: 1, palette: 'Argent', automatic: true } },
  { tailles: [9, 4, 14], reglages: { shape: 2, palette: 'Aurore', labels: false } },
  { tailles: [3, 2, 40, 1, 8, 2, 5, 9], reglages: { dust: 30, stars: false } },
  { tailles: [3, 2, 40, 1, 8, 2, 5, 9], reglages: { shape: 1, dust: 0 } },
  { tailles: [3, 2, 40, 1, 8, 2, 5, 9], reglages: { shape: 2, dust: 100, lines: 0 } },
  { tailles: [], reglages: {} },
]
