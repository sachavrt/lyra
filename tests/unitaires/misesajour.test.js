// @vitest-environment jsdom
import { test, expect, beforeAll } from 'vitest'

let etatMisesAJour, sectionMisesAJour
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ etatMisesAJour, sectionMisesAJour } = await import('../../interface/src/misesajour.js'))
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
