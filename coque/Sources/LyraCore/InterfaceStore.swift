import Foundation

/// Les versions de l'interface installées dans `interface/`, et celle qui est en service.
/// L'état tient dans `interface/actuelle.json` : `{"version":"2.0.1","precedente":"2.0.0"}`.
public final class InterfaceStore {
    private struct Etat: Codable { var version: String; var precedente: String? }

    private let paths: Paths
    /// L'interface embarquée dans l'app, utilisée quand rien d'autre n'est utilisable.
    public let usine: URL
    private var fichierEtat: URL { paths.interface.appendingPathComponent("actuelle.json") }

    public init(paths: Paths, usine: URL) {
        self.paths = paths
        self.usine = usine
        // Une installation interrompue laisse un dossier « .tmp » : on l'efface.
        let contenu = (try? FileManager.default.contentsOfDirectory(at: paths.interface, includingPropertiesForKeys: nil)) ?? []
        for dossier in contenu where dossier.pathExtension == "tmp" { try? FileManager.default.removeItem(at: dossier) }
    }

    private func etat() -> Etat? {
        guard let donnees = try? Data(contentsOf: fichierEtat) else { return nil }
        return try? JSONDecoder().decode(Etat.self, from: donnees)
    }

    public var actuelle: Version? { etat().flatMap { Version($0.version) } }
    public var precedente: Version? { etat()?.precedente.flatMap { Version($0) } }

    public func dossier(_ version: Version) -> URL { paths.interface.appendingPathComponent(version.description, isDirectory: true) }

    /// Une version est utilisable si son manifeste se lit et que chacun de ses fichiers est là.
    private func utilisable(_ version: Version) -> Bool {
        let d = dossier(version)
        guard let m = try? Manifest.lire(d.appendingPathComponent(Manifest.nomDeFichier)), m.fichiers["index.html"] != nil else { return false }
        return m.fichiers.keys.allSatisfy { FileManager.default.fileExists(atPath: d.appendingPathComponent($0).path) }
    }

    /// Le dossier que la fenêtre doit charger : la version en service si elle est complète, sinon l'interface d'usine.
    public func dossierActif() -> URL {
        if let v = actuelle, utilisable(v) { return dossier(v) }
        return usine
    }

    /// Copie un paquet déjà vérifié dans `interface/<version>/`, d'un seul coup (dossier provisoire puis renommage).
    public func installer(_ paquet: URL, _ m: Manifest) throws {
        guard let version = Version(m.version) else { throw UpdateError.manifesteIllisible }
        let fm = FileManager.default
        try fm.createDirectory(at: paths.interface, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let provisoire = paths.interface.appendingPathComponent(version.description + ".tmp", isDirectory: true)
        try? fm.removeItem(at: provisoire)
        try fm.createDirectory(at: provisoire, withIntermediateDirectories: true)
        for nom in Array(m.fichiers.keys) + [Manifest.nomDeFichier] {
            let cible = provisoire.appendingPathComponent(nom)
            try fm.createDirectory(at: cible.deletingLastPathComponent(), withIntermediateDirectories: true)
            try fm.copyItem(at: paquet.appendingPathComponent(nom), to: cible)
        }
        try? fm.removeItem(at: dossier(version))
        try fm.moveItem(at: provisoire, to: dossier(version))
    }

    /// Met `vers` en service ; la version en service devient la précédente.
    public func basculer(vers: Version) throws {
        let ancienne = actuelle
        if ancienne == vers { return }
        try ecrire(Etat(version: vers.description, precedente: ancienne?.description))
    }

    /// Remet en service la version précédente. Ne touche à aucune donnée.
    public func revenir() throws {
        guard let avant = precedente, utilisable(avant), let maintenant = actuelle else { throw UpdateError.rienAvant }
        try ecrire(Etat(version: avant.description, precedente: maintenant.description))
    }

    private func ecrire(_ etat: Etat) throws {
        try FileManager.default.createDirectory(at: paths.interface, withIntermediateDirectories: true)
        try JSONEncoder().encode(etat).write(to: fichierEtat, options: .atomic)
    }

    /// Les manifestes des versions installées, de la plus récente à la plus ancienne.
    public func historique() -> [Manifest] {
        let contenu = (try? FileManager.default.contentsOfDirectory(at: paths.interface, includingPropertiesForKeys: nil)) ?? []
        return contenu.compactMap { d -> (Version, Manifest)? in
            guard let v = Version(d.lastPathComponent), let m = try? Manifest.lire(d.appendingPathComponent(Manifest.nomDeFichier)) else { return nil }
            return (v, m)
        }.sorted { $0.0 > $1.0 }.map(\.1)
    }
}
