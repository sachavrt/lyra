// @vitest-environment jsdom
import { test, expect, beforeAll } from 'vitest'

let etatMisesAJour, sectionMisesAJour, chercherEnLigne
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ etatMisesAJour, sectionMisesAJour, chercherEnLigne } = await import('../../interface/src/misesajour.js'))
  // Ces tests lisent les textes français : sans espace ouvert, l'interface parlerait anglais.
  ;(await import('../../interface/src/etat.js')).etat.prefs = { lang: 'fr' }
})

const manifeste = (version, nouveautes) => ({ version, date: '2026-12-13', nouveautes, coqueMin: '2.0.0', format: 2, fichiers: {} })

test('assemble les informations de la coque et la mise à jour disponible', async () => {
  const reponses = {
    info: JSON.stringify({ coque: '2.0.0', interface: '2.0.0', format: 2, precedente: null, historique: [manifeste('2.0.0', ['Socle'])] }),
    majChercher: JSON.stringify(manifeste('2.0.1', ['Import Notion'])),
  }
  const e = await etatMisesAJour({ natif: true, appel: async act => reponses[act] })
  expect(e).toMatchObject({ horsApp: false, coque: '2.0.0', interface: '2.0.0', precedente: null })
  expect(e.disponible.version).toBe('2.0.1')
  expect(e.historique.map(m => m.version)).toEqual(['2.0.0'])
})

test('aucune mise à jour : disponible vaut null', async () => {
  const e = await etatMisesAJour({ natif: true, appel: async act => (act === 'info' ? JSON.stringify({ coque: '2.0.0', interface: '2.0.0', format: 2, precedente: '1.9.0', historique: [] }) : '') })
  expect(e.disponible).toBeNull()
  expect(e.precedente).toBe('1.9.0')
})

test('hors de l’app, rien n’est demandé à la coque', async () => {
  let appels = 0
  const e = await etatMisesAJour({ natif: false, appel: async () => { appels++ } })
  expect(e).toMatchObject({ horsApp: true, disponible: null, historique: [] })
  expect(appels).toBe(0)
  expect(sectionMisesAJour(e)).toContain('Mises à jour indisponibles hors de l’app.')
})

test('la section affiche la version, les nouveautés et les bons boutons', () => {
  const html = sectionMisesAJour({ horsApp: false, coque: '2.0.0', interface: '2.0.0', precedente: null,
    disponible: manifeste('2.0.1', ['Import <Notion>']), historique: [manifeste('2.0.0', ['Socle'])] })
  expect(html).toContain('Version 2.0.0')
  expect(html).toContain('Lyra 2.0.1 est disponible')
  expect(html).toContain('Import &lt;Notion&gt;')
  expect(html).toContain('data-a="majInstaller"')
  expect(html).toContain('Socle')
  expect(html).toMatch(/data-a="majRevenir"[^>]*disabled/)
  const aJour = sectionMisesAJour({ horsApp: false, coque: '2.0.0', interface: '2.0.1', precedente: '2.0.0', disponible: null, historique: [] })
  expect(aJour).toContain('Lyra est à jour.')
  expect(aJour).not.toContain('data-a="majInstaller"')
  expect(aJour).not.toMatch(/data-a="majRevenir"[^>]*disabled/)
})

// --- 2.4.0 : recherche en ligne, à la demande (coque 2.4.0 seulement) ---

const infos = (plus = {}) => JSON.stringify({ coque: '2.4.0', interface: '2.4.0', format: 2, precedente: null, historique: [], ...plus })
const aJour = (plus = {}) => ({ horsApp: false, coque: '2.4.0', interface: '2.4.0', precedente: null, disponible: null, historique: [], enLigne: true, ...plus })

test('une coque ancienne n’annonce pas la recherche en ligne : rien de neuf n’est affiché', async () => {
  const e = await etatMisesAJour({ natif: true, appel: async act => (act === 'info' ? JSON.stringify({ coque: '2.2.0', interface: '2.4.0', format: 2, precedente: null, historique: [] }) : '') })
  expect(e.enLigne).toBe(false)
  const html = sectionMisesAJour(e)
  expect(html).not.toContain('majEnLigne')
  expect(html).not.toContain('github.com')
  expect(html).toContain('data-a="majChercher"')
})

test('la coque 2.4.0 annonce la recherche en ligne : le bouton et la phrase sur github.com apparaissent', async () => {
  const e = await etatMisesAJour({ natif: true, appel: async act => (act === 'info' ? infos({ enLigne: true }) : '') })
  expect(e.enLigne).toBe(true)
  const html = sectionMisesAJour(e)
  expect(html).toMatch(/<button[^>]*data-a="majEnLigne"[^>]*>Rechercher en ligne<\/button>/)
  expect(html).not.toMatch(/data-a="majEnLigne"[^>]*disabled/)
  expect(html).toContain('github.com')
  expect(html).toContain('Rien d’autre n’est envoyé')
  // Le bouton local reste.
  expect(html).toContain('data-a="majChercher"')
})

test('une mise à jour déjà déposée sur le Mac passe avant : pas de recherche en ligne proposée', () => {
  const html = sectionMisesAJour(aJour({ disponible: manifeste('2.4.1', ['Correctif']) }))
  expect(html).toContain('data-a="majInstaller"')
  expect(html).not.toContain('majEnLigne')
})

test('pendant la recherche, le bouton est désactivé et dit « Recherche… »', () => {
  const html = sectionMisesAJour(aJour(), { etat: 'recherche' })
  expect(html).toMatch(/<button[^>]*data-a="majEnLigne"[^>]*disabled[^>]*>Recherche…<\/button>/)
})

test('chaque réponse de la recherche en ligne a sa phrase', () => {
  expect(sectionMisesAJour(aJour(), { etat: 'aJour' })).toContain('Aucune version plus récente en ligne.')
  expect(sectionMisesAJour(aJour(), { etat: 'injoignable' })).toContain('GitHub ne répond pas.')
  expect(sectionMisesAJour(aJour(), { etat: 'erreur' })).toContain('La recherche en ligne n’a pas abouti.')
  const refusee = sectionMisesAJour(aJour(), { etat: 'refusee', raison: 'empreinte <fausse>' })
  expect(refusee).toContain('La mise à jour téléchargée a été refusée : empreinte &lt;fausse&gt;')
  // Après une réponse, on peut chercher de nouveau.
  expect(refusee).not.toMatch(/data-a="majEnLigne"[^>]*disabled/)
})

test('une version qui demande une app plus récente : la phrase et le bouton vers la page de téléchargement', () => {
  const html = sectionMisesAJour(aJour(), { etat: 'appRequise', version: '2.5.0<' })
  expect(html).toContain('Lyra 2.5.0&lt; demande une app plus récente')
  expect(html).toMatch(/<button[^>]*data-a="majOuvrirPage"[^>]*>.*Ouvrir la page de téléchargement<\/button>/)
  // Une version plus récente existe : l'écran ne dit plus que Lyra est à jour.
  expect(html).not.toContain('Lyra est à jour.')
  expect(sectionMisesAJour(aJour(), { etat: 'aJour' })).toContain('Lyra est à jour.')
  // Sans cette réponse, pas de bouton vers la page.
  expect(sectionMisesAJour(aJour(), { etat: 'aJour' })).not.toContain('majOuvrirPage')
})

test('chercherEnLigne rend la réponse de la coque, et « erreur » pour tout ce qui n’en est pas une', async () => {
  const actes = []
  const avec = (reponse) => chercherEnLigne({ appel: async act => { actes.push(act); if (reponse instanceof Error) throw reponse; return reponse } })
  expect(await avec('{"etat":"aJour"}')).toEqual({ etat: 'aJour' })
  expect(actes).toEqual(['majEnLigne'])
  expect(await avec('{"etat":"disponible","version":"2.4.1"}')).toEqual({ etat: 'disponible', version: '2.4.1' })
  expect(await avec('{"etat":"appRequise","version":"2.5.0"}')).toEqual({ etat: 'appRequise', version: '2.5.0' })
  expect(await avec('{"etat":"injoignable"}')).toEqual({ etat: 'injoignable' })
  expect(await avec('{"etat":"refusee","raison":"empreinte"}')).toEqual({ etat: 'refusee', raison: 'empreinte' })
  expect(await avec('{"etat":"autre"}')).toEqual({ etat: 'erreur' })
  expect(await avec('pas du JSON')).toEqual({ etat: 'erreur' })
  expect(await avec('null')).toEqual({ etat: 'erreur' })
  expect(await avec(new Error('Commande inconnue'))).toEqual({ etat: 'erreur' })
})
