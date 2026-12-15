#!/bin/bash
# Construit coque/.build/Lyra.app : interface d'usine + binaire universel, signature ad hoc.
set -euo pipefail
cd "$(dirname "$0")/.."
# La version de la coque ne s'écrit qu'à un endroit, coque/Sources/LyraCore/Coque.swift : Info.plist la reçoit d'ici.
VERSION=$(sed -n 's/.*static let version = Version("\([0-9][0-9.]*\)").*/\1/p' coque/Sources/LyraCore/Coque.swift)
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version de la coque introuvable dans coque/Sources/LyraCore/Coque.swift" >&2; exit 1; }
npm run --silent build
# L'app précédente part d'abord : après un échec, il ne reste pas une ancienne Lyra.app qu'on prendrait pour la nouvelle.
rm -rf coque/.build/Lyra.app
# Une coque qui ne compile pas arrête tout : on n'emballe jamais un binaire resté d'une construction précédente.
SORTIE=$(mktemp)
if ! swift build --package-path coque -c release --arch arm64 --arch x86_64 >"$SORTIE" 2>&1; then
  grep -E "error" "$SORTIE" | head -20 >&2 || true
  rm -f "$SORTIE"
  echo "la coque ne compile pas" >&2
  exit 1
fi
grep -E "warning: unre|Build complete" "$SORTIE" | tail -5 || true
rm -f "$SORTIE"
# Selon la version de Swift, le binaire universel sort dans .build/out ou .build/apple.
BIN=""
# S'il en reste un de chaque côté, c'est le plus récent qui vient d'être construit.
for candidat in coque/.build/out/Products/Release/Lyra coque/.build/apple/Products/Release/Lyra; do
  [ -x "$candidat" ] || continue
  if [ -z "$BIN" ] || [ "$candidat" -nt "$BIN" ]; then BIN="$candidat"; fi
done
[ -n "$BIN" ] || { echo "binaire introuvable dans coque/.build" >&2; exit 1; }
APP=coque/.build/Lyra.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/interface"
cp "$BIN" "$APP/Contents/MacOS/Lyra"
cp coque/Ressources/Info.plist "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" -c "Set :CFBundleVersion $VERSION" "$APP/Contents/Info.plist"
cp coque/Ressources/Lyra.icns "$APP/Contents/Resources/Lyra.icns"
cp -R interface/dist/. "$APP/Contents/Resources/interface/"
codesign --force -s - "$APP" 2>/dev/null
echo "construit : $APP (coque $VERSION)"
