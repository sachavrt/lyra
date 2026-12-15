// Les formes ajoutées par la 2.3 : cerveau, arbre, archipel, double hélice, constellations.
// Des fonctions pures : elles reçoivent les groupes de l'Univers et rendent la place de chaque note en 3D.
// Le moteur (galaxie.js) dessine ensuite ces points comme ceux des formes de la 1.0. Rien ici ne touche à l'écran.
//
// Repère : x vers la droite, y vers le bas, z vers l'œil. Une forme tient dans |x| ≤ 1, |y| ≤ 0,8, |z| ≤ 1.
//
// Entrée  : groupes = [{ notes: [{ id, tags?, created?, edited? }] }]  (collections puis projets, dans l'ordre de l'Univers)
// Sortie  : {
//   points    : [{ x, y, z, rang, amas }]   une entrée par note, dans l'ordre de groupes.flatMap(g => g.notes)
//                 rang : 0 pour l'étoile principale de son amas ; amas : index dans `amas`, ou -1 (étoile isolée)
//   amas      : [{ x, y, z, groupe, halo, nom? }]   le centre de chaque regroupement ; `groupe` donne sa couleur,
//                 `nom` remplace le nom du groupe (constellations : l'étiquette)
//   traits    : [[i, j], …]   les segments de la figure, entre deux points
//   trait     : { opacite, epaisseur, couleur? }   comment tracer la figure (sans couleur : celles des deux étoiles)
//   liens     : de 0 à 1, pour estomper les liens entre notes quand la figure doit rester lisible (absent : 1)
//   poussiere : (hasard) => { x, y, z, groupe, o, t? }   un grain de poussière (groupe -1 : couleur de la palette ;
//                 o : opacité, de 0 à 2 (au-delà de 1 : un grain de l'ossature, que le hasard n'éteint presque jamais) ;
//                 t : taille, de 1 à 3, plus de 1 pour les grains qui dessinent l'ossature de la forme)
//   cadre     : la part de la hauteur de l'écran que vaut une unité (0,64 pour la galaxie de la 1.0)
//   vue       : { lacet, tangage, axe? }   l'angle sous lequel la forme se présente ; axe 'x' : la rotation
//                 automatique tourne autour de l'axe horizontal (l'hélice tourne sur elle-même)
//   titres    : 'tous' quand chaque note peut montrer son titre (formes sans amas), sinon 'quelques'
// }

const TAU = 2 * Math.PI
const ANGLE_D_OR = 2.399963229728653
const { cos, sin, sqrt, cbrt, min, max, abs, hypot, floor, ceil, round } = Math

// Le hasard du moteur : une suite toujours identique pour une même graine.
export function hasardSeme(graine) {
  return () => (graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0) / 4294967296
}

const borner = (v, bas, haut) => max(bas, min(haut, v))
const frac = (v) => v - floor(v)
// Un nombre entre 0 et 1 attaché à un entier : toujours le même, sans suite à dérouler.
const tirage = (n) => {
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  n ^= n >>> 13
  n = Math.imul(n, 0xc2b2ae35)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
// Une cloche centrée sur zéro (la même que celle de la poussière de la 1.0).
const cloche = (hasard) => hasard() + hasard() + hasard() - 1.5

// Le groupe de chaque note et le rang de la première note de chaque groupe.
function recenser(groupes) {
  const groupeDe = []
  const debuts = []
  groupes.forEach((groupe, g) => {
    debuts.push(groupeDe.length)
    for (let k = 0; k < groupe.notes.length; k++) groupeDe.push(g)
  })
  return { groupeDe, debuts, total: groupeDe.length }
}

// Range des disques sans qu'ils se touchent : le plus grand au centre, les autres au premier endroit libre
// le long d'une spirale. Puis le tout est recentré et mis à l'échelle pour tenir dans largeur × hauteur.
function ranger(rayons, { etirement, marge, largeur, hauteur, rayonMax }) {
  const ordre = rayons.map((r, i) => i).sort((a, b) => rayons[b] - rayons[a] || a - b)
  const poses = []
  // Une grille range les disques déjà posés : un candidat ne se compare qu'à ses voisins, pas à tous (des milliers
  // de notes sans étiquette font autant de disques). Deux disques ne peuvent se gêner qu'à moins de `cote` l'un de
  // l'autre, donc dans des cases voisines. Le résultat est le même qu'en les comparant tous.
  const cote = 2 * rayons.reduce((plusGrand, r) => (r > plusGrand ? r : plusGrand), 0) + marge || 1
  const cases = new Map()
  const caseDe = (v) => Math.floor(v / cote)
  const libre = (x, y, r) => {
    const cx = caseDe(x),
      cy = caseDe(y)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const o of cases.get(cx + dx + ':' + (cy + dy)) || []) if (hypot(x - o.x, y - o.y) < r + o.r + marge) return !1
    return !0
  }
  for (const i of ordre) {
    for (let pas = 0; ; pas++) {
      const angle = pas * 0.27 + i * 1.7
      const x = 0.0045 * pas * cos(angle) * etirement
      const y = 0.0045 * pas * sin(angle)
      if (libre(x, y, rayons[i])) {
        const pose = { i, x, y, r: rayons[i] }
        poses.push(pose)
        const cle = caseDe(x) + ':' + caseDe(y)
        cases.has(cle) ? cases.get(cle).push(pose) : cases.set(cle, [pose])
        break
      }
    }
  }
  if (!poses.length) return []
  const gauche = min(...poses.map((p) => p.x - p.r))
  const droite = max(...poses.map((p) => p.x + p.r))
  const haut = min(...poses.map((p) => p.y - p.r))
  const bas = max(...poses.map((p) => p.y + p.r))
  const echelle = min((2 * largeur) / (droite - gauche), (2 * hauteur) / (bas - haut), rayonMax / max(...rayons))
  const rendu = []
  for (const p of poses)
    rendu[p.i] = { x: (p.x - (gauche + droite) / 2) * echelle, y: (p.y - (haut + bas) / 2) * echelle, r: p.r * echelle }
  return rendu
}

// ---------------------------------------------------------------------------------------------------------
// Cerveau : deux hémisphères séparés par un sillon, le cervelet et le tronc cérébral dessous.
// Chaque collection occupe une région (un lobe) : une part du profil, sur les deux hémisphères.

// Le profil du cerveau vu de côté, le front à droite : rayon tous les 15°, de l'avant vers le haut puis l'arrière.
// L'encoche à 330° est le départ de la scissure qui sépare le lobe temporal (dessous) du lobe frontal.
const PROFIL = [0.86, 0.88, 0.87, 0.82, 0.75, 0.69, 0.66, 0.68, 0.73, 0.8, 0.86, 0.89, 0.88, 0.8, 0.67, 0.54, 0.44, 0.39, 0.38, 0.42, 0.52, 0.63, 0.57, 0.76]
// Les sillons qui se lisent de côté, tracés à la main dans le profil (avant, haut). Les deux premiers sont les grands :
// la scissure latérale (de l'encoche vers l'arrière) et le sillon central (du sommet vers le bas).
const SILLONS = [
  [[0.5, -0.27], [0.24, -0.12], [-0.06, -0.02], [-0.34, 0.1]],
  [[-0.06, 0.67], [0.03, 0.47], [-0.03, 0.27], [0.04, 0.1]],
  [[0.66, 0.34], [0.42, 0.45], [0.16, 0.44]],
  [[0.68, 0.02], [0.46, 0.1], [0.3, 0.26]],
  [[-0.26, 0.66], [-0.2, 0.44], [-0.27, 0.24]],
  [[0.36, -0.36], [0.06, -0.27], [-0.3, -0.13]],
  [[-0.56, 0.5], [-0.62, 0.24], [-0.52, 0.02]],
]
const SILLON = 0.045 // demi-largeur du sillon qui sépare les deux hémisphères
const LARGEUR_HEMISPHERE = 0.52
const CERVELET = { x: -0.5, y: -0.43, rx: 0.27, ry: 0.165, rz: 0.4 }
const ECHELLE_CERVEAU = 0.97
const HAUTEUR_CERVEAU = 0.07 // le cerveau est remonté d'autant, pour que le tronc cérébral tienne dessous

function rayonDuProfil(angle) {
  const pas = (frac(angle / TAU) * PROFIL.length) % PROFIL.length
  const i = floor(pas)
  const t = pas - i
  const p = (k) => PROFIL[(i + k + PROFIL.length) % PROFIL.length]
  // Courbe de Catmull-Rom : passe par chaque rayon, sans angle.
  return 0.5 * (2 * p(0) + (p(1) - p(-1)) * t + (2 * p(-1) - 5 * p(0) + 4 * p(1) - p(2)) * t * t + (3 * p(0) - p(-1) - 3 * p(1) + p(2)) * t * t * t)
}

// Du repère du cerveau (avant, haut, côté) au repère de l'écran.
const versEcran = (avant, haut, cote) => ({
  x: avant * ECHELLE_CERVEAU,
  y: -(haut + HAUTEUR_CERVEAU) * ECHELLE_CERVEAU,
  z: cote * ECHELLE_CERVEAU,
})

// Le point de l'écorce qui se projette en (avant, haut) dans le profil, sur l'hémisphère `cote` (+1 vers l'œil, -1 derrière).
// L'hémisphère est bombé : large au milieu du profil, il rejoint l'autre au bord, le long du sillon qui les sépare.
function surEcorce(avant, haut, cote) {
  const angle = Math.atan2(haut, avant)
  const bord = rayonDuProfil(angle)
  // Un point hors du profil est ramené juste dedans.
  const versLeBord = min(0.985, hypot(avant, haut) / bord)
  const bombe = (1 - versLeBord ** 2.4) ** (1 / 2.4)
  return versEcran(versLeBord * bord * cos(angle), versLeBord * bord * sin(angle), cote * (SILLON + LARGEUR_HEMISPHERE * bombe))
}
// Le même point, donné par son angle autour du profil et sa distance au bord (0 au milieu, 1 sur le profil).
const ecorce = (angle, versLeBord, cote) => surEcorce(versLeBord * rayonDuProfil(angle) * cos(angle), versLeBord * rayonDuProfil(angle) * sin(angle), cote)

function cervelet(inclinaison, tour, gonfle = 1) {
  const large = sqrt(1 - inclinaison * inclinaison)
  return versEcran(
    CERVELET.x + CERVELET.rx * large * cos(tour) * gonfle,
    CERVELET.y + CERVELET.ry * inclinaison * gonfle,
    CERVELET.rz * large * sin(tour) * gonfle,
  )
}

// Les circonvolutions : la somme de quelques vagues de même longueur, dans des directions différentes, s'annule
// le long de lignes qui serpentent comme les plis de l'écorce. La poussière se pose près de ces lignes.
const VAGUES = [0.3, 1.15, 1.9, 2.65, 3.4].map((direction, i) => [27 * cos(direction), 27 * sin(direction), 0.5 + i * 1.7])
const pli = (p) => abs(VAGUES.reduce((somme, [vx, vy, phase]) => somme + cos(vx * p.x + vy * p.y + 3 * p.z + phase), 0))

function cerveau(groupes) {
  const { debuts, total } = recenser(groupes)
  // Les places : une par note, réparties également dans le profil (c'est de côté que le cerveau se reconnaît),
  // une sur deux sur chaque hémisphère, et une part sur le cervelet quand il y a assez de notes.
  const auCervelet = total >= 14 ? round(total * 0.12) : 0
  const places = []
  // L'écart minimal entre deux places. L'écorce n'en contient qu'un nombre fini à cet écart (quelques milliers) :
  // quand les refus s'accumulent, il se resserre, pour que le placement se termine quel que soit le nombre de notes.
  let ecart = 0.03,
    refus = 0
  const libre = (place) => places.every((p) => hypot(p.x - place.x, p.y - place.y, p.z - place.z) > ecart)
  for (let k = 0; k < auCervelet; k++) {
    const place = cervelet(1 - (2 * k + 1) / auCervelet, k * ANGLE_D_OR + 0.4)
    places.push({ ...place, cote: place.z >= 0 ? 1 : -1, cervelet: !0, k })
  }
  const parCote = ceil((total - places.length) / 2)
  for (let k = 0; places.length < total; k++) {
    const cote = k % 2 ? -1 : 1
    const rang = k >> 1
    const place = ecorce(rang * ANGLE_D_OR + (cote > 0 ? 0 : 0.9), 0.985 * sqrt(frac((rang + (cote > 0 ? 0.35 : 0.8)) / parCote)), cote)
    // Le cervelet se glisse sous l'écorce : une place trop près d'une autre est sautée.
    if (libre(place)) places.push({ ...place, cote, k: auCervelet + k })
    else if (++refus > 2 * total + 200) ((ecart *= 0.8), (refus = 0))
  }
  // Les régions : les places sont partagées entre les collections par coupes successives dans le profil (vu de côté),
  // de l'avant vers l'arrière et de haut en bas. Chaque collection reçoit une région d'un seul tenant,
  // la même sur les deux hémisphères, comme un lobe.
  const regions = groupes.map(() => [])
  const poids = (premier, dernier) => groupes.slice(premier, dernier + 1).reduce((somme, groupe) => somme + groupe.notes.length, 0)
  ;(function partager(lot, premier, dernier) {
    if (premier >= dernier) return premier === dernier && regions[premier].push(...lot)
    // La coupe qui sépare les collections en deux parts de poids voisins.
    const tout = poids(premier, dernier)
    let coupe = premier
    while (coupe + 1 < dernier && abs(poids(premier, coupe + 1) - tout / 2) < abs(poids(premier, coupe) - tout / 2)) coupe++
    const part = poids(premier, coupe)
    const large = max(...lot.map((p) => p.x)) - min(...lot.map((p) => p.x))
    const haut = max(...lot.map((p) => p.y)) - min(...lot.map((p) => p.y))
    const tri = [...lot].sort(large >= haut * 1.25 ? (a, b) => b.x - a.x || a.k - b.k : (a, b) => a.y - b.y || a.k - b.k)
    partager(tri.slice(0, part), premier, coupe)
    partager(tri.slice(part), coupe + 1, dernier)
  })(places, 0, groupes.length - 1)

  // Chaque région se resserre autour de son cœur : un sillon vide la sépare de ses voisines, d'autant plus large
  // qu'il y a peu de notes (sinon on ne verrait pas les régions).
  const serre = groupes.length > 1 ? borner(0.9 - 1.5 / sqrt(max(1, total)), 0.55, 0.84) : 1
  const points = new Array(total)
  const amas = []
  regions.forEach((region, g) => {
    const centre = { x: 0, y: 0 }
    for (const p of region) ((centre.x += p.x / region.length), (centre.y += p.y / region.length))
    const serrees = region.map((p) => {
      const x = centre.x + (p.x - centre.x) * serre
      const y = centre.y + (p.y - centre.y) * serre
      // Sur l'écorce, la place retrouve la surface bombée de son hémisphère ; sur le cervelet, elle garde sa profondeur.
      return p.cervelet ? { ...p, x, y } : { ...p, ...surEcorce(x / ECHELLE_CERVEAU, -y / ECHELLE_CERVEAU - HAUTEUR_CERVEAU, p.cote) }
    })
    // L'étoile principale : la plus proche du cœur, sur l'hémisphère tourné vers l'œil si la collection y a une place.
    const auCoeur = (p) => hypot(p.x - centre.x, p.y - centre.y) + (p.cote > 0 ? 0 : 10)
    const principale = serrees.reduce((a, b) => (auCoeur(b) < auCoeur(a) ? b : a))
    const rangees = [principale, ...serrees.filter((p) => p !== principale)]
    rangees.forEach((p, k) => (points[debuts[g] + k] = { x: p.x, y: p.y, z: p.z, rang: k, amas: g, cote: p.cote }))
    amas.push({ x: principale.x, y: principale.y, z: principale.z, groupe: g, halo: borner(0.1 + 0.02 * sqrt(region.length), 0.12, 0.3) })
  })

  // La région d'un grain de poussière : celle de la note la plus proche dans le profil, lue dans une grille
  // dressée une fois pour toutes (la poussière compte des dizaines de milliers de grains).
  const MAILLES = 48
  let grille
  const regionDe = (p) => {
    if (!total) return -1
    if (!grille) {
      grille = new Int16Array(MAILLES * MAILLES)
      for (let m = 0; m < grille.length; m++) {
        const x = (((m % MAILLES) + 0.5) / MAILLES) * 2 - 1
        const y = ((floor(m / MAILLES) + 0.5) / MAILLES) * 2 - 1
        let proche = 0
        for (let i = 1; i < total; i++)
          if (hypot(points[i].x - x, points[i].y - y) < hypot(points[proche].x - x, points[proche].y - y)) proche = i
        grille[m] = points[proche].amas
      }
    }
    const maille = (v) => borner(floor(((v + 1) / 2) * MAILLES), 0, MAILLES - 1)
    return grille[maille(p.y) * MAILLES + maille(p.x)]
  }
  const TRONC = [versEcran(-0.2, -0.3, 0), versEcran(-0.33, -0.78, 0)]
  const grain = (p, o, t) => ({ x: p.x, y: p.y, z: p.z, groupe: regionDe(p), o, t })

  function poussiere(hasard) {
    const u = hasard()
    const cote = hasard() < 0.5 ? -1 : 1
    if (u < 0.2) {
      // Le contour : le profil de chaque hémisphère, d'un trait serré. C'est lui qui fait reconnaître le cerveau.
      return grain(ecorce(hasard() * TAU, 1 - abs(cloche(hasard)) * 0.02, cote), 1.5, 2.1)
    }
    if (u < 0.4) {
      // Les sillons tracés à la main ; les deux grands reçoivent plus de grains que les autres.
      const sillon = SILLONS[hasard() < 0.45 ? floor(hasard() * 2) : 2 + floor(hasard() * (SILLONS.length - 2))]
      const morceau = hasard() * (sillon.length - 1)
      const [ax, ay] = sillon[floor(morceau)]
      const [bx, by] = sillon[floor(morceau) + 1]
      const t = morceau - floor(morceau)
      return grain(surEcorce(ax + (bx - ax) * t + cloche(hasard) * 0.007, ay + (by - ay) * t + cloche(hasard) * 0.007, cote), 1.3, 1.9)
    }
    if (u < 0.58) {
      // Les circonvolutions : six essais, on garde celui qui tombe le plus près d'un pli.
      let garde = null
      let meilleur = Infinity
      for (let essai = 0; essai < 6; essai++) {
        const p = ecorce(hasard() * TAU, sqrt(hasard()), cote)
        const note = pli(p)
        if (note < meilleur) ((meilleur = note), (garde = p))
      }
      return grain(garde, 0.9, 1.6)
    }
    if (u < 0.74) {
      // Le cervelet : des feuillets horizontaux serrés.
      const inclinaison = round((hasard() * 2 - 1) * 5) / 5 + cloche(hasard) * 0.012
      return grain(cervelet(borner(inclinaison, -1, 1), hasard() * TAU, 1 + cloche(hasard) * 0.008), 1.5, 2)
    }
    if (u < 0.82) {
      // Le tronc cérébral, qui descend en s'affinant.
      const t = hasard()
      const epais = 0.07 - 0.03 * t
      return {
        x: TRONC[0].x + (TRONC[1].x - TRONC[0].x) * t + cloche(hasard) * epais,
        y: TRONC[0].y + (TRONC[1].y - TRONC[0].y) * t,
        z: cloche(hasard) * epais,
        groupe: -1,
        o: 1.1,
        t: 1.8,
      }
    }
    // Un voile sur toute l'écorce, de la couleur de chaque région.
    return grain(ecorce(hasard() * TAU, sqrt(hasard()), cote), 0.5, 1.2)
  }
  return { points, amas, traits: [], poussiere, cadre: 0.55, vue: { lacet: 0.3, tangage: -0.12 }, titres: 'quelques' }
}

// ---------------------------------------------------------------------------------------------------------
// Arbre : un tronc, une branche par collection, les notes en feuilles autour du bout de la branche.
// Vus de face, les feuillages se rangent côte à côte en une couronne ronde, comme un arbre qu'on dessine.

const PIED = 0.74
const CIME_DU_TRONC = 0.3
const COURONNE = { y: -0.25, largeur: 0.9, hauteur: 0.55 }

// L'axe du tronc, du pied (t = 0) à sa cime (t = 1) : il ondule un peu, comme un vrai.
const axeDuTronc = (t) => ({ x: 0.035 * sin(3.5 * t) * (1 - t * t), y: PIED + (CIME_DU_TRONC - PIED) * t, z: 0.02 * sin(2.7 * t) * (1 - t) })
const entre = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
// Une courbe de Bézier à un point de contrôle.
const courbe = (a, c, b, t) => entre(entre(a, c, t), entre(c, b, t), t)
// Un point dans une boule, tiré d'un rang : la suite la remplit sans paquets ni trous, un peu plus vers le bord
// pour que les feuilles ne s'entassent pas au milieu quand on la regarde de face.
const dansLaBoule = (k, rayon, rayonMin = 0) => {
  const r = rayon * sqrt(rayonMin + (1 - rayonMin) * frac(0.5 + k * 0.8191725134))
  const v = 1 - 2 * frac(0.5 + k * 0.6710436067)
  const tour = TAU * frac(0.5 + k * 0.5497004779)
  const large = sqrt(1 - v * v)
  return { x: r * large * cos(tour), y: r * v, z: r * large * sin(tour) }
}

function arbre(groupes) {
  const { groupeDe, debuts, total } = recenser(groupes)
  // Les feuillages : un disque par collection (plus grand s'il porte plus de notes), rangés sans se toucher.
  const feuillages = ranger(
    groupes.map((groupe) => 0.06 + 0.03 * sqrt(groupe.notes.length)),
    { etirement: 2, marge: 0.012, largeur: COURONNE.largeur, hauteur: COURONNE.hauteur, rayonMax: 0.42 },
  )
  const points = new Array(total)
  const amas = []
  const branches = []
  groupes.forEach((groupe, g) => {
    const taille = groupe.notes.length
    const rayon = feuillages[g].r * 0.97
    // Un feuillage sur deux avance vers l'œil, l'autre recule : l'arbre a de l'épaisseur quand il tourne.
    const coeur = { x: feuillages[g].x, y: COURONNE.y + feuillages[g].y, z: groupes.length > 1 ? 0.2 * sin(g * 2.4 + 0.5) : 0 }
    // La branche quitte le tronc d'autant plus haut que son feuillage est haut, part vers le large puis remonte.
    const depart = axeDuTronc(borner(0.45 + (0.3 - coeur.y) * 0.55, 0.45, 1))
    const coude = { x: depart.x + (coeur.x - depart.x) * 0.6, y: depart.y + (coeur.y - depart.y) * 0.22, z: depart.z + (coeur.z - depart.z) * 0.6 }
    const feuilles = []
    for (let k = 0; k < taille; k++) {
      // La première note est au bout de la branche, les autres en feuilles autour d'elle.
      const pas = k ? dansLaBoule(k, rayon, 0.09) : { x: 0, y: 0, z: 0 }
      const feuille = { x: coeur.x + pas.x, y: coeur.y + pas.y, z: coeur.z + pas.z * 0.8, rang: k, amas: g }
      points[debuts[g] + k] = feuille
      feuilles.push(feuille)
    }
    // Quelques rameaux, du bout de la branche vers des feuilles réparties dans le feuillage.
    const rameaux = []
    for (let r = 0; r < min(5, taille - 1); r++) rameaux.push(feuilles[1 + floor((r * (taille - 1)) / min(5, taille - 1))])
    amas.push({ ...coeur, groupe: g, halo: rayon * 1.2 })
    branches.push({ depart, coude, arrivee: coeur, rayon, rameaux })
  })

  function poussiere(hasard) {
    const u = hasard()
    const g = total ? groupeDe[floor(hasard() * total)] : -1
    const branche = branches[g]
    if (branche && u < 0.26) {
      // La branche, qui s'affine vers son feuillage.
      const t = hasard()
      const epais = 0.004 + 0.011 * (1 - t)
      const p = courbe(branche.depart, branche.coude, branche.arrivee, t)
      return { x: p.x + cloche(hasard) * epais, y: p.y + cloche(hasard) * epais, z: p.z + cloche(hasard) * epais, groupe: g, o: 0.95, t: 2.1 }
    }
    if (branche && branche.rameaux.length && u < 0.38) {
      const p = entre(branche.arrivee, branche.rameaux[floor(hasard() * branche.rameaux.length)], hasard())
      return { x: p.x + cloche(hasard) * 0.003, y: p.y + cloche(hasard) * 0.003, z: p.z + cloche(hasard) * 0.003, groupe: g, o: 0.8, t: 1.5 }
    }
    if (branche && u < 0.7) {
      // Le feuillage : un voile de la couleur de la collection.
      const r = branche.rayon * 1.04 * cbrt(hasard())
      const v = 1 - 2 * hasard()
      const tour = TAU * hasard()
      const large = sqrt(1 - v * v)
      return { x: branche.arrivee.x + r * large * cos(tour), y: branche.arrivee.y + r * v, z: branche.arrivee.z + r * large * sin(tour) * 0.8, groupe: g, o: 0.8, t: 1.5 }
    }
    if (u < 0.92) {
      // Le tronc, plus large au pied où il s'évase en racines.
      const t = hasard() ** 1.25
      const epais = 0.016 + 0.014 * (1 - t) + 0.08 * (1 - t) ** 6
      const p = axeDuTronc(t)
      return { x: p.x + cloche(hasard) * epais, y: p.y, z: p.z + cloche(hasard) * epais, groupe: -1, o: 0.95, t: 2.3 }
    }
    // Le sol : un disque pâle au pied de l'arbre.
    const r = 0.5 * sqrt(hasard())
    const tour = TAU * hasard()
    return { x: r * cos(tour), y: PIED + cloche(hasard) * 0.004, z: r * sin(tour) * 0.8, groupe: -1, o: 0.5 * (1 - r / 0.5) + 0.05, t: 1.3 }
  }
  return { points, amas, traits: [], poussiere, cadre: 0.54, vue: { lacet: 0, tangage: -0.08 }, titres: 'quelques', tronc: { pied: axeDuTronc(0), cime: axeDuTronc(1) }, branches }
}

// ---------------------------------------------------------------------------------------------------------
// Archipel : une île par collection, posée sur un plan vu de haut, et du vide entre les îles.

// Le trait de côte : le rayon de l'île varie avec la direction, entre 0,7 et 1.
const traitDeCote = (g, angle) => (1 + 0.15 * sin(2 * angle + g * 2.1) + 0.09 * sin(3 * angle + g * 4.3) + 0.05 * sin(5 * angle + g * 1.3)) / 1.29
const relief = (versLeBord) => (1 - min(1, versLeBord) ** 2) ** 1.2

function archipel(groupes) {
  const { groupeDe, debuts, total } = recenser(groupes)
  const iles = ranger(
    groupes.map((groupe) => 0.1 + 0.052 * sqrt(groupe.notes.length)),
    { etirement: 1.35, marge: 0.24, largeur: 0.95, hauteur: 0.8, rayonMax: 0.5 },
  )
  const points = new Array(total)
  const amas = []
  // Une place sur l'île `g` : `versLeBord` de 0 (le sommet) à 1 (la côte). Le plan de la mer est horizontal (y = 0).
  const surIle = (g, versLeBord, angle) => {
    const ile = iles[g]
    const r = ile.r * traitDeCote(g, angle) * versLeBord
    return { x: ile.x + r * cos(angle), y: -0.28 * ile.r * relief(versLeBord), z: ile.y + r * sin(angle) }
  }
  groupes.forEach((groupe, g) => {
    const taille = groupe.notes.length
    groupe.notes.forEach((note, k) => {
      // La première note au sommet, les autres en spirale jusqu'à la côte.
      const place = k ? surIle(g, 0.92 * sqrt((k + 0.5) / taille), k * ANGLE_D_OR + g) : surIle(g, 0, 0)
      points[debuts[g] + k] = { ...place, rang: k, amas: g }
    })
    amas.push({ ...surIle(g, 0, 0), groupe: g, halo: iles[g].r * 1.05 })
  })

  function poussiere(hasard) {
    const u = hasard()
    const g = total ? groupeDe[floor(hasard() * total)] : -1
    if (g >= 0 && u < 0.84) {
      const angle = hasard() * TAU
      if (u < 0.42) {
        // La terre : plus dense vers le sommet.
        const p = surIle(g, hasard() ** 0.62, angle)
        return { x: p.x, y: p.y + cloche(hasard) * 0.005, z: p.z, groupe: g, o: 0.7 }
      }
      if (u < 0.64) {
        // Le rivage : un liseré serré à la côte.
        const p = surIle(g, 1 + abs(cloche(hasard)) * 0.03, angle)
        return { x: p.x, y: 0, z: p.z, groupe: g, o: 1, t: 1.9 }
      }
      // Les rides de l'eau autour de l'île, de plus en plus pâles.
      const ride = 1 + floor(hasard() * 3)
      const p = surIle(g, 1 + 0.17 * ride + cloche(hasard) * 0.008, angle)
      return { x: p.x, y: 0, z: p.z, groupe: -1, o: 0.8 / ride, t: 1.4 }
    }
    // Quelques reflets sur la mer, entre les îles.
    const r = sqrt(hasard())
    const angle = hasard() * TAU
    return { x: 1.05 * r * cos(angle), y: 0, z: 0.9 * r * sin(angle), groupe: -1, o: 0.3 }
  }
  return { points, amas, traits: [], poussiere, cadre: 0.6, vue: { lacet: 0, tangage: -0.9 }, titres: 'quelques', iles }
}

// ---------------------------------------------------------------------------------------------------------
// Double hélice : les notes dans l'ordre chronologique, de gauche à droite, une sur chaque brin tour à tour.
// L'hélice est couchée (l'écran est plus large que haut) et tourne sur elle-même.

const DEMI_LONGUEUR = 0.9
const RAYON_HELICE = 0.3
const dateDe = (note) => note.created ?? note.edited ?? 0

function helice(groupes) {
  const { groupeDe, total } = recenser(groupes)
  const notes = groupes.flatMap((groupe) => groupe.notes)
  const ordre = notes.map((note, i) => i).sort((a, b) => dateDe(notes[a]) - dateDe(notes[b]) || a - b)
  const barreaux = max(1, ceil(total / 2))
  const tours = borner(barreaux / 18, 1.25, 3.6)
  // Un point du brin `brin` (0 ou 1), à l'avancée `t` (0 à gauche, 1 à droite). Les deux brins se font face.
  const surBrin = (t, brin) => {
    const angle = tours * TAU * t + brin * Math.PI + 0.9
    return { x: -DEMI_LONGUEUR + 2 * DEMI_LONGUEUR * t, y: RAYON_HELICE * cos(angle), z: RAYON_HELICE * sin(angle) }
  }
  const avanceeDe = (barreau) => (barreaux > 1 ? barreau / (barreaux - 1) : 0.5)
  const points = new Array(total)
  const traits = []
  // Une note sur dix environ montre son titre (rang 1) : des repères le long du temps, sans tout couvrir.
  const pasDesTitres = max(1, round(total / 10))
  ordre.forEach((i, place) => {
    points[i] = { ...surBrin(avanceeDe(place >> 1), place % 2), rang: place % pasDesTitres ? 2 : 1, amas: -1, brin: place % 2 }
    if (place % 2) traits.push([ordre[place - 1], i])
  })

  function poussiere(hasard) {
    const u = hasard()
    const t = hasard()
    const brin = hasard() < 0.5 ? 0 : 1
    const barreau = round(t * (barreaux - 1))
    const voisine = total ? ordre[min(total - 1, barreau * 2 + brin)] : -1
    const g = voisine >= 0 ? groupeDe[voisine] : -1
    if (u < 0.6) {
      // Les deux brins : un fil serré, de la couleur des notes qu'il porte.
      const p = surBrin(t, brin)
      return { x: p.x + cloche(hasard) * 0.005, y: p.y + cloche(hasard) * 0.007, z: p.z + cloche(hasard) * 0.007, groupe: g, o: 1.6, t: 2.4 }
    }
    if (u < 0.78) {
      // Les barreaux, d'un brin à l'autre.
      const avancee = avanceeDe(barreau)
      const p = entre(surBrin(avancee, 0), surBrin(avancee, 1), hasard())
      return { x: p.x + cloche(hasard) * 0.003, y: p.y + cloche(hasard) * 0.003, z: p.z + cloche(hasard) * 0.003, groupe: g, o: 0.6, t: 1.2 }
    }
    // Un voile autour de l'axe.
    return { x: -DEMI_LONGUEUR * 1.04 + 2.08 * DEMI_LONGUEUR * t, y: cloche(hasard) * 0.3, z: cloche(hasard) * 0.3, groupe: -1, o: 0.35 }
  }
  // Les liens entre notes traversent l'hélice de part en part : ils s'estompent pour laisser voir les deux brins.
  return { points, amas: [], traits, trait: { opacite: 0.36, epaisseur: 0.8 }, liens: 0.45, poussiere, cadre: 0.64, vue: { lacet: 0, tangage: 0, axe: 'x' }, titres: 'quelques' }
}

// ---------------------------------------------------------------------------------------------------------
// Constellations : les notes regroupées par étiquette principale (la première), reliées en figures.
// Une note sans étiquette reste une étoile isolée, entre les constellations.

// Trace une figure de `nombre` étoiles dans un disque : un chemin qui avance d'étoile en étoile en tournant un peu,
// et dont part de temps en temps un rameau, comme les figures des cartes du ciel. Rend les sommets (autour de zéro)
// et les traits [d'où, vers où]. Deux étoiles ne sont jamais collées.
function tracerFigure(nombre, rayon, graine) {
  const pas = (1.5 * rayon) / sqrt(max(1, nombre))
  const depart = tirage(graine) * TAU
  const sommets = [{ x: 0.6 * rayon * cos(depart), y: 0.6 * rayon * sin(depart), cap: depart + Math.PI + (tirage(graine + 1) - 0.5) }]
  const traits = []
  const libre = (x, y, ecart) => hypot(x, y) <= rayon && sommets.every((s) => hypot(s.x - x, s.y - y) >= ecart)
  for (let k = 1; k < nombre; k++) {
    let pose = null
    // Le plus souvent la figure se prolonge depuis sa dernière étoile ; parfois un rameau part d'une étoile plus ancienne.
    const origine = tirage(graine + k * 7) < 0.8 ? k - 1 : floor(tirage(graine + k * 7 + 1) * k)
    for (let recul = 0; recul < k && !pose; recul++) {
      const parent = (origine - recul + k) % k
      for (let essai = 0; essai < 8 && !pose; essai++) {
        const ecart = parent === k - 1 ? 0 : tirage(graine + k * 13 + recul) < 0.5 ? 1.3 : -1.3
        const cap = sommets[parent].cap + ecart + (tirage(graine + k * 31 + essai * 3 + recul * 17) - 0.5) * (1.1 + essai * 0.7)
        const x = sommets[parent].x + pas * cos(cap)
        const y = sommets[parent].y + pas * sin(cap)
        if (libre(x, y, pas * 0.78)) pose = { x, y, cap, parent }
      }
    }
    // Plus de place autour de la figure : l'étoile se pose au premier endroit libre du disque, reliée à sa plus proche voisine.
    for (let essai = 0, ecart = pas * 0.6; !pose; essai++) {
      const r = rayon * sqrt(frac(0.5 + essai * 0.6180339887))
      const angle = essai * ANGLE_D_OR + depart
      if (libre(r * cos(angle), r * sin(angle), ecart)) {
        const x = r * cos(angle)
        const y = r * sin(angle)
        const parent = sommets.reduce((proche, s, i) => (hypot(s.x - x, s.y - y) < hypot(sommets[proche].x - x, sommets[proche].y - y) ? i : proche), 0)
        pose = { x, y, cap: angle, parent }
      }
      if (essai % 200 === 199) ecart *= 0.85
    }
    sommets.push(pose)
    traits.push([pose.parent, k])
  }
  return { sommets, traits }
}

function constellations(groupes) {
  const { groupeDe, total } = recenser(groupes)
  const notes = groupes.flatMap((groupe) => groupe.notes)
  // Les constellations, dans l'ordre où leur étiquette apparaît ; puis les étoiles isolées.
  const parEtiquette = new Map()
  const isolees = []
  notes.forEach((note, i) => {
    const etiquette = note.tags?.[0]
    if (!etiquette) return isolees.push(i)
    parEtiquette.has(etiquette) || parEtiquette.set(etiquette, [])
    parEtiquette.get(etiquette).push(i)
  })
  const figures = [...parEtiquette].map(([etiquette, membres]) => ({ etiquette, membres }))
  const parcelles = ranger(
    [...figures.map((f) => 0.08 + 0.062 * sqrt(f.membres.length - 1)), ...isolees.map(() => 0.035)],
    { etirement: 1.5, marge: 0.11, largeur: 0.95, hauteur: 0.62, rayonMax: 0.5 },
  )
  const points = new Array(total)
  const amas = []
  const traits = []
  figures.forEach((fig, c) => {
    const parcelle = parcelles[c]
    // Chaque constellation a sa profondeur : elles glissent les unes devant les autres quand le ciel tourne.
    const fond = 0.4 * sin(c * 2.4 + 0.7)
    const trace = tracerFigure(fig.membres.length, parcelle.r, c * 1000 + 17)
    fig.membres.forEach((i, k) => {
      const sommet = trace.sommets[k]
      points[i] = { x: parcelle.x + sommet.x, y: parcelle.y + sommet.y, z: fond + (tirage(i * 3) - 0.5) * 0.12, rang: k, amas: c }
    })
    for (const [a, b] of trace.traits) traits.push([fig.membres[a], fig.membres[b]])
    const premiere = points[fig.membres[0]]
    amas.push({ x: premiere.x, y: premiere.y, z: premiere.z, groupe: groupeDe[fig.membres[0]], halo: borner(parcelle.r * 0.8, 0.1, 0.26), nom: '#' + fig.etiquette })
  })
  isolees.forEach((i, k) => {
    const parcelle = parcelles[figures.length + k]
    points[i] = { x: parcelle.x, y: parcelle.y, z: 0.4 * sin(k * 1.7 + 2) + (tirage(i * 3) - 0.5) * 0.12, rang: 2, amas: -1 }
  })
  const reliees = figures.flatMap((f) => f.membres)

  function poussiere(hasard) {
    if (reliees.length && hasard() < 0.45) {
      // Une brume autour des étoiles des figures, de leur couleur.
      const i = reliees[floor(hasard() * reliees.length)]
      const p = points[i]
      return { x: p.x + cloche(hasard) * 0.06, y: p.y + cloche(hasard) * 0.06, z: p.z + cloche(hasard) * 0.06, groupe: groupeDe[i], o: 0.6 }
    }
    // Le reste du ciel : un semis d'étoiles lointaines, quelques-unes plus grosses.
    return { x: (hasard() * 2 - 1) * 1.05, y: (hasard() * 2 - 1) * 0.68, z: (hasard() * 2 - 1) * 0.5, groupe: -1, o: 0.55, t: 1 + 2 * hasard() ** 6 }
  }
  // La figure se trace d'un trait pâle et net, comme sur une carte du ciel ; les liens entre notes s'estompent pour la laisser lire.
  return { points, amas, traits, trait: { opacite: 0.85, epaisseur: 1.1, couleur: '#cdd7ff' }, liens: 0.5, poussiere, cadre: 0.6, vue: { lacet: 0, tangage: 0 }, titres: 'quelques' }
}

// Les fonctions de placement, par identifiant de forme (univers/reglages.js, FORMES).
export const PLACEMENTS = { brain: cerveau, tree: arbre, archipelago: archipel, helix: helice, constellations }

export const placer = (identifiant, groupes) => PLACEMENTS[identifiant](groupes)
