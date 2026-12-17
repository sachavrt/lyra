// @vitest-environment jsdom
// Réglages → Données : le dossier de secours (coque 2.4.0). Une coque plus ancienne ne le connaît pas : rien n'est affiché.
import { test, expect, beforeAll } from 'vitest'

let etatSecours, sectionSecours, demanderSecours, etat
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ etatSecours, sectionSecours, demanderSecours } = await import('../../interface/src/vues/secours.js'))
  ;({ etat } = await import('../../interface/src/etat.js'))
  etat.prefs = { lang: 'fr' }
})

const infos = (plus = {}) => JSON.stringify({ coque: '2.4.0', interface: '2.4.0', format: 2, precedente: null, historique: [], ...plus })
const coque = (reponses) => {
  const actes = []
  const appel = async (act) => {
    actes.push(act)
    const r = reponses[act]
    if (r === undefined) throw new Error('Commande inconnue')
    if (r instanceof Error) throw r
    return r
  }
  return { appel, actes }
}
const ALLUME = { dossier: '/Volumes/Nuage/Lyra <secours>', derniere: '2026-12-16', copies: 3, erreur: null }

test('hors de l’app, rien n’est demandé et rien n’est affiché', async () => {
  const { appel, actes } = coque({})
  const e = await etatSecours({ natif: false, appel })
  expect(e).toEqual({ visible: false })
  expect(actes).toEqual([])
  expect(sectionSecours(e)).toBe('')
})

test('une coque ancienne n’annonce pas le dossier de secours : la section reste vide, sans erreur', async () => {
  const { appel, actes } = coque({ info: JSON.stringify({ coque: '2.2.0', interface: '2.4.0', format: 2, precedente: null, historique: [] }) })
  const e = await etatSecours({ natif: true, appel })
  expect(e).toEqual({ visible: false })
  // L'acte que cette coque ne connaît pas n'est même pas tenté.
  expect(actes).toEqual(['info'])
  expect(sectionSecours(e)).toBe('')
})

test('une coque qui l’annonce mais répond mal : la section reste vide plutôt que de casser les Réglages', async () => {
  expect(await etatSecours({ natif: true, appel: coque({ info: infos({ secours: true }) }).appel })).toEqual({ visible: false })
  expect(await etatSecours({ natif: true, appel: coque({ info: infos({ secours: true }), secoursInfo: 'pas du JSON' }).appel })).toEqual({ visible: false })
  expect(await etatSecours({ natif: true, appel: coque({ info: new Error('panne') }).appel })).toEqual({ visible: false })
})

test('éteint : l’explication, les deux mises en garde et le bouton pour choisir un dossier', async () => {
  const e = await etatSecours({ natif: true, appel: coque({ info: infos({ secours: true }), secoursInfo: '{"dossier":null,"derniere":null,"copies":0,"erreur":null}' }).appel })
  expect(e).toEqual({ visible: true, dossier: null, derniere: null, copies: 0, erreur: null })
  const html = sectionSecours(e)
  expect(html).toContain('Dossier de secours')
  expect(html).toContain('une copie de tes notes dans un dossier de ton choix')
  expect(html).toContain('la copie quitte ton Mac')
  expect(html).toContain('Hors IA')
  expect(html).toContain('ne se rouvrent que sur ce Mac')
  expect(html).toContain('protégées que par leur code')
  expect(html).toMatch(/<button[^>]*data-a="secoursChoisir"[^>]*>.*Choisir un dossier…<\/button>/)
  expect(html).not.toContain('secoursArreter')
  expect(html).not.toContain('secoursMaintenant')
})

test('allumé : le chemin, la dernière copie, le nombre de copies, les mises en garde et les trois boutons', () => {
  const html = sectionSecours({ visible: true, ...ALLUME })
  expect(html).toContain('/Volumes/Nuage/Lyra &lt;secours&gt;')
  expect(html).toContain('Dernière copie : 16 décembre 2026')
  expect(html).toContain('3 copies dans ce dossier')
  expect(html).toContain('ne se rouvrent que sur ce Mac')
  expect(html).toContain('protégées que par leur code')
  expect(html).toMatch(/<button[^>]*data-a="secoursMaintenant"[^>]*>.*Copier maintenant<\/button>/)
  expect(html).toMatch(/<button[^>]*data-a="secoursChoisir"[^>]*>.*Changer de dossier…<\/button>/)
  expect(html).toMatch(/<button[^>]*data-a="secoursArreter"[^>]*>.*Arrêter les copies<\/button>/)
  expect(html).not.toContain('Choisir un dossier…')
  expect(html).not.toContain('n’a pas pu être faite')
})

test('allumé sans copie encore, ou avec une seule : la phrase suit', () => {
  expect(sectionSecours({ visible: true, dossier: '/d', derniere: null, copies: 0, erreur: null })).toContain('Aucune copie pour l’instant.')
  const une = sectionSecours({ visible: true, dossier: '/d', derniere: '2026-12-16', copies: 1, erreur: null })
  expect(une).toContain('1 copie dans ce dossier')
  expect(une).not.toContain('1 copies')
})

test('une copie qui a échoué : la raison donnée par la coque est affichée, échappée', () => {
  const html = sectionSecours({ visible: true, ...ALLUME, erreur: 'Le dossier <Nuage> est introuvable.' })
  expect(html).toContain('La dernière copie n’a pas pu être faite : Le dossier &lt;Nuage&gt; est introuvable.')
  // Le reste de l'état reste visible : on peut changer de dossier ou réessayer.
  expect(html).toContain('data-a="secoursMaintenant"')
  expect(html).toContain('data-a="secoursChoisir"')
})

test('en anglais : « Backup folder », « Off AI », « passcode »', () => {
  etat.prefs = { lang: 'en' }
  try {
    const eteint = sectionSecours({ visible: true, dossier: null, derniere: null, copies: 0, erreur: null })
    expect(eteint).toContain('Backup folder')
    expect(eteint).toContain('Off AI')
    expect(eteint).toContain('passcode')
    expect(eteint).toContain('Choose a folder…')
    const allume = sectionSecours({ visible: true, ...ALLUME })
    expect(allume).toContain('Last copy: December 16, 2026')
    expect(allume).toContain('3 copies in this folder')
    expect(allume).toContain('Copy now')
    expect(sectionSecours({ visible: true, ...ALLUME, copies: 1 })).toContain('1 copy in this folder')
  } finally {
    etat.prefs = { lang: 'fr' }
  }
})

test('choisir un dossier : la réponse de la coque devient l’état affiché', async () => {
  const { appel, actes } = coque({ secoursChoisir: JSON.stringify(ALLUME) })
  expect(await demanderSecours('secoursChoisir', { appel })).toEqual({ visible: true, ...ALLUME })
  expect(actes).toEqual(['secoursChoisir'])
})

test('panneau annulé (réponse vide) : rien ne change', async () => {
  expect(await demanderSecours('secoursChoisir', { appel: coque({ secoursChoisir: '' }).appel })).toBeNull()
})

test('copier maintenant et arrêter rendent le nouvel état ; une réponse abîmée est normalisée', async () => {
  expect(await demanderSecours('secoursMaintenant', { appel: coque({ secoursMaintenant: JSON.stringify({ ...ALLUME, copies: 4 }) }).appel })).toMatchObject({ visible: true, copies: 4 })
  expect(await demanderSecours('secoursArreter', { appel: coque({ secoursArreter: '{"dossier":null,"derniere":null,"copies":0,"erreur":null}' }).appel })).toEqual({ visible: true, dossier: null, derniere: null, copies: 0, erreur: null })
  // Champs manquants ou de mauvais type : jamais de « undefined » ni de date inventée à l'écran.
  const abime = await demanderSecours('secoursMaintenant', { appel: coque({ secoursMaintenant: '{"dossier":"/d","derniere":"hier","copies":"beaucoup"}' }).appel })
  expect(abime).toEqual({ visible: true, dossier: '/d', derniere: null, copies: 0, erreur: null })
})

test('une action que la coque refuse remonte son message', async () => {
  await expect(demanderSecours('secoursMaintenant', { appel: coque({ secoursMaintenant: new Error('Disque plein') }).appel })).rejects.toThrow('Disque plein')
  // Un acte qui n'est pas du dossier de secours n'est jamais envoyé.
  const { appel, actes } = coque({ write: 'ok' })
  await expect(demanderSecours('write', { appel })).rejects.toThrow()
  expect(actes).toEqual([])
})
