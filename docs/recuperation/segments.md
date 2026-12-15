# Ce que contient le `bundle.js` de la 1.0

Relevé par `node outils/extraire.mjs` (le bundle est une seule fonction ; on classe ses 1 183 instructions de premier niveau).

| Zone | Origine | Taille | Contenu |
|---|---|---|---|
| 1 | Lyra | 8 Ko | couleurs, réglages par défaut, notes d'exemple, création de l'espace vide |
| 2 | bibliothèque | 16 Ko | noble (AES-GCM, PBKDF2, SHA-256) |
| 3 | Lyra | 23 Ko | chiffrement des notes verrouillées, galaxie, icônes (tracés repris de lucide) |
| 4 | bibliothèque | 553 Ko | ProseMirror, TipTap, Marked, DOMPurify |
| 5 | Lyra | 36 Ko | toute l'interface |

Le code de Lyra fait 67 Ko sur 637. Il n'utilise que 17 symboles des bibliothèques, listés dans `symboles.json`.

Versions : DOMPurify 3.5.1 est écrit en clair dans le bundle. Les autres paquets ne portent pas de numéro ; on prend la version courante de la même majeure (TipTap 3) et le banc de parité tranche.

Le chiffrement d'une note verrouillée, tel que la 1.0 le fait : clé = PBKDF2-SHA-256 du code, 600 000 itérations, sel de 16 octets (WebCrypto si disponible, sinon noble) ; AES-GCM, nonce de 12 octets, l'identifiant de la note comme donnée associée ; la note entière en JSON dans `box`.
