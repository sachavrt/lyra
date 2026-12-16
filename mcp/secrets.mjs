// Repère ce qui ressemble à un mot de passe, une clé ou un jeton dans un texte, pour refuser de le déposer
// dans Lyra : une note de l'espace IA est relue par les sessions suivantes, donc renvoyée dans des conversations.
// Rend la liste de ce qui est trouvé : [{ genre, ligne }]. La valeur elle-même n'est jamais rendue.

// Une valeur « à trou » n'est pas un secret : <à demander>, ****, process.env.X, ${X}, your-key-here…
const FACTICE = /^([*x•.…_-]+|<.*|\$\{.*|process\.env.*|import\.meta.*|your.*|votre.*|example.*|exemple.*|changeme|null|undefined|true|false|string|required|redacted|masqu[ée].*)$/i

const MOTIFS = [
  ['a connection string with a password', /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql):\/\/[^\s:@/"']+:([^\s@/"']{3,})@[^\s/"':?]+/gi],
  ['a private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY(?: BLOCK)?-----/g],
  ['a JWT token', /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g],
  ['an API key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/g],
  ['an API key', /\b(?:sb_secret_|sbp_)[A-Za-z0-9_-]{16,}/g],
  ['a GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/g],
  ['an AWS key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['a Google API key', /\bAIza[A-Za-z0-9_-]{35}\b/g],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}/g],
  ['a Stripe key', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/g],
  // « mot de passe = valeur » : seulement si la valeur a l'air d'une vraie (lettres et chiffres mêlés, ou longue).
  ['a password or secret written out', /(?:mot de passe|mdp|password|passwd|pwd|passphrase|secret|token|jeton|api[ _-]?key|cl[ée] api|service[ _-]?role|client[ _-]?secret)\s*(?:\w+\s*)?[:=]\s*["'`]?([^\s"'`]{6,})/gi],
]

export function secretsDans(texte) {
  const trouves = []
  const ligneDe = (position) => texte.slice(0, position).split('\n').length
  for (const [genre, motif] of MOTIFS)
    for (const trouve of String(texte).matchAll(motif)) {
      const valeur = trouve[1] ?? trouve[0]
      if (FACTICE.test(valeur)) continue
      if (genre === 'a password or secret written out' && !((/\d/.test(valeur) && /[A-Za-z]/.test(valeur)) || valeur.length >= 16)) continue
      trouves.push({ genre, ligne: ligneDe(trouve.index) })
    }
  return trouves
}
