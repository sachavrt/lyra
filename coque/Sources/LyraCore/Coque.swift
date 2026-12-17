/// La coque : la partie Swift de l'app, celle qui ne se met à jour qu'en remplaçant l'application.
public enum Coque {
    /// Version de la coque. Une mise à jour d'interface déclare la coque minimale qu'il lui faut (`coqueMin`).
    /// C'est le seul endroit où le numéro s'écrit : `outils/construire-coque.sh` le lit ici pour `Info.plist`.
    public static let version = Version("2.4.0")!

    /// La clé publique des mises à jour, en base64 (Ed25519, 32 octets). Une interface qui n'est pas signée par la
    /// clé privée correspondante n'est ni installée ni servie, sauf celle qui est embarquée dans l'app.
    /// Qui publie sa propre variante de Lyra met ici sa clé (`node outils/cle-signature.mjs`).
    public static let clePublique = "JC2upQMx44pKw32Fldc9KXMBFRavn8Lpv1UzYGTEpN4="
}
