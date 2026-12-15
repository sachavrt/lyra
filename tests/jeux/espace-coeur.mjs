// Jeu d'essai du chantier « cœur » (2.3) : le jeu d'exemples, complété de ce qui lui manque pour remplir tous les
// écrans du cœur — une conversation avec un message, une conversation vide, une page de journal, une note à la
// corbeille, un favori. Tout est synthétique. Sans langue, l'espace s'ouvre en français, comme un espace d'avant la traduction.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const EXEMPLES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'espace-exemples.json')
const ID = (n) => n.toString(16).padStart(24, '0')

export const CONVERSATION = ID(0xc1)
export const CONVERSATION_VIDE = ID(0xc2)

// Rend le texte de l'espace (ce que lit l'interface). `lang` : 'en', 'fr', ou rien.
export function espaceCoeur(lang) {
  const espace = JSON.parse(fs.readFileSync(EXEMPLES, 'utf8'))
  const base = { tags: [], body: '', folder: '', edited: Date.parse('2026-12-12T09:00:00+01:00') }
  espace.notes[0].deleted = true
  espace.notes[1].fav = true
  espace.notes.push(
    { ...base, id: CONVERSATION, title: 'Fil du matin', chat: true, msgs: [{ text: 'Premier message du fil', time: base.edited }] },
    { ...base, id: CONVERSATION_VIDE, title: 'Fil sans message', chat: true, msgs: [] },
    { ...base, id: ID(0xd1), title: 'Samedi au calme', day: '2026-12-12', body: '<p>Une page du journal.</p>' },
  )
  if (lang) espace.prefs.lang = lang
  // Un espace passé à l'anglais porte le nom par défaut anglais de l'univers.
  if (lang === 'en') espace.prefs.name = 'My universe'
  return JSON.stringify(espace)
}
