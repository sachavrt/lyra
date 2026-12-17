// La mise en forme d'un paquet pour la publication : elle refuse ce qu'aucune app n'installerait.
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { creerCle, reconnait } from '../../outils/cle-signature.mjs'
import { publier } from '../../outils/publier-paquet.mjs'

const RACINE = path.resolve(__dirname, '../..')
const temp = (nom) => fs.mkdtempSync(path.join(os.tmpdir(), nom))

// Un paquet 2.0.1 signé par une clé jetable. Rend { dossier, clePublique }.
function paquetSigne() {
  const fabrique = temp('lyra-pub-')
  const fichierCle = path.join(temp('lyra-cle-'), 'cle.pem')
  const clePublique = creerCle(fichierCle)
  execFileSync('node', ['outils/paquet.mjs', '2.0.1', 'Essai', '--vers', fabrique, '--depuis', 'tests/jeux/interface-cassee'], {
    cwd: RACINE,
    env: { ...process.env, LYRA_CLE_SIGNATURE: fichierCle },
    stdio: 'ignore',
  })
  return { dossier: path.join(fabrique, '2.0.1'), clePublique }
}

describe('publication d’un paquet', () => {
  it('écrit le paquet en un seul fichier et l’annonce, quand la signature est celle de la clé attendue', () => {
    const { dossier, clePublique } = paquetSigne()
    const sortie = temp('lyra-sortie-')
    const r = publier(dossier, sortie, { clePublique })
    const publie = JSON.parse(fs.readFileSync(r.paquet, 'utf8'))
    expect(publie.format).toBe(1)
    expect(publie.manifeste).toBe(fs.readFileSync(path.join(dossier, 'manifeste.json'), 'utf8'))
    expect(reconnait(clePublique, Buffer.from(publie.manifeste), publie.signature)).toBe(true)
    expect(Object.keys(publie.fichiers).sort()).toEqual(Object.keys(JSON.parse(publie.manifeste).fichiers).sort())
    expect(publie.fichiers['manifeste.sig']).toBeUndefined()
    expect(JSON.parse(fs.readFileSync(r.annonce, 'utf8'))).toEqual({ version: '2.0.1', coqueMin: '2.0.0' })
  })

  it('refuse un paquet signé par une autre clé que celle que l’app reconnaît', () => {
    const { dossier } = paquetSigne()
    const autre = creerCle(path.join(temp('lyra-cle-'), 'autre.pem'))
    const sortie = temp('lyra-sortie-')
    expect(() => publier(dossier, sortie, { clePublique: autre })).toThrow(/autre clé/)
    // Par défaut, la clé attendue est celle de Coque.swift : une clé jetable n'est pas elle.
    expect(() => publier(dossier, sortie)).toThrow(/autre clé/)
    expect(fs.readdirSync(sortie)).toEqual([])
  })

  it('refuse un paquet sans signature, ou dont le manifeste a changé depuis', () => {
    const { dossier, clePublique } = paquetSigne()
    const sortie = temp('lyra-sortie-')
    fs.appendFileSync(path.join(dossier, 'manifeste.json'), ' ')
    expect(() => publier(dossier, sortie, { clePublique })).toThrow(/autre clé/)
    fs.rmSync(path.join(dossier, 'manifeste.sig'))
    expect(() => publier(dossier, sortie, { clePublique })).toThrow(/non signé/)
  })
})
