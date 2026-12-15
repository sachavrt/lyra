// L'Univers : placement des notes en 3D, projection et dessin sur le canvas.
// Les trois formes de la 1.0 (galaxie, sphère, réseau) sont placées ici ; les suivantes par univers/formes.js.
// Avec les réglages par défaut, ces trois formes se dessinent exactement comme en 1.0 : un test compare,
// appel par appel, ce que ce moteur envoie au canvas à ce qu'envoyait celui de la 1.0 (tests/unitaires/formes-moteur.test.js).
import { tr } from './i18n.js'
import { FORMES } from './univers/reglages.js'
import { hasardSeme, placer } from './univers/formes.js'
import { poserGrain, rvb } from './univers/grains.js'

const TAU = 2 * Math.PI

const cos = Math.cos

const sin = Math.sin

// La rotation automatique suit le temps écoulé : à ×1, le pas de la 1.0 (0,0023 radian) toutes les 50 ms. C'est
// exactement ce que donnait la 1.0 sur un écran à 60 Hz (elle attendait 42 ms entre deux images, soit trois
// rafraîchissements) ; la vitesse est donc la même, mais chaque rafraîchissement de l'écran est dessiné.
const PAS = 0.0023
const PERIODE = 50
// Après un trou (fenêtre masquée, machine occupée), on ne rattrape pas plus que ce temps d'un coup.
const RATTRAPAGE = 250
// Sans rotation (fond animé seul), une image toutes les 42 ms suffit ; en mode économie d'énergie, toutes les 125 ms.
const CADENCE = 42
const CADENCE_ECONOME = 125
// Garde-fou : si une image coûte plus de 9 ms à dessiner (20 ms), la rotation n'en dessine plus qu'une sur deux
// (une sur trois, le rythme de la 1.0) sur un écran à 60 Hz. Elle y revient quand le coût retombe sous 7 ms (16 ms).
// Au-delà, le dessin n'occupe jamais plus du tiers du temps (une image de 100 ms : toutes les 300 ms au moins),
// pour que la page réponde toujours aux clics.
// Jamais plus de 60 images par seconde environ : sur un écran à 120 Hz, une image sur deux. Avec la fluidité
// « légère » (réglage `fps` à 30), jamais plus de 30.
const PLANCHER = 12
const PLANCHER_LEGER = 28
const LOURD = [9, 7, 28]
const TRES_LOURD = [20, 16, 45]
// Au-delà de cette taille (en pixels), la poussière reste dessinée par fillRect : un tampon coûterait trop de mémoire.
const PIXELS_MAX = 9e6
// Le tampon et le calque qu'un Univers refermé vient de rendre : le suivant les reprend s'il a la même taille (un
// filtre ou une forme changés redessinent l'Univers), au lieu d'en créer de neufs. Oubliés après trois secondes.
let reserve = null
let oubli = 0
// Durée du fondu quand des notes apparaissent ou disparaissent (montrer).
const FONDU = 220
// Le fond animé : trois couches d'étoiles qui dérivent et scintillent chacune à son rythme.
const COUCHES = [
  { derive: 1.3, battement: 1.3, phase: 0 },
  { derive: 2.4, battement: 0.9, phase: 2.1 },
  { derive: 3.6, battement: 1.7, phase: 4.2 },
]

// Le hasard des nébuleuses : la même suite que hasardSeme, qui sait en plus sauter n tirages d'un coup.
// Une note masquée saute ainsi les siens, et la poussière des autres notes ne bouge pas.
function hasardSautable(graine) {
  const suivant = () => (graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0) / 4294967296
  suivant.sauter = (n) => {
    let facteur = 1664525,
      ajout = 1013904223,
      facteurs = 1,
      ajouts = 0
    for (; n > 0; n >>>= 1) {
      if (n & 1) ((facteurs = Math.imul(facteurs, facteur)), (ajouts = (Math.imul(ajouts, facteur) + ajout) >>> 0))
      ;((ajout = (Math.imul(ajout, facteur) + ajout) >>> 0), (facteur = Math.imul(facteur, facteur)))
    }
    graine = (Math.imul(graine, facteurs) + ajouts) >>> 0
  }
  return suivant
}

function disque(t, e, n, r, s) {
  ;((t.fillStyle = s), t.beginPath(), t.arc(e, n, r, 0, TAU), t.fill())
}

// Les halos pré-dessinés. Un halo est toujours le même dégradé rond, à la taille et à la teinte près : sur un vrai
// contexte 2D (voir `rapides`), il est peint une fois par teinte dans une image, puis posé à la bonne taille.
// Poser une image coûte bien moins que calculer un dégradé, et il y a plusieurs halos par étoile à chaque image.
// L'image est un dégradé un peu plus fin que celui que le système calcule pour un petit halo : au cœur d'une étoile,
// quelques points diffèrent de la 1.0 d'au plus 6 % de luminosité (tests/parite/formes.test.mjs le borne).
const rapides = new WeakSet()
const halos = new Map()
const RAYON_HALO = 128
function haloDe(teinte) {
  let image = halos.get(teinte)
  if (!image) {
    // Les teintes sont celles des collections et des palettes : quelques dizaines au plus.
    halos.size > 96 && halos.clear()
    image = document.createElement('canvas')
    image.width = image.height = RAYON_HALO * 2
    image.teinte = teinte
    let c = image.getContext('2d'),
      a = c.createRadialGradient(RAYON_HALO, RAYON_HALO, 0, RAYON_HALO, RAYON_HALO, RAYON_HALO)
    ;(a.addColorStop(0, teinte),
      a.addColorStop(0.24, teinte + '88'),
      a.addColorStop(0.58, teinte + '31'),
      a.addColorStop(1, teinte + '00'),
      (c.fillStyle = a),
      c.fillRect(0, 0, RAYON_HALO * 2, RAYON_HALO * 2))
    halos.set(teinte, image)
  }
  return image
}

function lueur(t, e, n, r, s, o = 1, i = 1, l = 0) {
  ;(t.save(), t.translate(e, n), t.rotate(l), t.scale(1, i), (t.globalAlpha *= o))
  // Un halo très aplati (les branches d'un éclat) reste un dégradé : réduire une image à ce point en brouille le trait.
  if (rapides.has(t) && i > 0.3) return (t.drawImage(haloDe(s), -r, -r, r * 2, r * 2), t.restore())
  let a = t.createRadialGradient(0, 0, 0, 0, 0, r)
  ;(a.addColorStop(0, s),
    a.addColorStop(0.24, s + '88'),
    a.addColorStop(0.58, s + '31'),
    a.addColorStop(1, s + '00'),
    (t.fillStyle = a),
    t.fillRect(-r, -r, r * 2, r * 2),
    t.restore())
}

function eclat(t, e, n, r, s) {
  ;(lueur(t, e, n, r, s, 0.68, 0.045), lueur(t, e, n, r * 0.75, s, 0.58, 0.055, Math.PI / 2))
}

// toile : le canvas ; groupes : [{ name, color, notes }] ; liens : [[id, id]] ; r : les réglages (etat.prefs) ;
// retours : { zoom(pourcentage), pick(note), enter(note), rotation } — `rotation` dit si l'Univers tourne à l'ouverture
// (par défaut : le réglage « Rotation à l'ouverture »).
export function creerGalaxie(toile, groupes, liens, r, retours) {
  let o = toile.getContext('2d'),
    fond = document.createElement('canvas'),
    l = fond.getContext('2d'),
    a,
    c,
    u,
    d,
    f,
    h,
    p = 0,
    m = 0,
    y = 1,
    b,
    x,
    v = 0,
    // L'instant de la dernière image animée (null : l'animation repart, voir image).
    S = null,
    A = !1,
    _ = [],
    B = [],
    O = [],
    N = r.shape,
    V = retours.rotation ?? r.automatic,
    // Ce que la forme courante demande au dessin (voir placerNotes).
    plan = null,
    traits = [],
    cadre = 0.64,
    vue = { lacet: 0, tangage: 0 },
    nomsDeGroupes = !1,
    tousLesTitres = !1,
    // Réglages de la 2.3, relus à chaque rafraîchissement (voir lireReglages). Par défaut : le rendu de la 1.0.
    poussiere = r.dust,
    ecartement = 1,
    perspective = 0.28,
    econome = !1,
    fondAnime = !1,
    // Le coût moyen d'une image en rotation, et l'attente entre deux images qu'il impose (voir image).
    cout = null,
    attente = 0,
    // En veille (Lyra au second plan ou masquée) : plus aucune image n'est demandée jusqu'au réveil. Voir veille.
    endormie = !!retours.endormie,
    // La taille à laquelle la toile a été mesurée, pour ne pas tout redessiner quand l'observateur rappelle sans raison.
    mesuree = '',
    // La poussière en pixels : l'image des grains (tampon, et sa vue en entiers pour l'effacer d'un coup) et le
    // calque où elle est posée à chaque dessin. Voir preparerPixels.
    tampon = null,
    noir = null,
    calque = null,
    // Le tampon est attendu mais pas encore créé (la taille vient de changer), et le nombre d'images dessinées depuis.
    tamponAttendu = !1,
    imagesSansTampon = 0,
    ouverture = !0,
    // L'opacité que le pinceau avait gardée du dernier grain, au moment de dessiner le halo de chaque note (voir nebuleuses).
    voiles = [],
    horloge = 0,
    couches = [],
    signature = '',
    // montrer(ids) : les notes à montrer (null : toutes), et le fondu en cours.
    visibles = null,
    filtre = !1,
    fonduEnCours = !1,
    debutDuFondu = null,
    le = [
      [-0.54, -0.22, 0.12],
      [0.19, -0.46, -0.25],
      [0.68, -0.02, 0.08],
      [0.38, 0.41, 0.13],
      [-0.31, 0.45, -0.08],
      [-0.81, 0.15, -0.1],
    ],
    Ce = groupes.flatMap((U) => U.notes),
    z = new Map(Ce.map((U, ae) => [U.id, ae])),
    Y = groupes.map((U) => U.color),
    re = ['#5dffab', '#c2ffdd', '#6bffde', '#38e6ae', '#8fffaf', '#bcffe7', '#4bffa3'],
    se = ['#ff817f', '#fbac63', '#ff93ef', '#ae73ff', '#89b2ff', '#68efff', '#ffcbbf']
  const sansTitre = tr('Sans titre')
  // Un réglage en pourcentage, ramené à un facteur : 100 (ou absent) vaut 1, et multiplier par 1 ne change rien au dessin.
  const facteur = (cle) => (r[cle] ?? 100) / 100
  // L'horloge qui mesure le coût d'un dessin (un essai en donne une fausse).
  const chrono = retours.chrono || (() => performance.now())
  // Un vrai contexte 2D (pas la fausse toile des essais) : halos pré-dessinés et poussière en pixels.
  const vraiContexte = typeof CanvasRenderingContext2D == 'function' && o instanceof CanvasRenderingContext2D

  function lireReglages() {
    ;((N = r.shape),
      (poussiere = r.eco ? 0 : r.dust),
      (ecartement = facteur('spread')),
      (perspective = facteur('depth') * 0.28),
      (econome = !!r.eco),
      (fondAnime = !!r.liveBackdrop && !!r.stars && !r.eco))
    // Tout ce qui oblige à replacer les notes ou à refaire le fond. La vitesse et la fluidité de la rotation n'en font
    // pas partie : elles se lisent à chaque image.
    signature = JSON.stringify({ ...r, speed: 0, fps: 0 })
  }

  // Les plans des formes de la 2.3 déjà calculés pour cette galaxie, par rang de forme.
  const plans = {}

  function placerNotes() {
    ;(groupes.forEach(
      (j, Re) =>
        (j.color =
          r.palette === '\xC9meraude'
            ? re[Re % 7]
            : r.palette === 'Argent'
              ? '#d8deee'
              : r.palette === 'Aurore'
                ? se[Re % 7]
                : Y[Re]),
    ),
      (B = []),
      (O = []),
      (traits = []),
      (plan = null))
    if (N >= 3) {
      // Formes de la 2.3 : les places viennent d'une fonction pure (univers/formes.js).
      // Le plan d'une forme ne dépend que des notes : il est calculé une fois, puis repris (un cran de curseur
      // dans « Personnaliser » repasse par ici).
      plan = plans[N] || (plans[N] = placer(FORMES[N][2], groupes))
      ;((cadre = plan.cadre), (vue = plan.vue), (traits = plan.traits))
      O = plan.amas.map((amas) => ({ x: amas.x, y: amas.y, z: amas.z, g: groupes[amas.groupe], r: amas.halo, nom: amas.nom }))
      let rang = 0
      groupes.forEach((groupe, Re) =>
        groupe.notes.forEach((note) => {
          let point = plan.points[rang++],
            // L'écartement éloigne une note du centre de son amas (ou du centre de la forme, sans amas).
            centre = O[point.amas] || { x: 0, y: 0, z: 0 }
          B.push({
            x: centre.x + (point.x - centre.x) * ecartement,
            y: centre.y + (point.y - centre.y) * ecartement,
            z: centre.z + (point.z - centre.z) * ecartement,
            n: note,
            g: groupe,
            j: point.rang,
            amas: point.amas < 0 ? null : O[point.amas],
            nom: O[point.amas]?.nom ?? groupe.name,
          })
        }),
      )
      let parEtiquette = O.some((amas) => amas.nom)
      ;((nomsDeGroupes = O.length > 0 && (parEtiquette || groupes.length > 1)),
        (tousLesTitres = plan.titres === 'tous' || (groupes.length === 1 && !parEtiquette)))
    } else {
      ;((cadre = N === 1 ? 0.55 : N === 2 ? 0.54 : 0.64), (vue = { lacet: 0, tangage: 0 }))
      ;((nomsDeGroupes = N !== 1 && groupes.length > 1), (tousLesTitres = N === 1 || groupes.length === 1))
      let U = hasardSeme(537),
        ae = groupes.length,
        De = 0,
        rayonSphere = 0.695 * ecartement
      groupes.forEach((j, Re) => {
        let Ke = (Re * TAU) / ae - 2.6,
          $ = ae === 1 ? [0, 0, 0] : ae === 6 ? le[Re] : [0.67 * cos(Ke), 0.42 * sin(Ke), 0.14 * sin(Ke * 2)]
        ;(N === 1 && ($ = [0.73 * cos(Ke), 0.63 * sin(Ke), 0.12 * sin(2 * Ke)]),
          N === 2 && ($ = ae === 1 ? [0, 0, 0] : [0.72 * cos(Ke), 0.5 * sin(Ke), 0.2 * cos(Ke * 3)]))
        let [K, Z, X] = $,
          amas = { x: K, y: Z, z: X, g: j }
        ;(O.push(amas),
          j.notes.forEach((be, ke) => {
            let Oe = ke * 2.4 + Re * 1.35 + 0.46,
              q = (ae === 1 ? 0.83 : ae < 4 ? 0.36 : 0.28) * Math.sqrt(ke / Math.max(1, j.notes.length - 1)) * ecartement,
              ue = {
                x: K + q * cos(Oe),
                y: Z + q * sin(Oe) * 0.72,
                // L'étoile principale reste au centre de son groupe, quel que soit l'écartement.
                z: X + (U() - 0.5) * 0.24 * (ke ? ecartement : 1),
                n: be,
                g: j,
                j: ke,
                amas,
                nom: j.name,
              }
            if (N === 1) {
              let Q = Math.acos(1 - (2 * (De + 0.5)) / Ce.length),
                Ie = De * 2.39996
              ;((ue.x = rayonSphere * sin(Q) * cos(Ie)), (ue.y = rayonSphere * cos(Q)), (ue.z = rayonSphere * sin(Q) * sin(Ie)))
            }
            ;(N === 2 && ((ue.y *= 1.1), (ue.z *= 1.7)), B.push(ue), De++)
          }))
      })
    }
    // Chaque étoile porte son opacité (1 : visible, 0 : masquée par montrer) et celle vers laquelle elle va.
    for (let etoile of B) etoile.a = etoile.cible = !visibles || visibles.has(etoile.n.id) ? 1 : 0
    ;((filtre = B.some((etoile) => !etoile.cible)), (fonduEnCours = !1))
  }

  function projeter(U) {
    let ae = U.x * cos(m) - U.z * sin(m),
      De = U.x * sin(m) + U.z * cos(m),
      j = U.y * cos(p) - De * sin(p),
      // Le plancher évite qu'un point très proche de l'œil parte à l'infini quand la profondeur est poussée.
      Re = 1 / Math.max(0.3, 1 - (De * cos(p) + U.y * sin(p)) * perspective)
    return [f + u * ae * Re * y, h + u * j * Re * y, Re]
  }

  // Le fond (ciel, étoiles lointaines, nébuleuse de la galaxie) est peint une fois dans `fond` ; la poussière
  // en 3D est tirée ici aussi, puis projetée à chaque image.
  function peindreFond() {
    ;(peindreCiel(), preparerPixels())
  }

  // La poussière en pixels. Sur un vrai contexte 2D, tous les grains d'une image (poussière de la forme, nébuleuses
  // des notes) sont posés dans un tampon noir, que l'on recopie d'un coup sur le fond en mode « lighter » : ils
  // s'ajoutent à la lumière déjà là, comme le faisait fillRect, et l'image est la même.
  // Le tampon n'est créé qu'une fois par taille de toile : un réglage changé ou un redessin le gardent. Quand la
  // taille change (fenêtre redimensionnée), on attend qu'elle se pose : huit images de suite à la même taille,
  // dessinées par fillRect en attendant. Sinon chaque taille traversée laisserait un tampon de plusieurs Mo à jeter.
  function preparerPixels() {
    let largeur = toile.width,
      hauteur = toile.height,
      premiere = ouverture
    ouverture = !1
    if (!vraiContexte || !poussiere || !largeur || !hauteur || largeur * hauteur > PIXELS_MAX) return void ((tampon = noir = null), (tamponAttendu = !1))
    for (let grain of _) grain.c = rvb(grain.color)
    if (tampon && tampon.width === largeur && tampon.height === hauteur) return
    ;((tampon = noir = null), (tamponAttendu = !0), (imagesSansTampon = 0))
    // À l'ouverture de l'Univers, pas d'attente : le tampon est créé, ou repris de l'Univers précédent.
    premiere && creerTampon()
  }

  function creerTampon() {
    let largeur = toile.width,
      hauteur = toile.height
    tamponAttendu = !1
    try {
      if (reserve && reserve.tampon.width === largeur && reserve.tampon.height === hauteur) ({ tampon, calque } = reserve)
      else {
        // Le calque est gardé d'une taille à l'autre : le redimensionner libère aussitôt son ancienne image.
        calque ||= reserve?.calque || document.createElement('canvas')
        ;((calque.width = largeur), (calque.height = hauteur))
        tampon = calque.getContext('2d').createImageData(largeur, hauteur)
      }
      noir = new Uint32Array(tampon.data.buffer)
    } catch {
      tampon = noir = null
    }
    ;(clearTimeout(oubli), (reserve = null))
  }

  function peindreCiel() {
    let U = r.palette === '\xC9meraude',
      ae = r.palette === 'Argent',
      De = r.palette === 'Aurore',
      j = hasardSeme(39280),
      Re = () => j() + j() + j() - 1.5
    ;((fond.width = toile.width),
      (fond.height = toile.height),
      l.scale(d, d),
      (l.fillStyle = U ? '#050a0b' : ae ? '#07080a' : '#070811'),
      l.fillRect(0, 0, a, c),
      lueur(l, f, h, u * 1.43, U ? '#053023' : ae ? '#252529' : '#1b1842', 0.66, 0.82),
      (l.globalCompositeOperation = 'lighter'))
    // Fond animé : les étoiles lointaines sont peintes sur trois couches à part, que chaque image décale et fait scintiller.
    couches = fondAnime
      ? COUCHES.map((rythme, k) => {
          let calque = couches[k]?.calque || document.createElement('canvas'),
            contexte = calque.getContext('2d')
          ;((calque.width = toile.width), (calque.height = toile.height), contexte.scale(d, d), (contexte.globalCompositeOperation = 'lighter'))
          return { ...rythme, calque, contexte }
        })
      : []
    if (r.stars)
      for (let K = 0; K < (a * c) / 410; K++) {
        let Z = j() * a,
          X = j() * c,
          be = j() ** 8,
          ciel = fondAnime ? couches[K % 3].contexte : l
        ;((ciel.globalAlpha = 0.12 + j() * 0.52),
          disque(ciel, Z, X, 0.26 + be * 0.72, K % 4 ? '#cdd7ff' : '#9896ff'),
          be > 0.945 && (lueur(ciel, Z, X, 6, '#838fff', 0.45), K % 5 === 0 && eclat(ciel, Z, X, 7, '#cacfef')))
      }
    if (((l.globalAlpha = 1), (_ = []), !poussiere)) return
    let Ke = poussiere / 100
    if (N === 0) {
      ;(l.save(),
        l.translate(f, h),
        l.rotate(-0.255),
        l.scale(u, u * 0.54),
        lueur(l, 0, 0, 1.15, U ? '#146737' : ae ? '#495056' : '#343492', Ke * 0.52))
      for (let K = 0; K < 2; K++)
        for (let Z = 0; Z < 130; Z++) {
          let X = Z / 130,
            be = X * 4.85 + K * Math.PI - 0.03,
            ke = 0.04 + X * 1.11,
            Oe = ke * cos(be),
            q = ke * sin(be)
          lueur(
            l,
            Oe,
            q,
            0.07 + 0.22 * ke,
            U ? '#17bc6a' : ae ? '#8891a2' : De ? (K ? '#f844a4' : '#315ce0') : K ? '#5353e8' : '#743dde',
            0.058 * Ke * (1 - X ** 3),
            0.65,
            be + 1,
          )
        }
      for (let K = 0; K < 90; K++) {
        let Z = K % 2,
          X = 0.62 + j() * 0.62
        ;(l.beginPath(),
          l.ellipse(0, 0, X, X * (0.47 + j() * 0.6), j() * 0.52 - 0.22, j() * TAU, TAU + j() * TAU),
          (l.lineWidth = 85e-5),
          (l.strokeStyle = U ? '#53ffa7' : ae ? '#ddddee' : Z ? '#6c70ff' : '#c3a3ff'),
          (l.globalAlpha = j() * 0.115 * Ke),
          l.stroke())
      }
      l.restore()
    }
    _ = []
    let $ = U
      ? re
      : ae
        ? Array(7).fill('#d4dbeb')
        : De
          ? se
          : ['#bdadff', '#938dff', '#7478fa', '#eadfff', '#608eff', '#e8c1ff', '#ad94fb']
    if (plan) {
      // Formes de la 2.3 : chaque forme sait où poser sa poussière. Une forme sans amas s'écarte tout entière.
      let large = O.length ? 1 : ecartement
      for (let K = 0; K < Math.floor(Ke * 42e3); K++) {
        let grain = plan.poussiere(j)
        _.push({
          x: grain.x * large,
          y: grain.y * large,
          z: grain.z * large,
          color: grain.groupe < 0 ? $[K % 7] : groupes[grain.groupe].color,
          r: (0.25 + j() ** 6 * 0.84) * (grain.t ?? 1),
          o: Math.min(1, (0.1 + 0.77 * j() ** 2) * 0.88 * grain.o),
        })
      }
      return
    }
    for (let K = 0; K < Math.floor(Ke * 42e3); K++) {
      let Z = j() ** 1.25,
        X = Z * 4.85 + (K % 2) * Math.PI + Re() * (0.65 + Z * 0.21),
        be = 0.026 + Z * 1.06 + Re() * (0.05 + Z * 0.15)
      K % 4 === 0 && (X = j() * TAU)
      let ke = cos(X) * be,
        Oe = sin(X) * be * 0.54,
        q = Re() * (0.085 + 0.15 * Z),
        ue = { x: ke * 0.968 + Oe * 0.252, y: Oe * 0.968 - ke * 0.252, z: q },
        Q = $[K % 7]
      if (N === 1) {
        let Ie = j() * 2 - 1,
          Pe = Math.sqrt(1 - Ie * Ie),
          At = (0.694 + Re() * 0.045) * ecartement
        ;((ue = { x: cos(X) * Pe * At, y: Ie * At, z: sin(X) * Pe * At }), (Q = groupes[K % groupes.length]?.color || Q))
      }
      if (N === 2) {
        let Ie = O[K % O.length]
        if (!Ie) break
        ;((ue = { x: Ie.x + Re() * 0.23, y: Ie.y + Re() * 0.18, z: Ie.z + Re() * 0.18 }), (Q = Ie.g.color))
      }
      _.push({
        ...ue,
        color: Q,
        r: 0.25 + j() ** 6 * 0.84,
        o: (0.1 + 0.77 * j() ** 2) * (N ? 0.88 : 1 - 0.68 * Z ** 3),
      })
    }
  }

  // La poussière de la forme, posée dans le tampon : la même projection et la même taille que par fillRect.
  function poussiereEnPixels(U) {
    let pixels = tampon.data,
      largeur = toile.width,
      hauteur = toile.height,
      cm = cos(m),
      sm = sin(m),
      cp = cos(p),
      sp = sin(p),
      gros = Math.min(2.6, Math.max(1, U / 375))
    for (let $ of _) {
      let ae = $.x * cm - $.z * sm,
        De = $.x * sm + $.z * cm,
        j = $.y * cp - De * sp,
        Re = 1 / Math.max(0.3, 1 - (De * cp + $.y * sp) * perspective),
        K = f + u * ae * Re * y,
        Z = h + u * j * Re * y
      if (K < 0 || K > a || Z < 0 || Z > c) continue
      let be = $.r * Re * gros
      poserGrain(pixels, largeur, hauteur, K * d, Z * d, be * d, $.c[0], $.c[1], $.c[2], $.o)
    }
  }

  // La nébuleuse de chaque note : un halo et un semis de grains, tirés d'une suite toujours identique.
  // Par fillRect, halos et semis se dessinent ensemble. En pixels, le semis est posé d'abord (dans le tampon),
  // les halos sont dessinés ensuite : tout s'additionne, l'ordre ne change pas l'image.
  // Une particularité de la 1.0 est gardée : le pinceau garde l'opacité du dernier grain d'une note, et le halo de
  // la note suivante en est atténué d'autant. En pixels, cette opacité est notée au passage du semis (voiles).
  function nebuleuses(ae, U, halos, semis) {
    let $ = hasardSautable(718),
      K = poussiere / 100,
      Z = N === 2 ? 1.4 : 1,
      pixels = tampon?.data,
      largeur = toile.width,
      hauteur = toile.height,
      voile = 1
    halos && o.save()
    for (let X = 0; X < ae.length; X++) {
      let [be, ke, Oe] = ae[X],
        q = B[X].g.color,
        ue = !B[X].j,
        Q = (ue ? 0.158 : 0.068) * Z * U * Oe
      if (be < -Q || be > a + Q || ke < -Q || ke > c + Q) continue
      let Ie = (ue ? 850 : 155) * K * Math.min(1, 80 / B.length),
        Pe = X * 12,
        opacite = filtre ? B[X].a : 1
      if (!opacite) {
        semis && $.sauter(4 * Math.ceil(Ie))
        continue
      }
      halos && (pixels && (o.globalAlpha = voiles[X]), lueur(o, be, ke, Q, q, (ue ? 0.31 : 0.21) * K * opacite, 0.65, -0.4))
      if (!semis) continue
      let teinte = pixels && rvb(q)
      pixels ? (voiles[X] = voile) : (o.fillStyle = q)
      for (let At = 0; At < Ie; At++) {
        let po = $() ** 1.45 * Q,
          Wt = $() * TAU,
          mo = po * cos(Wt),
          ps = po * sin(Wt) * 0.56,
          zi = $() ** 5,
          alpha = (0.22 + $() * 0.68) * opacite,
          ms = (0.45 + zi * 1.36) * Math.sqrt(y),
          gx = be + mo * cos(Pe) - ps * sin(Pe),
          gy = ke + ps * cos(Pe) + mo * sin(Pe)
        if (pixels) (poserGrain(pixels, largeur, hauteur, gx * d, gy * d, ms * d, teinte[0], teinte[1], teinte[2], alpha), (voile = alpha))
        else ((o.globalAlpha = alpha), o.fillRect(gx, gy, ms, ms))
      }
    }
    halos && o.restore()
  }

  function dessiner() {
    tamponAttendu && ++imagesSansTampon >= 8 && creerTampon()
    let U = u * y,
      ae = B.map(projeter),
      semis = poussiere && N !== 1 && B.length
    ;((o.globalAlpha = 1),
      (o.globalCompositeOperation = 'source-over'),
      o.drawImage(fond, 0, 0, a, c),
      (o.globalCompositeOperation = 'lighter'))
    if (tampon) {
      // Le tampon repart du noir (opaque : il n'ajoute rien), reçoit tous les grains, et s'ajoute d'un coup au fond.
      ;(noir.fill(0xff000000), poussiereEnPixels(U), semis && nebuleuses(ae, U, !1, !0))
      ;(calque.getContext('2d').putImageData(tampon, 0, 0), o.drawImage(calque, 0, 0, a, c))
    }
    // Fond animé : chaque couche d'étoiles dérive lentement (elle reboucle d'un bord à l'autre) et bat à son rythme.
    for (let couche of couches) {
      let secondes = horloge / 1e3,
        decalage = (((secondes * couche.derive + m * 14 * couche.derive) % a) + a) % a
      ;((o.globalAlpha = 0.74 + 0.26 * sin(secondes * couche.battement + couche.phase)),
        o.drawImage(couche.calque, decalage, 0, a, c),
        o.drawImage(couche.calque, decalage - a, 0, a, c))
    }
    couches.length && (o.globalAlpha = 1)
    // Les réglages de la 2.3 qui ne changent que le trait : relus à chaque image, ils valent 1 par défaut.
    let halo = facteur('glow'),
      taille = facteur('starSize'),
      epaisseur = facteur('linkWidth')
    if (poussiere) {
      for (let $ of tampon ? [] : _) {
        let [K, Z, X] = projeter($)
        if (K < 0 || K > a || Z < 0 || Z > c) continue
        let be = $.r * X * Math.min(2.6, Math.max(1, U / 375))
        ;((o.globalAlpha = $.o), (o.fillStyle = $.color), o.fillRect(K, Z, be, be))
      }
      if (((o.globalAlpha = 1), N === 0)) {
        let $ = poussiere / 100
        for (let [K, Z, X] of [
          [0.38, '#8062fb', 0.38],
          [0.22, '#a177fb', 0.5],
          [0.12, '#ffc6ee', 0.58],
          [0.056, '#fff6ed', 0.91],
          [0.023, '#fffaef', 1],
        ])
          lueur(
            o,
            f,
            h,
            U * K,
            r.palette === '\xC9meraude' && K > 0.05 ? '#32ff8a' : r.palette === 'Argent' ? '#aab0be' : Z,
            $ * X,
            0.64,
            -0.25,
          )
        eclat(o, f, h, 0.125 * U, '#ffeaff')
      }
    }
    semis && nebuleuses(ae, U, !0, !tampon)
    // Le halo de chaque amas, tant qu'une de ses notes est visible.
    let opaciteAmas = filtre ? new Map() : null
    if (filtre) for (let $ of B) $.amas && opaciteAmas.set($.amas, Math.max(opaciteAmas.get($.amas) || 0, $.a))
    for (let $ = 0; $ < O.length; $++) {
      let K = O[$],
        [Z, X] = projeter(K),
        opacite = filtre ? opaciteAmas.get(K) || 0 : 1
      N !== 1 && poussiere && opacite && lueur(o, Z, X, (K.r ?? 0.35) * U, K.g.color, ((0.24 * poussiere) / 85) * opacite, 0.72, -0.4)
    }
    let De = new Set()
    // La figure de la forme (barreaux de l'hélice, tracé des constellations) : des traits fins, sous les liens.
    let trait = plan?.trait || { opacite: 0.5, epaisseur: 1 }
    for (let [debut, fin] of traits) {
      let opacite = filtre ? Math.min(B[debut].a, B[fin].a) : 1
      if (!opacite) continue
      let [ke, Oe] = ae[debut],
        [q, ue] = ae[fin],
        encre = trait.couleur
      if (!encre) {
        encre = o.createLinearGradient(ke, Oe, q, ue)
        ;(encre.addColorStop(0, B[debut].g.color), encre.addColorStop(1, B[fin].g.color))
      }
      ;((o.globalAlpha = trait.opacite * (x ? 0.35 : 1) * opacite),
        (o.strokeStyle = encre),
        (o.lineWidth = trait.epaisseur * epaisseur),
        o.beginPath(),
        o.moveTo(ke, Oe),
        o.lineTo(q, ue),
        o.stroke())
    }
    // Une forme peut estomper les liens entre notes pour laisser lire sa figure (constellations) ; sinon ce facteur vaut 1.
    let estompe = plan?.liens ?? 1
    ;(liens.forEach(([$, K], Z) => {
      let X = z.get($),
        be = z.get(K)
      if (X == null || be == null || !r.lines) return
      let opacite = filtre ? Math.min(B[X].a, B[be].a) : 1
      if (!opacite) return
      let [ke, Oe] = ae[X],
        [q, ue] = ae[be],
        Q = x && (B[X] === x || B[be] === x)
      Q && (De.add(B[X]), De.add(B[be]))
      let Ie = o.createLinearGradient(ke, Oe, q, ue)
      ;(Ie.addColorStop(0, B[X].g.color),
        Ie.addColorStop(1, B[be].g.color),
        (o.globalAlpha = (Q ? 1 : x ? 0.095 : r.lines * 0.0062 * estompe) * opacite),
        (o.strokeStyle = Ie),
        (o.lineWidth = (Q ? 1.65 : 0.85) * epaisseur),
        o.beginPath(),
        o.moveTo(ke, Oe))
      let Pe = N === 2 ? 0 : ((Z % 5) - 2) * 0.08
      ;(o.quadraticCurveTo((ke + q) / 2 + (ue - Oe) * Pe, (Oe + ue) / 2 - (q - ke) * Pe, q, ue), o.stroke())
    }),
      B.forEach(($, K) => {
        let [Z, X, be] = ae[K],
          ke = $.g.color,
          Oe = !$.j,
          q = x === $
        ;(($.px = Z), ($.py = X))
        if (filtre && !$.a) return
        let ue = (Oe ? 6.5 : 3.2 + (K % 4) * 0.52) * Math.min(1.6, Math.sqrt(y)) * be * (q ? 1.35 : 1) * taille
        ;((o.globalAlpha = (x && !q && !De.has($) ? 0.4 : 1) * $.a),
          halo && (lueur(o, Z, X, ue * 6 * halo, ke, 0.6), lueur(o, Z, X, ue * 2.8 * halo, ke, 0.93)),
          disque(o, Z, X, ue, ke),
          disque(o, Z, X, ue * 0.62, '#fffaff'),
          (Oe || q) &&
            (halo && eclat(o, Z, X, ue * 4 * halo, ke),
            o.beginPath(),
            o.arc(Z, X, ue + 5, 0, TAU),
            (o.strokeStyle = ke + 'ad'),
            (o.lineWidth = 1),
            o.stroke()))
      }),
      (o.globalAlpha = 1),
      (o.globalCompositeOperation = 'source-over'))
    let j = []
    function Re($, K, Z, X, be, ke) {
      let Oe = be ? 14 : 12
      ;((o.font = (be ? 600 : 450) + ' ' + Oe + 'px Inter, sans-serif'), (o.textAlign = 'center'))
      let q = o.measureText(Z).width + 14,
        ue = Oe + 10
      ;(!ke &&
        ($ < q / 2 ||
          $ > a - q / 2 ||
          K < 80 ||
          K > c - 76 ||
          j.some(([Q, Ie, Pe, At]) => Math.abs(Q - $) < (Pe + q) / 2 && Math.abs(Ie - K) < (At + ue) / 2))) ||
        (($ = Math.max(q / 2 + 6, Math.min(a - q / 2 - 6, $))),
        j.push([$, K, q, ue]),
        o.save(),
        (o.shadowColor = '#030410'),
        (o.shadowBlur = 6),
        ke && ((o.fillStyle = '#19192ef5'), o.beginPath(), o.rect($ - q / 2, K - ue / 2, q, ue), o.fill()),
        (o.lineWidth = 3.1),
        (o.lineJoin = 'round'),
        (o.strokeStyle = '#09091cbd'),
        o.strokeText(Z, $, K + Oe * 0.34),
        (o.fillStyle = X),
        o.fillText(Z, $, K + Oe * 0.34),
        o.restore())
    }
    let Ke = ($) => ($.length > 30 ? $.slice(0, 29) + '…' : $)
    if ((x && Re(x.px, x.py - 27, Ke(x.n.title || sansTitre), '#fff', !0, !0), r.labels)) {
      // Le nom d'un amas est porté par son étoile principale ; si elle est masquée, par sa première note visible.
      let porteNom = ($) => !$.j
      if (filtre) {
        let premieres = new Map()
        for (let $ of B) $.amas && $.cible && !premieres.has($.amas) && premieres.set($.amas, $)
        porteNom = ($) => premieres.get($.amas) === $
      }
      if (nomsDeGroupes) for (let $ of B) porteNom($) && $ !== x && Re($.px, $.py - 26, Ke($.nom), '#ffffff', !0)
      for (let $ of B)
        $ !== x &&
          $.cible &&
          (!x || De.has($)) &&
          (tousLesTitres || $.j === 1 || $.j === 3 || y > 1.3 || x) &&
          Re($.px, $.py + 19, Ke($.n.title || sansTitre), '#d1d1e6', !1)
    }
  }

  function mesurer() {
    ;((mesuree = tailleDeLaToile()),
      (a = toile.clientWidth),
      (c = toile.clientHeight),
      (d = Math.min(2, devicePixelRatio || 1)),
      (u = Math.min(a * 0.431, (c - 92) * cadre)),
      (f = a * 0.5),
      (h = c * 0.495),
      (toile.width = a * d),
      (toile.height = c * d),
      o.setTransform(d, 0, 0, d, 0, 0),
      vraiContexte && rapides.add(o),
      // Le dessin a changé (taille, réglages) : son coût se mesure à nouveau.
      (cout = null),
      (attente = 0),
      peindreFond(),
      dessiner())
  }

  // L'étoile visible la plus proche du pointeur, à moins de 17 points.
  let etoileSous = (U) =>
    B.reduce(
      (ae, De) => {
        let j = Math.hypot(U.offsetX - De.px, U.offsetY - De.py)
        return De.cible && j < ae.d ? { d: j, v: De } : ae
      },
      { d: 17 },
    ).v
  ;((toile.onpointerdown = (U) => {
    ;((b = [U.clientX, U.clientY, m, p]), (A = !1), toile.setPointerCapture(U.pointerId))
  }),
    (toile.onpointermove = (U) => {
      if (b) {
        let De = U.clientX - b[0],
          j = U.clientY - b[1]
        if (!A && Math.hypot(De, j) < 4) return
        ;((A = !0), (m = b[2] + De * 0.004), (p = b[3] - j * 0.004), (x = null), dessiner())
        return
      }
      let ae = etoileSous(U)
      ae !== x && ((x = ae), (toile.style.cursor = ae ? 'pointer' : 'grab'), dessiner())
    }),
    (toile.onpointerleave = () => {
      ;((x = null), dessiner())
    }),
    (toile.onpointerup = (U) => {
      if (((b = null), !A)) {
        let ae = etoileSous(U)
        retours.pick(ae?.n)
      }
    }),
    (toile.onpointercancel = () => {
      b = null
    }),
    // Double-clic sur une étoile : entrer dans sa collection (ou son projet).
    (toile.ondblclick = (U) => {
      let ae = etoileSous(U)
      ae && retours.enter?.(ae.n)
    }))
  function zoomer(U) {
    ;((y = Math.max(0.48, Math.min(3.8, U))), retours.zoom(Math.round(100 * y)), dessiner())
  }
  toile.onwheel = (U) => {
    ;(U.preventDefault(), zoomer(y * Math.exp(-U.deltaY * 0.0025)))
  }

  // Le fondu de montrer : chaque étoile va de son opacité de départ à sa cible. Rend faux quand il est fini.
  function avancerFondu(instant) {
    debutDuFondu ??= instant
    let avance = Math.min(1, (instant - debutDuFondu) / FONDU),
      douce = avance * (2 - avance)
    for (let etoile of B) etoile.a = etoile.depart + (etoile.cible - etoile.depart) * douce
    if (avance < 1) return !0
    ;((fonduEnCours = !1), (filtre = B.some((etoile) => !etoile.cible)))
    return !1
  }

  // Une image. La rotation automatique avance du temps écoulé depuis l'image précédente, à chaque rafraîchissement
  // de l'écran ; le fond animé seul et le mode économie d'énergie gardent une cadence lente ; un fondu avance à chaque image.
  function image(instant) {
    v = 0
    let fondu = fonduEnCours
    fondu && avancerFondu(instant)
    if (V || fondAnime || fonduEnCours) v = requestAnimationFrame(image)
    let due = !1,
      tourne = V && !x
    // Rien ne bouge pendant un glisser, sous une fenêtre de l'app (`repos` : réglages, recherche…) ni fenêtre masquée.
    if ((V || fondAnime) && !(b || (x && !fondAnime) || document.hidden || retours.repos?.())) {
      // Première image après un arrêt : l'horloge repart d'ici, rien ne bouge encore.
      if (S == null) S = instant
      else {
        let ecoule = instant - S
        if (ecoule >= (econome ? CADENCE_ECONOME : tourne ? Math.max(attente, r.fps === 30 ? PLANCHER_LEGER : PLANCHER) : CADENCE)) {
          ;((due = !0), (S = instant), (horloge = instant))
          if (tourne) {
            // L'hélice tourne sur elle-même (autour de l'axe horizontal), les autres formes autour de l'axe vertical.
            let pas = PAS * (r.speed ?? 1) * (Math.min(ecoule, RATTRAPAGE) / PERIODE)
            vue.axe === 'x' ? (p += pas) : (m += pas)
          }
        }
      }
    } else S = null
    if (due && tourne && !econome) {
      // Garde-fou : le coût moyen d'une image décide du rythme (voir LOURD). La vitesse, elle, ne change pas.
      let debut = chrono()
      dessiner()
      let duree = chrono() - debut
      cout = cout == null ? duree : cout * 0.9 + duree * 0.1
      attente =
        cout > TRES_LOURD[0] || (attente >= TRES_LOURD[2] && cout > TRES_LOURD[1])
          ? Math.max(TRES_LOURD[2], 3 * cout)
          : cout > LOURD[0] || (attente >= LOURD[2] && cout > LOURD[1])
            ? LOURD[2]
            : 0
    } else (due || fondu) && dessiner()
  }
  function lancer() {
    endormie || (v ||= requestAnimationFrame(image))
  }
  const tailleDeLaToile = () => toile.clientWidth + 'x' + toile.clientHeight + '@' + Math.min(2, devicePixelRatio || 1)
  function arreter() {
    ;(cancelAnimationFrame(v), (v = 0))
  }

  // L'observateur rappelle une fois dès qu'on l'installe, à la taille déjà mesurée : rien à refaire dans ce cas.
  let observateur = new ResizeObserver(() => tailleDeLaToile() === mesuree || mesurer())
  return (
    lireReglages(),
    placerNotes(),
    (p = vue.tangage),
    (m = vue.lacet),
    mesurer(),
    observateur.observe(toile),
    (V || fondAnime) && lancer(),
    {
      dispose() {
        ;(observateur.disconnect(), arreter())
        // Le tampon est rendu : l'Univers suivant le reprend s'il s'ouvre aussitôt à la même taille.
        if (tampon) {
          ;((reserve = { tampon, calque }), (tampon = noir = calque = null), (tamponAttendu = !1))
          ;(clearTimeout(oubli), (oubli = setTimeout(() => (reserve = null), 3000)))
        }
      },
      reset() {
        ;((p = vue.tangage), (m = vue.lacet), zoomer(1))
      },
      scale: (U) => zoomer(y * U),
      // Les réglages ont changé. Si seule la vitesse de rotation a bougé, rien n'est à redessiner : elle se lit à chaque image.
      refresh() {
        let avant = signature,
          forme = N
        lireReglages()
        if (signature === avant) return
        placerNotes()
        N !== forme && ((p = vue.tangage), (m = vue.lacet))
        mesurer()
        V || fondAnime || fonduEnCours ? lancer() : arreter()
      },
      // Lyra passe au second plan ou est masquée (oui), ou revient (non) : en veille, l'Univers ne dessine plus et
      // ne demande plus d'image ; au réveil, la rotation reprend où elle en était si elle était en marche.
      veille(oui) {
        endormie = !!oui
        endormie ? arreter() : (V || fondAnime || fonduEnCours) && ((S = null), lancer())
      },
      play() {
        return ((V = !V), (S = null), V || fondAnime || fonduEnCours ? lancer() : arreter(), V)
      },
      // Ne montre que les notes dont l'identifiant est dans `ids` (un Set), ou toutes si `ids` est null.
      // Les autres ne sont ni dessinées ni cliquables, leurs liens non plus. Les positions ne changent pas.
      montrer(ids) {
        visibles = ids ? new Set(ids) : null
        let change = !1
        for (let etoile of B) {
          let cible = !visibles || visibles.has(etoile.n.id) ? 1 : 0
          ;((change ||= cible !== etoile.cible), (etoile.cible = cible), (etoile.depart = etoile.a))
        }
        if (!change) return
        x && !x.cible && ((x = null), (toile.style.cursor = 'grab'))
        ;((filtre = !0), (fonduEnCours = !0), (debutDuFondu = null), lancer())
      },
      // Où sont les étoiles à l'écran (après le dernier dessin) : [{ id, x, y, visible }].
      etoiles: () => B.map((etoile) => ({ id: etoile.n.id, x: etoile.px, y: etoile.py, visible: !!etoile.cible })),
    }
  )
}
