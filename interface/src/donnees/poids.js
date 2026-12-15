// Le poids de l'espace, et la part qu'y prennent les images. Une image vit dans le texte de sa note
// (adresse « data:…;base64,… ») : c'est elle, bien plus que le nombre de notes, qui fait grossir le fichier.

// À partir de ce poids, Réglages → Données glisse un conseil. Mesuré dans le moteur de l'app, avec 100 notes : une
// frappe coûte 6 ms à vide, 8 ms à 10 Mo, 19 ms à 25 Mo, 35 ms à 50 Mo (plus de deux images d'écran : la frappe
// commence à traîner) et 68 ms à 100 Mo ; la coque réécrit ensuite tout le fichier, et vers 400 Mo Lyra ne démarre plus à temps.
export const SEUIL_LOURD = 50e6

const IMAGE = /src="data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]*)"/gi

// { total, images } en octets : le poids du fichier de l'espace tel qu'il s'écrit, et celui des images des notes.
export function poidsEspace(espace) {
  let images = 0
  for (const note of espace.notes || []) if (typeof note.body == 'string') for (const trouvee of note.body.matchAll(IMAGE)) images += trouvee[1].length
  const texte = JSON.stringify(espace)
  // Au-delà de 64 Mo, presque tout est fait d'images (des caractères d'un octet) : la longueur du texte suffit, et
  // on s'épargne une seconde copie de l'espace en mémoire.
  return { total: texte.length < 64e6 ? new TextEncoder().encode(texte).length : texte.length, images }
}

// Un poids lisible : [nombre, unité]. Une décimale sous dix, aucune au-delà ; jamais moins d'un Ko s'il y a quelque chose.
export function arrondirPoids(octets) {
  if (octets < 1e6) return [octets ? Math.max(1, Math.round(octets / 1e3)) : 0, 'Ko']
  const [valeur, unite] = octets < 1e9 ? [octets / 1e6, 'Mo'] : [octets / 1e9, 'Go']
  return [valeur < 9.95 ? Math.round(valeur * 10) / 10 : Math.round(valeur), unite]
}
