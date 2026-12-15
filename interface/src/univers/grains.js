// Les grains de poussière de l'Univers, posés directement dans un tampon de pixels.
// Un grain est un petit carré lumineux : il s'ajoute à ce qui est déjà là (comme le mode « lighter » du canvas),
// au prorata de la surface de chaque pixel qu'il couvre. Poser 40 000 grains ainsi coûte bien moins que 40 000 fillRect.

// pixels : Uint8ClampedArray (RVBA) ; largeur, hauteur : taille du tampon ; x, y, cote : le carré, en pixels du tampon ;
// r, v, b : sa couleur (0 à 255) ; alpha : son opacité (0 à 1).
export function poserGrain(
  pixels,
  largeur,
  hauteur,
  x,
  y,
  cote,
  r,
  v,
  b,
  alpha,
) {
  const x1 = x + cote,
    y1 = y + cote,
    gauche = x < 0 ? 0 : Math.floor(x),
    haut = y < 0 ? 0 : Math.floor(y),
    droite = x1 > largeur ? largeur : x1,
    bas = y1 > hauteur ? hauteur : y1;
  for (let ligne = haut; ligne < bas; ligne++) {
    // La part de la ligne (puis de la colonne) que le carré couvre : 1 à l'intérieur, moins sur ses bords.
    const part =
      ((ligne + 1 < y1 ? ligne + 1 : y1) - (ligne > y ? ligne : y)) * alpha;
    for (
      let colonne = gauche, i = (ligne * largeur + gauche) * 4;
      colonne < droite;
      colonne++, i += 4
    ) {
      const poids =
        ((colonne + 1 < x1 ? colonne + 1 : x1) - (colonne > x ? colonne : x)) *
        part;
      pixels[i] += r * poids;
      pixels[i + 1] += v * poids;
      pixels[i + 2] += b * poids;
    }
  }
}

// Une couleur « #rrggbb » ou « #rgb » en [r, v, b]. Une couleur illisible donne du blanc.
const lues = new Map();
export function rvb(couleur) {
  let lue = lues.get(couleur);
  if (!lue) {
    const hexa = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(couleur)?.[1];
    const n = hexa
      ? parseInt(hexa.length === 3 ? hexa.replace(/./g, "$&$&") : hexa, 16)
      : 0xffffff;
    lues.set(couleur, (lue = [n >> 16, (n >> 8) & 255, n & 255]));
  }
  return lue;
}
