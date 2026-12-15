// Valeurs de départ : couleurs, réglages par défaut, notes d'exemple, espace vide.

import { DEFAUTS_UNIVERS, BARRE_DEFAUT, FLUIDITES } from '../univers/reglages.js'
import EXEMPLES_EN from '../i18n/en/exemples.js'

export const COULEURS = ['#ab8aff', '#5ec8ff', '#ff8eb9', '#ffba70', '#56dfbc', '#7c98ff', '#d5ec77', '#ff8876']

const COLLECTIONS_EXEMPLE = ['Id\xE9es', 'Projets', 'Cr\xE9ation', 'Lectures', 'Personnel', 'Apprentissage']

export const REGLAGES_DEFAUT = {
  theme: 'Nuit',
  accent: COULEURS[0],
  size: 17,
  font: 'Inter',
  width: 740,
  leading: 1.75,
  spell: !0,
  start: 'space',
  automatic: !0, // la rotation démarre à l'arrivée dans l'Univers (2.3)
  dust: 85,
  lines: 65,
  labels: !0,
  shape: 0,
  palette: 'Collections',
  blur: !0,
  delay: 5,
  sidebar: !0,
  stars: !0,
  sort: 'date',
  name: 'Mon univers',
  // Langue de l'interface. Un espace neuf est en anglais ; un espace d'avant la traduction reste en français (format.js).
  lang: 'en',
  ...DEFAUTS_UNIVERS,
  dock: BARRE_DEFAUT, // les formes de la barre du bas de l'Univers (2.3.1)
  fps: FLUIDITES[0], // la fluidité de la rotation : 60 ou 30 images par seconde (2.3.4)
}

export const nouvelId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (t) => t.toString(16).padStart(2, '0')).join('')

export const listeDeTaches = (t) =>
  '<ul data-type="taskList">' +
  t
    .map(
      (e) =>
        '<li data-type="taskItem" data-checked="' +
        e.startsWith('+') +
        '"><label><input type="checkbox" ' +
        (e.startsWith('+') ? 'checked' : '') +
        '><span></span></label><div><p>' +
        e.replace(/^\+/, '') +
        '</p></div></li>',
    )
    .join('') +
  '</ul>'

const NOTES_EXEMPLE = [
  [
    [
      'Jardin num\xE9rique',
      'Une id\xE9e commence par une phrase. Je la relis quelques jours plus tard et je cherche une autre note qui pourrait la nourrir.',
      'Qu\u2019est-ce qui a chang\xE9 dans ma fa\xE7on de penser depuis la premi\xE8re version ?',
      ['+Cr\xE9er mes collections', 'Relier deux id\xE9es \xE9loign\xE9es', 'Relire mes notes vendredi'],
    ],
    [
      'Bo\xEEte \xE0 id\xE9es',
      'Une application qui adapte sa palette au ciel du jour.',
      'Un carnet sonore des lieux que je traverse. Une promenade racont\xE9e par les vitrines.',
    ],
    [
      'Penser par analogie',
      'Que deviendrait un calendrier con\xE7u comme une carte ?',
      'Les rendez-vous proches formeraient des quartiers. Le temps de trajet serait visible entre eux.',
    ],
    [
      'Questions ouvertes',
      'Est-ce qu\u2019une contrainte de temps stimule la cr\xE9ativit\xE9 ?',
      'Comparer deux s\xE9ances de dessin, l\u2019une libre et l\u2019autre limit\xE9e \xE0 dix minutes.',
    ],
    [
      'L\u2019art de simplifier',
      'Retirer un \xE9l\xE9ment, puis observer ce qui devient plus \xE9vident.',
      'Sur la page d\u2019accueil, faire de la premi\xE8re action un choix facile.',
    ],
    [
      'Ville sensible',
      'Dessiner la ville \xE0 partir de ses sons.',
      'Les rails, le vent dans les arbres, les pas sur les pav\xE9s et les sonnettes de v\xE9lo.',
    ],
    [
      'Rituels cr\xE9atifs',
      'Commencer avec trois mots pris au hasard dans le carnet.',
      '\xC9crire cinq minutes sans corriger. Souligner la phrase qui fait na\xEEtre une image.',
    ],
  ],
  [
    [
      'Studio Atlas',
      'Construire une identit\xE9 visuelle pour un atelier de cr\xE9ation ind\xE9pendant.',
      'Une grille simple, une couleur forte et des photos de mati\xE8res brutes.',
      ['+Rassembler les r\xE9f\xE9rences', 'Esquisser trois versions du logo', 'Tester le contraste sur mobile'],
    ],
    [
      'Carnet de voyage',
      'Un petit livre de poche avec une carte et une page par \xE9tape.',
      'R\xE9server la page de gauche aux images et celle de droite aux souvenirs.',
    ],
    [
      'S\xE9rie photographique',
      'Photographier le m\xEAme carrefour \xE0 des heures diff\xE9rentes.',
      'Choisir un cadre fixe et laisser la lumi\xE8re raconter le passage du temps.',
    ],
    [
      'Site personnel',
      'Pr\xE9senter trois projets en montrant les \xE9tapes de fabrication.',
      'Ajouter une page qui rassemble les outils que j\u2019utilise chaque jour.',
    ],
    [
      'Podcast Mati\xE8re',
      'Inviter des artisans \xE0 pr\xE9senter un objet qui les accompagne.',
      'Premi\xE8re question \xE0 poser \xE0 chaque invit\xE9 : quelle trace de ton travail aimerais-tu laisser ?',
    ],
    [
      'Exposition',
      'Un parcours \xE0 travers les lieux ordinaires.',
      'Imprimer en petit format pour inviter le visiteur \xE0 se rapprocher.',
    ],
  ],
  [
    [
      'Direction artistique',
      'Bleu du soir, verre d\xE9poli et reflets d\u2019argent.',
      'Cr\xE9er une tension entre des lettres tr\xE8s nettes et des images presque abstraites.',
    ],
    [
      'Palettes de couleurs',
      'Associer le lilas froid \xE0 un orange de fin de journ\xE9e.',
      'Tester la palette en niveaux de gris avant de choisir les couleurs d\xE9finitives.',
    ],
    [
      'Typographie',
      'Choisir une police \xE0 partir d\u2019un paragraphe entier.',
      'V\xE9rifier les accents, les chiffres et les espaces dans plusieurs tailles.',
    ],
    [
      'Lumi\xE8re naturelle',
      'Une fen\xEAtre au nord donne une lumi\xE8re diffuse et r\xE9guli\xE8re.',
      'Ajouter une feuille blanche en face de la fen\xEAtre pour \xE9claircir les ombres.',
    ],
    [
      '\xC9criture libre',
      'Une ville vide, une fen\xEAtre ouverte, le bruit lointain du train.',
      '\xC9crire la m\xEAme sc\xE8ne du point de vue de deux personnes qui ne se connaissent pas.',
    ],
    [
      'Textures',
      'Conserver les accidents du papier et les traces du geste.',
      'Num\xE9riser le grain du fusain, les plis et la tranche des vieux livres.',
    ],
  ],
  [
    [
      'Notes de lecture',
      'Apr\xE8s chaque livre, retrouver trois id\xE9es de m\xE9moire.',
      'Choisir une phrase que je veux mettre \xE0 l\u2019\xE9preuve dans mon quotidien.',
    ],
    [
      'Les Villes invisibles',
      'Italo Calvino invente des villes \xE0 travers des r\xE9cits de voyage.',
      'D\xE9crire mon quartier comme si je le d\xE9couvrais pour la premi\xE8re fois.',
    ],
    [
      'Une chambre \xE0 soi',
      'Virginia Woolf examine les conditions mat\xE9rielles de la cr\xE9ation.',
      'De quoi ai-je besoin pour prot\xE9ger mon temps d\u2019\xE9criture ?',
    ],
    [
      'La Po\xE9tique de l\u2019espace',
      'Bachelard explore les images de l\u2019intimit\xE9 dans la maison.',
      'Dessiner de m\xE9moire les pi\xE8ces qui ont compt\xE9 pour moi.',
    ],
    [
      'Pile \xE0 lire',
      'Explorer les r\xE9cits de marche et les journaux de cr\xE9ation.',
      'Passer \xE0 la biblioth\xE8que pour feuilleter des ouvrages de photographie.',
    ],
  ],
  [
    [
      'Objectifs du mois',
      'Retrouver du temps pour les projets qui me donnent de l\u2019\xE9nergie.',
      'R\xE9server deux matin\xE9es par semaine \xE0 la cr\xE9ation.',
      ['Marcher une heure sans t\xE9l\xE9phone', 'Finir le premier tirage', '+Planifier une sortie photo'],
    ],
    [
      'Promenade du dimanche',
      'Partir t\xF4t et suivre le canal jusqu\u2019aux anciens entrep\xF4ts.',
      'Emporter de quoi dessiner et noter les reflets dans l\u2019eau.',
    ],
    [
      'Lieux \xE0 d\xE9couvrir',
      'Porto au printemps, les lacs italiens en septembre.',
      'Pr\xE9voir au moins une journ\xE9e sans programme dans chaque ville.',
    ],
    [
      'Routine du matin',
      'Ouvrir le carnet avant de consulter les messages.',
      'Choisir une priorit\xE9 r\xE9aliste et d\xE9finir ce qui permettra de la consid\xE9rer comme termin\xE9e.',
    ],
    [
      'Bilan de semaine',
      'Les s\xE9ances courtes de travail ont mieux fonctionn\xE9 que les longues.',
      'Garder un cr\xE9neau libre le vendredi pour ranger les id\xE9es de la semaine.',
    ],
  ],
  [
    [
      'M\xE9moire active',
      'Essayer de retrouver une r\xE9ponse avant d\u2019ouvrir ses notes.',
      'Revenir sur les questions difficiles le lendemain, puis la semaine suivante.',
    ],
    [
      'Bases de la photo',
      'L\u2019ouverture du diaphragme influence la profondeur de champ.',
      'Comparer plusieurs ouvertures avec le m\xEAme sujet et la m\xEAme lumi\xE8re.',
    ],
    [
      'Cartographie',
      'Chaque carte s\xE9lectionne une petite partie du territoire.',
      'Comparer deux cartes du m\xEAme quartier, l\u2019une sonore et l\u2019autre dessin\xE9e de m\xE9moire.',
    ],
    [
      'Th\xE9orie des couleurs',
      'La perception d\u2019une teinte d\xE9pend des couleurs voisines.',
      'Poser un m\xEAme gris au centre de deux aplats compl\xE9mentaires.',
    ],
    [
      'Prendre des notes',
      'Utiliser un titre pr\xE9cis et formuler une seule id\xE9e principale par note.',
      'Pour cr\xE9er un lien, saisir le titre d\u2019une autre note entre doubles crochets. Cliquer sur le lien pour la retrouver.',
    ],
    [
      'Concentration',
      'Pr\xE9parer l\u2019environnement avant de commencer.',
      'Ranger le bureau, \xE9loigner le t\xE9l\xE9phone puis \xE9crire la prochaine action en une phrase.',
    ],
  ],
]

const LIENS_EXEMPLE = [
  [6, 4],
  [12, 3],
  [15, 5],
  [29],
  [9],
  [26],
  [17],
  [13, 10],
  [25, 20],
  [30, 16],
  [15],
  [5],
  [18],
  [32],
  [10],
  [21],
  [30],
  [21],
  [16],
  [29],
  [26],
  [6],
  [25],
  [22],
  [34, 7],
  [9],
  [8],
  [6],
  [0],
  [33],
  [25],
  [5],
  [14],
  [0],
  [27],
]

// Les exemples sont écrits en français (ci-dessus) ; leur version anglaise se lit dans le fragment « exemples » du
// dictionnaire, sous les clés « exemple|texte français ». Ce sont des contenus de notes, pas des textes d'interface :
// une fois l'espace créé, ses notes appartiennent à l'utilisateur et ne changent plus de langue.
const dansLaLangue = (lang) => (texte) => (lang === 'fr' ? texte : (EXEMPLES_EN['exemple|' + texte] ?? texte))

// Le nom donné à l'univers d'un espace neuf : « My universe », ou « Mon univers » en français.
export const nomUniversParDefaut = (lang = 'en') => dansLaLangue(lang)(REGLAGES_DEFAUT.name)

// Un espace neuf, avec ses notes d'exemple : en anglais par défaut, en français avec espaceVide('fr').
// Les deux langues ont la même structure (collections, liens entre notes, favoris, listes de tâches).
export function espaceVide(lang = 'en') {
  lang = lang === 'fr' ? 'fr' : 'en'
  let L = dansLaLangue(lang),
    t = COLLECTIONS_EXEMPLE.map((s, o) => ({ name: L(s), id: nouvelId(), color: COULEURS[o] })),
    e = NOTES_EXEMPLE.flat(),
    n = 0,
    r = []
  return (
    NOTES_EXEMPLE.forEach((s, o) => {
      let i = n
      s.forEach(([l, a, c, u], d) => {
        let f = [...new Set([i + (d ? 0 : 1), ...LIENS_EXEMPLE[n]])].map((h) => '[[' + L(e[h][0]) + ']]')
        ;(r.push({
          title: L(l),
          body:
            '<p>' +
            L(a) +
            '</p><h2>' +
            L(u ? 'Plan d’action' : '\xC0 explorer') +
            '</h2><p>' +
            L(c) +
            '</p>' +
            // Une tâche déjà cochée commence par « + » : la marque reste, le texte seul change de langue.
            (u ? listeDeTaches(u.map((tache) => (tache.startsWith('+') ? '+' : '') + L(tache.replace(/^\+/, '')))) : '') +
            '<h2>' +
            L('Pour aller plus loin') +
            '</h2><p>' +
            f.join(' \xB7 ') +
            '</p>',
          id: nouvelId(),
          folder: t[o].id,
          edited: Date.now() - n * 38e5,
          tags: [L(['inspiration', 'design', 'atelier', 'livre', 'vie', 'm\xE9thode'][o])],
          fav: [0, 7, 24].includes(n),
          demo: !0,
        }),
          n++)
      })
    }),
    { version: 1, folders: t, notes: r, prefs: { ...REGLAGES_DEFAUT, name: nomUniversParDefaut(lang), lang } }
  )
}
