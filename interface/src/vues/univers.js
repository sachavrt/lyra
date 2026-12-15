// Page Univers autour de la galaxie.
import { creerGalaxie } from '../galaxie.js'
import { un, echapper, icone, bouton, boutonIcone, option, pluriel, zonePrincipale, normaliser } from '../outils.js'
import { etat } from '../etat.js'
import { ICONES } from '../icones.js'
import { tr, trv, langue } from '../i18n.js'
import { notesLisibles, collectionParId, projetParId, liensDe, titreDe, texteDe } from '../donnees/acces.js'
import { rangementUnivers, groupesUnivers, filtreUniversValide, filtrerUnivers } from '../donnees/univers.js'
import { REGLAGES_DEFAUT } from '../donnees/exemples.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { FORMES, BORNES_UNIVERS, PAS_UNIVERS, AMBIANCES, valeursAmbiance, ambianceCourante, barreDe, basculerBarre } from '../univers/reglages.js'
import { enTete, optionsCollections, dessinerVolet } from './volet.js'
import { appliquerApparence, reglageCurseur, reglageCase, reglageChoix } from '../reglages.js'
import { nettoyerVue, ACTIONS } from './navigation.js'
import { ouvrirFenetre } from './fenetre.js'
import { explorer, barreExploration, brancherExploration, actionsApercu } from './exploration.js'

// Les icônes des nouvelles formes et du bouton « Formes » (tracés Lucide ; l'archipel et la constellation sont dessinés dans le même style).
Object.assign(ICONES, {
  Shapes:
    '<path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z"/><rect x="3" y="14" width="7" height="7" rx="1"/><circle cx="17.5" cy="17.5" r="3.5"/>',
  Brain:
    '<path d="M12 18V5"/><path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"/><path d="M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5"/><path d="M17.997 5.125a4 4 0 0 1 2.526 5.77"/><path d="M18 18a4 4 0 0 0 2-7.464"/><path d="M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517"/><path d="M6 18a4 4 0 0 1-2-7.464"/><path d="M6.003 5.125a4 4 0 0 0-2.526 5.77"/>',
  TreeDeciduous:
    '<path d="M8 19a4 4 0 0 1-2.24-7.32A3.5 3.5 0 0 1 9 6.03V6a3 3 0 1 1 6 0v.04a3.5 3.5 0 0 1 3.24 5.65A4 4 0 0 1 16 19Z"/><path d="M12 19v3"/>',
  Archipelago:
    '<path d="M3 14a4.5 4.5 0 0 1 9 0"/><path d="M14.5 14a3 3 0 0 1 6 0"/><path d="M9 7.500a2 2 0 0 1 4 0"/><path d="M2 18c1.250-1 2.750-1 4 0s2.750 1 4 0 2.750-1 4 0 2.750 1 4 0 2.750-1 4 0"/>',
  Dna:
    '<path d="m10 16 1.5 1.5"/><path d="m14 8-1.5-1.5"/><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993"/><path d="m16.5 10.5 1 1"/><path d="m17 6-2.891-2.891"/><path d="M2 15c6.667-6 13.333 0 20-6"/><path d="m20 9 .891.891"/><path d="M3.109 14.109 4 15"/><path d="m6.5 12.5 1 1"/><path d="m7 18 2.891 2.891"/><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993"/>',
  Constellation:
    '<circle cx="4" cy="8" r="1.250"/><circle cx="10" cy="5" r="1.250"/><circle cx="14" cy="11" r="1.250"/><circle cx="20" cy="8" r="1.250"/><circle cx="11" cy="19" r="1.250"/><path d="m5.100 7.400 3.800-1.800"/><path d="m10.700 6 2.600 4"/><path d="m15.200 10.400 3.600-1.800"/><path d="m13.500 12.200-2 5.600"/>',
})

// L'état lecture / pause de la rotation : un état de l'écran, qui n'est pas enregistré. Il reprend le réglage
// « Rotation à l'ouverture » chaque fois qu'on entre dans l'Univers, puis le bouton de la barre du bas le bascule.
etat.rotation ??= !1
// Vrai pendant un simple redessin (forme, filtre, panneau…) : l'état de la rotation est alors gardé.
let redessin = !1

// Le nom affiché d'un rangement : « Sans collection » et « Espace IA » ne sont pas des noms donnés par l'utilisateur.
const nomRangement = (rangement) => (rangement.id === 'none' || rangement.id === 'ia' ? trv(rangement.name) : rangement.name)

// « ×1 », « ×2,5 » : la vitesse de rotation, lisible dans la langue courante.
const vitesseLisible = (vitesse) => '\xD7' + String(vitesse).replace('.', langue() === 'fr' ? ',' : '.')

// Les actions de l'Univers. Elles sont posées au premier dessin : ce module et navigation.js s'importent l'un l'autre.
function brancherActions() {
  // Le bouton « Formes » ouvre (ou referme) la liste des huit formes dans le panneau.
  ACTIONS['formes'] = () => (un('#panel .formes') ? apercuNote() : panneauFormes())
  // Choisir une forme dans le panneau : même changement qu'avec les boutons de la barre, et la liste reste ouverte.
  ACTIONS['forme'] = (rang) => {
    ;((etat.prefs.shape = Number(rang)), enregistrer(), afficherUnivers(), panneauFormes())
  }
  // + ou − dans le panneau « Formes » : la forme entre dans la barre du bas, ou en sort. Seule la barre est
  // redessinée : la galaxie, son zoom et sa rotation ne bougent pas.
  ACTIONS['barre'] = (rang) => {
    etat.prefs.dock = basculerBarre(barreDe(etat.prefs), Number(rang))
    ;(enregistrer(), (un('#dock').innerHTML = barreDuBas()), ajusterBarre(), panneauFormes())
  }
  // Lecture / pause : l'état de l'écran change, le réglage « Rotation à l'ouverture » n'est pas touché.
  ACTIONS['play'] = () => {
    ;((etat.rotation = etat.galaxie.play()), (un('[data-a=play]').innerHTML = icone(etat.rotation ? 'Pause' : 'Play')))
  }
}

// La barre du bas : un bouton par forme choisie (par défaut les trois de la 1.0), puis « Formes », qui ouvre la
// liste des huit et s'allume quand la forme affichée n'a pas son bouton, puis la rotation et le recentrage.
function barreDuBas() {
  let barre = barreDe(etat.prefs)
  return (
    barre.map((rang) => bouton('shape:' + rang, FORMES[rang][0], trv(FORMES[rang][1]), etat.prefs.shape === rang ? 'on' : '')).join('') +
    bouton('formes', 'Shapes', tr('Formes'), barre.includes(etat.prefs.shape) ? '' : 'on') +
    '<i></i>' +
    boutonIcone('play', etat.rotation ? 'Pause' : 'Play', tr('Rotation automatique')) +
    boutonIcone('reset', 'Scan', tr('Recentrer'))
  )
}

// Une barre trop longue pour tenir entre l'aide et le zoom passe en icônes : seule la forme affichée garde son nom,
// les autres le disent au survol. La barre d'origine n'est pas touchée.
function ajusterBarre() {
  let barre = un('#dock')
  if (!barre) return
  barre.classList.remove('compact')
  for (let b of barre.querySelectorAll('button:not(.ib)')) b.removeAttribute('title')
  let bords = Math.max(un('.zoom')?.offsetWidth || 0, un('.tip')?.offsetWidth || 0) + 56
  if (barreDe(etat.prefs).length <= 3 || barre.offsetWidth <= zonePrincipale.clientWidth - 2 * bords) return
  barre.classList.add('compact')
  for (let b of barre.querySelectorAll('button:not(.ib)')) b.title = b.textContent
}
window.addEventListener('resize', ajusterBarre)

export function dessinerUnivers() {
  ;((zonePrincipale.className = 'sky'), filtreUniversValide(etat.espace, etat.filtreUnivers) || (etat.filtreUnivers = ''))
  brancherActions()
  // On entre dans l'Univers (depuis une autre vue, ou au lancement) : la rotation repart selon le réglage enregistré.
  redessin || (etat.rotation = !!etat.prefs.automatic)
  // L'Univers référence tout : les notes de l'espace Notes et celles de l'espace IA (rangées par projet).
  let toutes = notesLisibles(),
    projets = etat.espace.projects || [],
    sansProjet = toutes.some((o) => rangementUnivers(o, etat.espace).id === 'ia'),
    // Exploration (vues/exploration.js) : filtres par date, étiquette, favoris, notes isolées, voisinage d'une note.
    t = explorer(filtrerUnivers(etat.espace, toutes, etat.filtreUnivers), toutes),
    e = [],
    n = new Set(),
    r = new Map(t.map((o) => [normaliser(o.title), o.id]))
  for (let o of t)
    for (let i of liensDe(o)) {
      let l = r.get(normaliser(i)),
        a = [o.id, l].sort().join(':')
      l && l !== o.id && !n.has(a) && (n.add(a), e.push([o.id, l]))
    }
  let s = groupesUnivers(etat.espace, t).map((groupe) => ({ ...groupe, name: nomRangement(groupe) }))
  ;((zonePrincipale.innerHTML =
    '<canvas aria-label="' +
    tr('Carte interactive des notes') +
    '"></canvas>' +
    enTete(
      etat.prefs.name,
      '<label class="glass picker">' +
        icone('Folder') +
        '<span class="cut">' +
        echapper(
          collectionParId(etat.filtreUnivers)?.name ||
            projetParId(etat.filtreUnivers)?.name ||
            (etat.filtreUnivers === 'ia'
              ? tr('Sans projet')
              : etat.filtreUnivers
                ? tr('Sans collection')
                : tr('Toutes les collections')),
        ) +
        '</span>' +
        icone('ChevronDown', 14) +
        '<select id="filter">' +
        optionsCollections(etat.filtreUnivers, tr('Toutes les collections')) +
        option('none', tr('Sans collection'), etat.filtreUnivers) +
        (projets.length || sansProjet
          ? '<optgroup label="' +
            tr('Projets') +
            '">' +
            projets.map((o) => option(o.id, o.name, etat.filtreUnivers)).join('') +
            (sansProjet ? option('ia', tr('Sans projet'), etat.filtreUnivers) : '') +
            '</optgroup>'
          : '') +
        '</select></label>' +
        barreExploration() +
        bouton('custom', 'SlidersHorizontal', tr('Personnaliser'), 'glass') +
        boutonIcone('focus', etat.immersif ? 'Minimize' : 'Maximize', tr('Vue immersive'), 'glass'),
      pluriel(t.length, 'note') + '   \xB7   ' + pluriel(e.length, 'lien'),
    ) +
    '<div id="dock" class="glass">' +
    barreDuBas() +
    '</div><div class="zoom glass">' +
    boutonIcone('out', 'Minus', tr('Réduire')) +
    bouton('reset', '', tr('{n} %', { n: 100 }), 'percent') +
    boutonIcone('in', 'Plus', tr('Agrandir')) +
    '</div><div class="tip">' +
    bouton('help', 'CircleHelp', tr('Aide'), '') +
    '</div><div id="panel"></div>' +
    (t.length
      ? ''
      : '<div class="noStars"><h2>' +
        tr('Ta première étoile') +
        '</h2><p>' +
        tr('Ajoute une note pour la voir apparaître ici.') +
        '</p>' +
        bouton('new', 'Plus', tr('Nouvelle note'), 'primary') +
        '</div>')),
    (un('#filter').onchange = (o) => {
      ;((etat.filtreUnivers = o.target.value), afficherUnivers())
    }),
    (etat.galaxie = creerGalaxie(un('canvas'), s, e, etat.prefs, {
      zoom: (o) => (un('.percent').textContent = tr('{n} %', { n: o })),
      pick: apercuNote,
      enter: entrerDansLaCollection,
      rotation: etat.rotation,
      // La rotation se repose sous une fenêtre de l'app, et attend le réveil si Lyra est au second plan.
      repos: () => !!etat.genreFenetre,
      endormie: !!etat.arrierePlan,
    })))
  ;(brancherExploration(), ajusterBarre())
}

// Redessine l'Univers sans le quitter : la rotation garde son état (en marche ou en pause).
export function afficherUnivers() {
  redessin = !0
  try {
    ;(nettoyerVue(), appliquerApparence(), dessinerVolet(), dessinerUnivers())
  } finally {
    redessin = !1
  }
}

// Double-clic sur une étoile : l'Univers se resserre sur la collection (ou le projet) de la note,
// comme avec le sélecteur du haut, qui permet d'en ressortir.
function entrerDansLaCollection(note) {
  let rangement = rangementUnivers(note, etat.espace).id
  rangement !== etat.filtreUnivers && ((etat.filtreUnivers = rangement), afficherUnivers())
}

export function apercuNote(t) {
  let e = un('#panel')
  if (((e.innerHTML = ''), !t)) return
  let n = rangementUnivers(t, etat.espace)
  e.innerHTML =
    '<div class="popover"><header><small style="color:' +
    (n.id === 'none' || n.id === 'ia' ? '#d1ccee' : n.color) +
    '">' +
    echapper(nomRangement(n)) +
    '</small>' +
    boutonIcone('dismiss', 'X', tr('Fermer'), 'push') +
    '</header><h2>' +
    echapper(titreDe(t)) +
    '</h2><p>' +
    echapper(texteDe(t).slice(0, 210)) +
    '</p>' +
    bouton('open:' + t.id, 'ArrowRight', tr('Ouvrir la note'), 'primary') +
    actionsApercu(t) +
    '</div>'
}

// La liste des huit formes, dans le panneau : la forme courante est marquée. Au bout de chaque ligne, un − retire
// la forme de la barre du bas si elle y est, un + l'y ajoute.
export function panneauFormes() {
  let barre = barreDe(etat.prefs)
  un('#panel').innerHTML =
    '<div class="popover formes"><header><h2>' +
    tr('Formes') +
    '</h2>' +
    boutonIcone('dismiss', 'X', tr('Fermer'), 'push') +
    '</header>' +
    FORMES.map(
      ([o, i], l) =>
        '<div class="ligne">' +
        bouton('forme:' + l, o, trv(i), 'nav' + (etat.prefs.shape === l ? ' chosen' : '')) +
        (barre.includes(l)
          ? boutonIcone('barre:' + l, 'Minus', tr('Retirer de la barre du bas'))
          : boutonIcone('barre:' + l, 'Plus', tr('Ajouter à la barre du bas'))) +
        '</div>',
    ).join('') +
    '<small>' +
    tr('+ ajoute une forme à la barre du bas, − la retire.') +
    '</small></div>'
}

// Un curseur de la 2.3 : ses bornes et son pas viennent de univers/reglages.js.
const curseurUnivers = (cle, nom) => reglageCurseur(cle, nom, ...BORNES_UNIVERS[cle], PAS_UNIVERS[cle])

export function panneauPersonnaliser() {
  let courante = ambianceCourante(etat.prefs, REGLAGES_DEFAUT),
    hauteur = un('#panel .popover')?.scrollTop || 0
  un('#panel').innerHTML =
    '<div class="popover"><header><h2>' +
    tr('Personnaliser') +
    '</h2>' +
    boutonIcone('dismiss', 'X', tr('Fermer'), 'push') +
    '</header>' +
    reglageChoix(
      'palette',
      tr('Couleurs'),
      ['Collections', '\xC9meraude', 'Argent', 'Aurore'].map((palette) => [palette, trv(palette)]),
    ) +
    reglageCurseur('dust', tr('Poussière d’étoiles'), 0, 100) +
    reglageCurseur('lines', tr('Intensité des liens'), 0, 100) +
    reglageCase('labels', tr('Noms des notes')) +
    reglageCase('stars', tr('Fond étoilé')) +
    reglageCase('automatic', tr('Rotation à l’ouverture')) +
    // Réglages de la 2.3. L'ambiance pose d'un coup tous les réglages d'apparence ; elle se déduit des réglages courants.
    '<label class="pref">' +
    tr('Ambiance') +
    '<select id="ambiance">' +
    (courante ? '' : option('', tr('Personnalisée'), courante)) +
    AMBIANCES.map(([nom]) => option(nom, trv(nom), courante)).join('') +
    '</select></label>' +
    curseurUnivers('glow', tr('Éclat des étoiles')) +
    curseurUnivers('starSize', tr('Taille des étoiles')) +
    curseurUnivers('spread', tr('Écartement des notes')) +
    curseurUnivers('linkWidth', tr('Épaisseur des liens')) +
    curseurUnivers('depth', tr('Profondeur 3D')) +
    curseurUnivers('speed', tr('Vitesse de rotation')).replace(/<output>.*?<\/output>/, '<output>' + vitesseLisible(etat.prefs.speed) + '</output>') +
    reglageChoix('fps', tr('Fluidité de la rotation'), [
      [60, tr('Fluide (60 images/s)')],
      [30, tr('Légère (30 images/s)')],
    ]) +
    reglageCase('liveBackdrop', tr('Fond animé')) +
    reglageCase('eco', tr('Mode économie d’énergie')) +
    '</div>'
  un('#panel .popover').scrollTop = hauteur
  un('#ambiance').onchange = (o) => poserAmbiance(o.target.value)
}

// Pose tous les réglages d'une ambiance d'un coup, puis redessine le panneau avec ses nouvelles valeurs.
function poserAmbiance(nom) {
  let valeurs = valeursAmbiance(nom, REGLAGES_DEFAUT)
  valeurs && (Object.assign(etat.prefs, valeurs), enregistrer(), etat.galaxie.refresh(), panneauPersonnaliser())
}

// Après chaque réglage changé dans le panneau (reglages.js l'a déjà enregistré, l'événement remonte ensuite jusqu'ici) :
// la vitesse s'affiche en « ×2,5 », et l'ambiance affichée suit les réglages.
window.addEventListener('input', (o) => {
  let ambiance = un('#ambiance')
  if (!ambiance || !o.target.dataset?.pref) return
  o.target.dataset.pref === 'speed' && (un('output', o.target.parentElement).textContent = vitesseLisible(etat.prefs.speed))
  let courante = ambianceCourante(etat.prefs, REGLAGES_DEFAUT)
  courante || un('option[value=""]', ambiance) || ambiance.insertAdjacentHTML('afterbegin', option('', tr('Personnalisée'), ''))
  ambiance.value = courante
})

export function aideUnivers() {
  ouvrirFenetre(
    tr('Explorer Lyra'),
    '<p>' +
      tr(
        'Les points lumineux représentent tes notes. Clique sur un point pour le lire, double-clique pour entrer dans sa collection. Fais glisser la carte pour la tourner et utilise le défilement pour zoomer. Les particules fines sont décoratives.',
      ) +
      '</p><p>' +
      tr(
        'Dans une note, tape <b>/</b> au début d’une ligne pour insérer un bloc. Écris <b>[[Titre]]</b> pour relier deux notes. Utilise des titres uniques.',
      ) +
      '</p><p>' +
      tr('Protège un fil personnel ou une note avec le cadenas. Les messages sont conservés sur ce Mac.') +
      '</p><p>⌘ N &nbsp; ' +
      tr('Nouvelle note') +
      ' &nbsp; \xB7 &nbsp; ⌘ K &nbsp; ' +
      tr('Recherche') +
      ' &nbsp; \xB7 &nbsp; ⌘ , &nbsp; ' +
      tr('Réglages') +
      '</p>' +
      bouton('tab:Donn\xE9es', 'Database', tr('Gérer mes données et les exemples'), 'soft'),
    'wide',
  )
}
