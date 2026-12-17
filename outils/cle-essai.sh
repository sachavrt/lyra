# À inclure (« source ») dans un script d'essai qui fabrique des paquets de mise à jour : une clé de signature
# jetable signe les paquets (LYRA_CLE_SIGNATURE) et l'app d'essai la reconnaît (LYRA_CLE_PUBLIQUE, que la coque
# n'écoute que sur un dossier d'essai). L'essai ne dépend donc pas de la vraie clé, absente d'un dépôt cloné.
LYRA_CLE_SIGNATURE="$(mktemp -d)/cle.pem"
export LYRA_CLE_SIGNATURE
LYRA_CLE_PUBLIQUE="$(node outils/cle-signature.mjs)"
export LYRA_CLE_PUBLIQUE
