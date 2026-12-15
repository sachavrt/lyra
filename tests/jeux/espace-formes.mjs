// Jeu d'essai synthétique pour les formes de l'Univers : des collections, des notes étiquetées, datées et liées
// entre elles, en nombre choisi (30, 180, 300…). Tout est fabriqué ici à partir de listes de mots : rien ne vient
// de vraies notes. Le même appel rend toujours le même espace.
const ID = (n) => n.toString(16).padStart(24, '0')
const JOUR = 864e5
const MAINTENANT = Date.parse('2026-12-13T10:00:00+01:00')

const MOTS = {
  fr: {
    collections: ['Idées', 'Lectures', 'Voyages', 'Cuisine', 'Atelier', 'Musique', 'Jardin'],
    noms: ['Carnet', 'Atlas', 'Refuge', 'Horizon', 'Phare', 'Sentier', 'Rivage', 'Verger', 'Comptoir', 'Fanal', 'Boussole', 'Clairière', 'Escale', 'Lanterne', 'Moulin', 'Orage', 'Prairie', 'Quai', 'Ruche', 'Sablier', 'Tisane', 'Vallon', 'Belvédère', 'Givre', 'Marée'],
    qualificatifs: ['du matin', 'd’hiver', 'bleu', 'des collines', 'en chantier', 'à relire', 'du dimanche', 'secret', 'de poche', 'du nord', 'en bois', 'à deux voix', 'des marées'],
    etiquettes: ['idee', 'lecture', 'voyage', 'recette', 'projet', 'musique', 'jardin', 'citation', 'liste'],
    phrase: 'Quelques lignes écrites pour essayer la carte.',
    suite: 'À rapprocher de',
  },
  en: {
    collections: ['Ideas', 'Reading', 'Travel', 'Kitchen', 'Workshop', 'Music', 'Garden'],
    noms: ['Notebook', 'Atlas', 'Shelter', 'Horizon', 'Lighthouse', 'Trail', 'Shore', 'Orchard', 'Counter', 'Beacon', 'Compass', 'Clearing', 'Harbor', 'Lantern', 'Mill', 'Storm', 'Meadow', 'Pier', 'Beehive', 'Hourglass', 'Brew', 'Valley', 'Lookout', 'Frost', 'Tide'],
    qualificatifs: ['at dawn', 'in winter', 'in blue', 'of the hills', 'in progress', 'to reread', 'on Sunday', 'kept secret', 'pocket size', 'up north', 'in wood', 'for two voices', 'at low tide'],
    etiquettes: ['idea', 'reading', 'travel', 'recipe', 'project', 'music', 'garden', 'quote', 'list'],
    phrase: 'A few lines written to try out the map.',
    suite: 'See also',
  },
}
const COULEURS = ['#ab8aff', '#5ec8ff', '#ff8eb9', '#ffba70', '#56dfbc', '#7c98ff', '#d5ec77']
// La part de chaque collection (la dernière part revient aux notes sans collection).
const PARTS = [0.2, 0.17, 0.15, 0.13, 0.12, 0.1, 0.08, 0.05]

export function espaceFormes({ notes: nombre = 180, langue = 'fr', prefs = {} } = {}) {
  const mots = MOTS[langue]
  let graine = 4242
  const hasard = () => (graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0) / 4294967296
  const folders = mots.collections.map((name, i) => ({ id: ID(0xc0 + i), name, color: COULEURS[i] }))
  const titre = (k) => {
    const base = mots.noms[k % mots.noms.length] + ' ' + mots.qualificatifs[Math.floor(k / mots.noms.length) % mots.qualificatifs.length]
    const tour = Math.floor(k / (mots.noms.length * mots.qualificatifs.length))
    return tour ? base + ' ' + (tour + 1) : base
  }
  const notes = []
  for (let k = 0; k < nombre; k++) {
    // La collection : tirée selon les parts, pour des groupes de tailles inégales.
    let tirage = hasard()
    let rang = 0
    while (rang < PARTS.length - 1 && tirage > PARTS[rang]) tirage -= PARTS[rang++]
    const creee = MAINTENANT - Math.floor(hasard() * 900) * JOUR
    const etiquette = hasard() < 0.12 ? [] : [mots.etiquettes[Math.floor(hasard() ** 1.6 * mots.etiquettes.length)]]
    notes.push({
      id: ID(0x1000 + k),
      title: titre(k),
      tags: etiquette,
      body: '<p>' + mots.phrase + '</p>',
      folder: folders[rang]?.id ?? '',
      created: creee,
      edited: creee + Math.floor(hasard() * 30) * JOUR,
    })
  }
  // Les liens : chaque note en cite une ou deux autres, le plus souvent de sa collection.
  notes.forEach((note, k) => {
    const voisines = notes.filter((autre, j) => j !== k && autre.folder === note.folder)
    const citees = []
    for (let lien = 0; lien < (hasard() < 0.45 ? 2 : 1); lien++) {
      const liste = hasard() < 0.8 && voisines.length ? voisines : notes
      const citee = liste[Math.floor(hasard() * liste.length)]
      citee !== note && !citees.includes(citee) && citees.push(citee)
    }
    if (citees.length) note.body += '<p>' + mots.suite + ' ' + citees.map((c) => '[[' + c.title + ']]').join(', ') + '.</p>'
  })
  return {
    version: 2,
    folders,
    projects: [],
    notes,
    prefs: {
      theme: 'Nuit', accent: '#ab8aff', size: 17, font: 'Inter', width: 740, leading: 1.75, spell: true, start: 'space',
      automatic: false, dust: 85, lines: 65, labels: true, shape: 0, palette: 'Collections', blur: true, delay: 5,
      sidebar: true, stars: true, sort: 'date', name: langue === 'fr' ? 'Mon univers' : 'My universe',
      ...(langue === 'en' ? { lang: 'en' } : {}),
      ...prefs,
    },
  }
}
