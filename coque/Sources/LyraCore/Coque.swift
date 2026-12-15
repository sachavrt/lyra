/// La coque : la partie Swift de l'app, celle qui ne se met à jour qu'en remplaçant l'application.
public enum Coque {
    /// Version de la coque. Une mise à jour d'interface déclare la coque minimale qu'il lui faut (`coqueMin`).
    /// C'est le seul endroit où le numéro s'écrit : `outils/construire-coque.sh` le lit ici pour `Info.plist`.
    public static let version = Version("2.2.0")!
}
