// Coque simulée pour l'espace IA : un petit disque en mémoire (fichiers de structure du projet « Atlas »,
// boîte de dépôt), et le relevé des messages reçus dans window.__actes. Injectée dans la page avant ses scripts.
// Tout est synthétique. La vraie logique (garde-fous compris) est dans LyraCore et ses tests Swift.
export function fausseCoqueIA() {
  const D = '/Users/essai/projets/atlas'
  const MEMOIRE = '/Users/essai/.claude/projects/-Users-essai-projets-atlas/memory'
  const PLUGIN = '/Users/essai/.claude/plugins/cache/outillage/skills'
  window.__actes = []
  window.__disque = {
    [D + '/CLAUDE.md']: '# Atlas\n\nApplication de cartes hors ligne.\n\n## Règles\n\n- Lancer les tests avant chaque commit.\n- Ne jamais modifier le format des tuiles sans mesure.\n',
    [D + '/AGENTS.md']: '# Agents\n\nUn relecteur vérifie chaque changement du moteur.\n',
    [D + '/.claude/skills/mesurer-tuiles/SKILL.md']: '---\nname: mesurer-tuiles\ndescription: Mesure le temps de chargement des tuiles sur le jeu d’essai.\n---\n\n# Mesurer les tuiles\n\n1. Lancer le banc de mesure.\n2. Noter le temps médian.\n3. Comparer à la mesure précédente.\n',
    [D + '/.claude/skills/publier-carte/SKILL.md']: '---\nname: publier-carte\ndescription: Prépare une carte pour la publication.\n---\n\n# Publier une carte\n\nVérifier la légende, puis exporter.\n',
    [PLUGIN + '/relecture/SKILL.md']: '---\nname: relecture\ndescription: Relit un changement avant fusion.\n---\n\nFourni par un plugin.\n',
    [D + '/.claude/agents/relecteur.md']: '---\nname: relecteur\ndescription: Relit les changements du moteur de tuiles.\n---\n\nTu relis le code avec soin.\n',
    [MEMOIRE + '/MEMORY.md']: '- Le banc de mesure est dans outils/mesure.\n',
    [D + '/docs/passation.md']: '# Passation\n\nÉtat du projet au 9 décembre.\n',
    [D + '/docs/plan.md']: '# Plan\n\nCache, rendu, recherche.\n',
  }
  window.__versions = {}
  window.__depot = {}
  window.__ranges = []
  const empreinte = (texte) => {
    let h = 5381
    for (const c of texte) h = ((h * 33) ^ c.codePointAt(0)) >>> 0
    return h.toString(16) + '-' + texte.length
  }
  const lister = (racines) => {
    const fichiers = []
    const ajouter = (categorie, chemin, nom) =>
      fichiers.push({ categorie, nom, chemin, lectureSeule: chemin.includes('/plugins/'), taille: window.__disque[chemin].length, modifie: Date.now() })
    for (const chemin of Object.keys(window.__disque).sort()) {
      for (const r of racines.instructions || []) if (chemin === r + '/CLAUDE.md' || chemin === r + '/AGENTS.md') ajouter('instructions', chemin, chemin.slice(r.length + 1))
      for (const r of racines.skills || []) {
        const m = chemin.startsWith(r + '/') && chemin.slice(r.length + 1).match(/^([^/]+)\/SKILL\.md$/)
        if (m) ajouter('skills', chemin, m[1])
      }
      for (const categorie of ['agents', 'memory'])
        for (const r of racines[categorie] || [])
          if (chemin.startsWith(r + '/') && /^[^/]+\.md$/.test(chemin.slice(r.length + 1))) ajouter(categorie, chemin, chemin.slice(r.length + 1))
      for (const r of racines.docs || []) if (chemin.startsWith(r + '/') && chemin.endsWith('.md')) ajouter('docs', chemin, chemin.slice(r.length + 1))
    }
    return { fichiers, refusees: [] }
  }
  const dansLesRacines = (racines, chemin) => Object.values(racines).flat().some((r) => chemin.startsWith(r + '/'))
  window.webkit = {
    messageHandlers: {
      lyra: {
        postMessage: async ({ act, data, name }) => {
          window.__actes.push({ act, name, data: /^(projet|depot|ouvrir)/.test(act) ? data : undefined })
          if (act === 'read') return localStorage.lyra || ''
          if (act === 'write') {
            localStorage.lyra = data
            return 'ok'
          }
          if (act === 'info') return JSON.stringify({ coque: '2.0.0', interface: '2.0.0', format: 2, precedente: null, historique: [] })
          if (act === 'majChercher') return ''
          if (act === 'depotLister') return JSON.stringify(Object.keys(window.__depot).sort())
          if (act === 'depotLire') {
            if (!(name in window.__depot)) throw new Error('Fichier introuvable')
            return window.__depot[name]
          }
          if (act === 'depotRanger') {
            const d = JSON.parse(data)
            window.__ranges.push(d)
            delete window.__depot[d.nom]
            return 'ok'
          }
          if (act === 'projetEmplacements')
            return JSON.stringify(
              data === D
                ? { instructions: [D], skills: [D + '/.claude/skills'], agents: [D + '/.claude/agents'], memory: [MEMOIRE], docs: [D + '/docs'] }
                : { instructions: [], skills: [], agents: [], memory: [], docs: [] },
            )
          if (!act.startsWith('projetFichier')) return 'ok'
          const d = JSON.parse(data)
          if (act === 'projetFichiers') return JSON.stringify(lister(d.racines))
          if (act === 'projetFichierCreer') {
            const chemin = d.categorie === 'skills' ? d.racine + '/' + d.nom + '/SKILL.md' : d.racine + '/' + d.nom + '.md'
            if (chemin in window.__disque) throw new Error('Ce nom est déjà pris.')
            window.__disque[chemin] = '---\nname: ' + d.nom + '\ndescription: À compléter.\n---\n\n# ' + d.nom + '\n'
            return JSON.stringify({ chemin })
          }
          if (!dansLesRacines(d.racines, d.chemin) || !(d.chemin in window.__disque)) throw new Error('Ce fichier est hors des emplacements du projet.')
          const actuel = window.__disque[d.chemin]
          if (act === 'projetFichierLire') return JSON.stringify({ texte: actuel, empreinte: empreinte(actuel), lectureSeule: d.chemin.includes('/plugins/') })
          if (act === 'projetFichierEcrire') {
            if (empreinte(actuel) !== d.empreinte) return JSON.stringify({ conflit: true, texte: actuel, empreinte: empreinte(actuel) })
            ;(window.__versions[d.chemin] ||= []).unshift({ nom: '2026-12-13-10000' + window.__versions[d.chemin].length + '.md', date: '2026-12-13 10:00:0' + window.__versions[d.chemin].length, texte: actuel })
            window.__disque[d.chemin] = d.texte
            return JSON.stringify({ empreinte: empreinte(d.texte) })
          }
          if (act === 'projetFichierVersions') return JSON.stringify((window.__versions[d.chemin] || []).map(({ nom, date, texte }) => ({ nom, date, taille: texte.length })))
          if (act === 'projetFichierVersion') return JSON.stringify({ texte: (window.__versions[d.chemin] || []).find((v) => v.nom === d.version).texte })
          return 'ok'
        },
      },
    },
  }
}
