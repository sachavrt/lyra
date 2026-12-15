// Le seul fichier qui parle à la coque native.

export const pontNatif = window.webkit?.messageHandlers?.lyra

export async function appeler(t, e, n) {
  if (pontNatif) return pontNatif.postMessage({ act: t, data: e ?? '', name: n ?? '' })
  if (t === 'read') return localStorage.lyra || ''
  if ((t === 'write' && (localStorage.lyra = e), t === 'export')) {
    let r = document.createElement('a')
    ;((r.href = URL.createObjectURL(new Blob([e]))),
      (r.download = n),
      r.click(),
      setTimeout(() => URL.revokeObjectURL(r.href), 6e3))
  }
  return 'ok'
}
