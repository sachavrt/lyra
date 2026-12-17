#!/bin/bash
# Prépare tout ce qu'une version publie. Ne publie rien.
#   bash outils/livraison.sh <version> [dossier de sortie]
#
# Écrit dans le dossier de sortie :
#   Lyra-<version>.zip             l'app, avec son interface étiquetée <version>
#   Lyra-interface-<version>.json  le paquet de mise à jour de l'interface, en un seul fichier signé
#   lyra-update.json               l'annonce de la dernière version (ce que l'app lit quand on cherche en ligne)
#   lyra-mcp.mjs                   le connecteur MCP
#   SHA256.txt                     l'empreinte de chacun
#
# Signature de l'app :
#   LYRA_IDENTITE="Developer ID Application: Nom (EQUIPE)"   signe avec cette identité (sinon : signature ad hoc)
#   LYRA_NOTAIRE=<profil>                                    fait valider l'app par Apple, puis y agrafe le ticket
#     Le profil se crée une fois : xcrun notarytool store-credentials <profil> --apple-id … --team-id …
# Sans l'une ni l'autre, l'app est signée ad hoc : macOS la bloque au premier lancement (« Ouvrir quand même »).
#
# Le paquet de l'interface est signé par la clé de prive/cles (outils/cle-signature.mjs). Sans elle, on s'arrête :
# une version publiée sans paquet signé ne pourrait plus mettre à jour personne.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:-}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "usage : livraison.sh <version> [dossier de sortie]" >&2; exit 2; }
SORTIE="${2:-$(mktemp -d)}"
mkdir -p "$SORTIE"
APP=coque/.build/Lyra.app
# Une clé de signature d'essai encore exportée dans ce terminal signerait la version avec une clé qu'aucune app ne reconnaît.
[ -z "${LYRA_CLE_SIGNATURE:-}" ] || { echo "LYRA_CLE_SIGNATURE est définie (clé d'essai) : une livraison se signe avec la clé de prive/cles" >&2; exit 1; }
# Un paquet signé ne s'installe que sur une coque qui connaît les signatures (2.4.0). Donner LYRA_COQUE_MIN pour exiger plus.
export LYRA_COQUE_MIN="${LYRA_COQUE_MIN:-2.4.0}"

LYRA_VERSION="$VERSION" bash outils/construire-coque.sh
[ -f "$APP/Contents/Resources/interface/manifeste.sig" ] || { echo "clé de signature des mises à jour absente : voir outils/cle-signature.mjs" >&2; exit 1; }

# Le paquet de mise à jour est l'interface même que l'app embarque : mêmes fichiers, même manifeste, même signature.
# publier-paquet.mjs s'arrête si cette signature n'est pas celle de la clé inscrite dans l'app.
node outils/publier-paquet.mjs "$APP/Contents/Resources/interface" "$SORTIE" >/dev/null

if [ -n "${LYRA_IDENTITE:-}" ]; then
  # Exécution renforcée et horodatage : Apple les exige pour valider l'app.
  codesign --force --options runtime --timestamp --sign "$LYRA_IDENTITE" "$APP"
fi
codesign --verify --deep --strict "$APP"

ZIP="$SORTIE/Lyra-$VERSION.zip"
rm -f "$ZIP"
# Sans attributs étendus : ils casseraient la signature une fois l'archive ouverte ailleurs que dans le Finder.
ditto -c -k --norsrc --noextattr --keepParent "$APP" "$ZIP"

if [ -n "${LYRA_NOTAIRE:-}" ]; then
  [ -n "${LYRA_IDENTITE:-}" ] || { echo "LYRA_NOTAIRE demande LYRA_IDENTITE : Apple ne valide pas une app signée ad hoc" >&2; exit 1; }
  xcrun notarytool submit "$ZIP" --keychain-profile "$LYRA_NOTAIRE" --wait
  # Le ticket est agrafé à l'app, puis l'archive est refaite : elle s'ouvre alors sans avertissement, même hors ligne.
  xcrun stapler staple "$APP"
  rm -f "$ZIP"
  ditto -c -k --norsrc --noextattr --keepParent "$APP" "$ZIP"
  spctl --assess --type execute --verbose=2 "$APP"
fi

npm run --silent mcp >/dev/null
cp mcp/dist/lyra-mcp.mjs "$SORTIE/lyra-mcp.mjs"

# L'interface du dépôt retrouve son étiquette de développement, pour les essais qui suivent.
npm run --silent build >/dev/null
( cd "$SORTIE" && shasum -a 256 "Lyra-$VERSION.zip" "Lyra-interface-$VERSION.json" lyra-update.json lyra-mcp.mjs > SHA256.txt )
echo "livraison : $SORTIE"
cat "$SORTIE/SHA256.txt"
