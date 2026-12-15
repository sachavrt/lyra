// Jeu d'essai synthétique pour l'espace IA : trois projets inventés, des notes de « Moi » et de « Claude »,
// des comptes-rendus, et quelques notes de l'espace Notes. Rien ne vient de vraies notes.
// Les dates sont calées sur l'horloge figée du banc (13 décembre 2026, 10 h).
const ID = (n) => n.toString(16).padStart(24, '0')
const JOUR = 864e5
const MAINTENANT = Date.parse('2026-12-13T10:00:00+01:00')

export const PROJETS = {
  atlas: ID(0xa1),
  boreal: ID(0xb2),
  comete: ID(0xc3),
}

export const DOSSIER_ATLAS = '/Users/essai/projets/atlas'

const racines = (dossier) => ({
  instructions: [dossier],
  skills: [dossier + '/.claude/skills', '/Users/essai/.claude/plugins/cache/outillage/skills'],
  agents: [dossier + '/.claude/agents'],
  memory: ['/Users/essai/.claude/projects/-Users-essai-projets-atlas/memory'],
  docs: [dossier + '/docs'],
})

const vides = () => ({ instructions: [], skills: [], agents: [], memory: [], docs: [] })

export function espaceIA() {
  let n = 0x100
  const note = (champs) => ({ id: ID(n++), title: '', tags: [], body: '', folder: '', edited: MAINTENANT, ...champs })
  const ia = (projet, champs) => note({ space: 'ia', project: projet, author: 'moi', kind: 'note', ...champs })
  const collection = ID(0xf1)
  return {
    version: 2,
    folders: [{ id: collection, name: 'Carnet', color: '#56dfbc' }],
    projects: [
      {
        id: PROJETS.atlas,
        name: 'Atlas',
        color: '#5ec8ff',
        status: 'en-cours',
        summary: 'Application de cartes hors ligne : refonte du moteur de tuiles.',
        path: DOSSIER_ATLAS,
        links: [
          { label: 'Tableau de suivi', url: 'https://exemple.test/atlas/suivi' },
          { label: 'Documentation du moteur', url: 'https://exemple.test/atlas/docs' },
        ],
        roots: racines(DOSSIER_ATLAS),
        editedFields: [],
      },
      {
        id: PROJETS.boreal,
        name: 'Boréal',
        color: '#56dfbc',
        status: 'en-pause',
        summary: 'Site vitrine du festival, en attente des textes.',
        links: [],
        roots: vides(),
        editedFields: ['status'],
      },
      {
        id: PROJETS.comete,
        name: 'Comète',
        color: '#ffba70',
        status: 'termine',
        summary: 'Outil de synchronisation des agendas, livré en novembre.',
        links: [],
        roots: vides(),
        editedFields: [],
      },
    ],
    notes: [
      ia(PROJETS.atlas, {
        title: 'Compte-rendu du 13 décembre',
        author: 'claude',
        kind: 'compte-rendu',
        seen: false,
        tags: ['tuiles'],
        body: '<h2>Ce qui a été fait</h2><ul><li><p>Cache des tuiles réécrit, tests verts.</p></li><li><p>Chargement deux fois plus rapide sur le jeu d’essai.</p></li></ul><h2>Prochaines étapes</h2><p>Brancher le nouveau cache sur l’écran de recherche.</p>',
        source: { type: 'depot', id: 'atlas-compte-rendu-2026-12-13', empreinte: 'e1' },
      }),
      ia(PROJETS.atlas, {
        title: 'Plan de la refonte du moteur',
        author: 'claude',
        seen: false,
        edited: MAINTENANT - 2 * 36e5,
        body: '<p>Trois étapes : cache, rendu, recherche. Chaque étape se termine par une mesure.</p>',
        source: { type: 'depot', id: 'atlas-plan-refonte', empreinte: 'e2' },
      }),
      ia(PROJETS.atlas, {
        title: 'Idées pour l’écran d’accueil',
        edited: MAINTENANT - JOUR,
        fav: true,
        tags: ['idées'],
        body: '<p>Montrer la dernière carte ouverte, puis les trajets récents. Garder un seul bouton d’action.</p>',
      }),
      ia(PROJETS.atlas, {
        title: 'Questions à trancher',
        edited: MAINTENANT - 3 * JOUR,
        body: '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Format des tuiles : vecteur ou image ?</p></div></li></ul>',
      }),
      ia(PROJETS.atlas, {
        title: 'Compte-rendu du 9 décembre',
        author: 'claude',
        kind: 'compte-rendu',
        seen: true,
        edited: MAINTENANT - 4 * JOUR,
        body: '<p>Mise en place du banc de mesure. Décision : on garde le format actuel des tuiles.</p>',
        source: { type: 'depot', id: 'atlas-compte-rendu-2026-12-09', empreinte: 'e3' },
      }),
      ia(PROJETS.boreal, {
        title: 'Arborescence du site',
        author: 'claude',
        seen: true,
        edited: MAINTENANT - 3 * JOUR,
        body: '<p>Accueil, programme, lieux, billetterie, contact.</p>',
        source: { type: 'depot', id: 'boreal-arborescence', empreinte: 'e4' },
      }),
      ia(PROJETS.boreal, {
        title: 'Textes à demander',
        edited: MAINTENANT - 5 * JOUR,
        body: '<p>Présentation du festival, biographies, mentions légales.</p>',
      }),
      ia(PROJETS.comete, {
        title: 'Bilan de livraison',
        author: 'claude',
        kind: 'compte-rendu',
        seen: false,
        edited: MAINTENANT - 20 * JOUR,
        body: '<p>Synchronisation en place sur les trois agendas. Aucun doublon sur une semaine d’essai.</p>',
        source: { type: 'depot', id: 'comete-bilan', empreinte: 'e5' },
      }),
      note({ title: 'Liste de courses', folder: collection, edited: MAINTENANT - JOUR, body: '<p>Pain, café, citrons.</p>' }),
      note({ title: 'Lecture du moment', fav: true, edited: MAINTENANT - 2 * JOUR, body: '<p>Un chapitre par soir.</p>' }),
      note({ title: 'Ancienne note de projet', space: 'ia', project: PROJETS.atlas, author: 'moi', deleted: true, edited: MAINTENANT - 9 * JOUR, body: '<p>À la corbeille.</p>' }),
    ],
    prefs: {
      theme: 'Nuit', accent: '#ab8aff', size: 17, font: 'Inter', width: 740, leading: 1.75, spell: true, start: 'space',
      automatic: false, dust: 85, lines: 65, labels: true, shape: 0, palette: 'Collections', blur: true, delay: 5,
      sidebar: true, stars: true, sort: 'date', name: 'Mon univers',
    },
  }
}
