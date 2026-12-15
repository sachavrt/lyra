import Foundation

/// Les emplacements de Lyra sur le disque.
/// La racine est, dans l'ordre : celle donnée, la variable d'environnement LYRA_HOME (essais), sinon
/// `~/Library/Application Support/Lyra`.
public struct Paths {
    public let racine: URL
    /// Vrai quand la racine est le vrai dossier de Lyra, faux pour un dossier donné ou un dossier d'essai (LYRA_HOME).
    /// Un dossier d'essai garde tout chez lui, y compris ce que la vraie app range dans ses préférences.
    public let reel: Bool

    public init(home: URL? = nil) {
        if let home {
            racine = home
            reel = false
        } else if let env = ProcessInfo.processInfo.environment["LYRA_HOME"], !env.isEmpty {
            racine = URL(fileURLWithPath: env, isDirectory: true)
            reel = false
        } else {
            racine = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("Lyra", isDirectory: true)
            reel = true
        }
    }

    public var espace: URL { racine.appendingPathComponent("espace.json") }
    public var verrou: URL { racine.appendingPathComponent("session.lock") }
    public var journal: URL { racine.appendingPathComponent("journal.log") }
    public var sauvegardes: URL { racine.appendingPathComponent("sauvegardes", isDirectory: true) }
    public var interface: URL { racine.appendingPathComponent("interface", isDirectory: true) }
    public var misesAJour: URL { racine.appendingPathComponent("mises-a-jour", isDirectory: true) }
    public var depot: URL { racine.appendingPathComponent("depot", isDirectory: true) }

    /// Crée la racine et ses sous-dossiers, lisibles par l'utilisateur seul.
    public func creerDossiers() throws {
        for dossier in [racine, sauvegardes, interface, misesAJour, depot] {
            try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true,
                                                    attributes: [.posixPermissions: 0o700])
        }
    }
}
