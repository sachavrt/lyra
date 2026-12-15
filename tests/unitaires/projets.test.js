// Les projets de l'espace IA : création, modification à la main, déplacement de notes entre les deux espaces.
import { test, expect } from 'vitest'
import {
  nouveauProjet,
  modifierProjet,
  deplacerVersProjet,
  renvoyerDansNotes,
  retirerProjet,
  racinesVides,
  lireChemins,
} from '../../interface/src/ia/projets.js'

const ID = (n) => String(n).padStart(24, '0')
const espace = () => ({ version: 2, folders: [], notes: [], prefs: {}, projects: [] })

test('un projet neuf a tous ses champs, un identifiant de 24 caractères hexadécimaux et rien de modifié à la main', () => {
  const e = espace()
  const p = nouveauProjet(e, { name: '  Projet Alpha ' })
  expect(e.projects).toEqual([p])
  expect(p.id).toMatch(/^[a-f0-9]{24}$/)
  expect(p).toMatchObject({ name: 'Projet Alpha', status: 'en-cours', summary: '', links: [], roots: racinesVides(), editedFields: [] })
  expect(p.color).toMatch(/^#[0-9a-f]{6}$/)
  expect('path' in p).toBe(false)
})

test('deux projets de suite ne prennent pas la même couleur', () => {
  const e = espace()
  expect(nouveauProjet(e, { name: 'A' }).color).not.toBe(nouveauProjet(e, { name: 'B' }).color)
})

test('un espace sans tableau projects en reçoit un', () => {
  const e = { notes: [] }
  nouveauProjet(e, { name: 'A' })
  expect(e.projects.length).toBe(1)
})

test('modifier un champ à la main l’inscrit dans editedFields, une seule fois, et seulement s’il change', () => {
  const p = nouveauProjet(espace(), { name: 'A', summary: 'Résumé' })
  expect(modifierProjet(p, { name: 'A', summary: 'Autre résumé', status: 'en-pause' })).toEqual(['status', 'summary'])
  expect(p.editedFields).toEqual(['status', 'summary'])
  modifierProjet(p, { summary: 'Encore un autre' })
  expect(p.editedFields).toEqual(['status', 'summary'])
  expect(p).toMatchObject({ name: 'A', summary: 'Encore un autre', status: 'en-pause' })
})

test('une modification qui ne vient pas de l’utilisateur n’inscrit rien', () => {
  const p = nouveauProjet(espace(), { name: 'A' })
  modifierProjet(p, { summary: 'Venu d’un dépôt' }, { aLaMain: false })
  expect(p.summary).toBe('Venu d’un dépôt')
  expect(p.editedFields).toEqual([])
})

test('un statut ou une couleur inconnus sont ignorés ; un dossier vidé retire le champ', () => {
  const p = nouveauProjet(espace(), { name: 'A', path: '/tmp/a' })
  const couleur = p.color
  modifierProjet(p, { status: 'abandonné', color: 'rouge', path: '' })
  expect(p.status).toBe('en-cours')
  expect(p.color).toBe(couleur)
  expect('path' in p).toBe(false)
  expect(p.editedFields).toEqual(['path'])
})

test('les racines et les liens se comparent par leur contenu', () => {
  const p = nouveauProjet(espace(), { name: 'A' })
  expect(modifierProjet(p, { roots: racinesVides(), links: [] })).toEqual([])
  expect(modifierProjet(p, { roots: { ...racinesVides(), skills: ['/tmp/a/skills'] } })).toEqual(['roots'])
  expect(p.roots.skills).toEqual(['/tmp/a/skills'])
})

test('déplacer vers un projet : la note passe dans l’espace IA et quitte sa collection', () => {
  const p = nouveauProjet(espace(), { name: 'A' })
  const n = { id: ID(1), title: 'T', tags: ['x'], body: '', folder: ID(9), edited: 5, fav: true }
  deplacerVersProjet([n], p)
  expect(n).toEqual({ id: ID(1), title: 'T', tags: ['x'], body: '', folder: '', edited: 5, fav: true, space: 'ia', project: p.id })
})

test('une note verrouillée se déplace par ses champs en clair, son contenu chiffré n’est pas touché', () => {
  const p = nouveauProjet(espace(), { name: 'A' })
  const n = { id: ID(1), edited: 5, chat: false, salt: 's', iv: 'i', box: 'b' }
  deplacerVersProjet([n], p)
  expect(n).toEqual({ id: ID(1), edited: 5, chat: false, salt: 's', iv: 'i', box: 'b', space: 'ia', project: p.id })
})

test('une conversation ne se déplace pas vers un projet', () => {
  const p = nouveauProjet(espace(), { name: 'A' })
  const n = { id: ID(1), title: 'Fil', tags: [], body: '', folder: '', edited: 5, chat: true, msgs: [] }
  expect(deplacerVersProjet([n], p)).toBe(0)
  expect(n.space).toBeUndefined()
})

test('renvoyer dans Notes : la note revient dans l’espace Notes, sans projet, auteur et origine gardés', () => {
  const n = { id: ID(1), title: 'T', tags: [], body: '', folder: '', edited: 5, space: 'ia', project: ID(7), author: 'claude', source: { type: 'depot', id: 'd' } }
  renvoyerDansNotes([n])
  expect(n).toEqual({ id: ID(1), title: 'T', tags: [], body: '', folder: '', edited: 5, space: 'notes', author: 'claude', source: { type: 'depot', id: 'd' } })
})

test('retirer un projet renvoie ses notes dans Notes, corbeille comprise, et ne touche pas aux autres', () => {
  const e = espace()
  const a = nouveauProjet(e, { name: 'A' }), b = nouveauProjet(e, { name: 'B' })
  e.notes = [
    { id: ID(1), space: 'ia', project: a.id },
    { id: ID(2), space: 'ia', project: a.id, deleted: true },
    { id: ID(3), space: 'ia', project: b.id },
  ]
  retirerProjet(e, a.id)
  expect(e.projects).toEqual([b])
  expect(e.notes).toEqual([
    { id: ID(1), space: 'notes' },
    { id: ID(2), space: 'notes', deleted: true },
    { id: ID(3), space: 'ia', project: b.id },
  ])
})

test('lireChemins : un chemin par ligne, espaces et doublons retirés', () => {
  expect(lireChemins(' ~/a/b \n\n/c/d\n~/a/b\n')).toEqual(['~/a/b', '/c/d'])
})
