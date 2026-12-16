#!/bin/bash
# Prépare l'archive d'une version à publier : l'app construite avec son interface étiquetée, zippée sans
# attributs étendus (ils casseraient la signature une fois l'archive ouverte ailleurs que dans le Finder).
#   bash outils/livraison.sh <version> [dossier de sortie]
# Écrit <dossier>/Lyra-<version>.zip et affiche son empreinte SHA-256. Ne publie rien.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:-}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "usage : livraison.sh <version> [dossier de sortie]" >&2; exit 2; }
SORTIE="${2:-$(mktemp -d)}"
mkdir -p "$SORTIE"
LYRA_VERSION="$VERSION" bash outils/construire-coque.sh
codesign --verify --deep --strict coque/.build/Lyra.app
ZIP="$SORTIE/Lyra-$VERSION.zip"
rm -f "$ZIP"
ditto -c -k --norsrc --noextattr --keepParent coque/.build/Lyra.app "$ZIP"
# L'interface du dépôt retrouve son étiquette de développement, pour les essais qui suivent.
npm run --silent build >/dev/null
echo "archive : $ZIP"
shasum -a 256 "$ZIP" | cut -d' ' -f1
