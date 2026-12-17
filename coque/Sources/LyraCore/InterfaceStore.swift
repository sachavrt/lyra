import Foundation

/// Les versions de l'interface installées dans `interface/`, et celle qui est en service.
/// L'état tient dans `interface/actuelle.json` : `{"version":"2.0.1","precedente":"2.0.0"}`.
///
/// Une version n'est servie à la fenêtre que si elle est vérifiée : signée par la clé de Lyra, ou copie exacte de
/// l'interface embarquée dans l'app. Elle est alors gardée en mémoire, et c'est cette copie qui est servie.
///
/// Une mise à jour qu'on vient d'installer est « à l'essai » : l'état garde alors, sous `essai`, ce qu'il valait
/// juste avant. Si elle ne démarre pas, on le remet tel quel (`annulerEssai`), même après une relance de l'app.
public final class InterfaceStore {
    private struct Avant: Codable { var version: String; var precedente: String? }
    private struct Etat: Codable { var version: String; var precedente: String?; var essai: Avant? }

    private let paths: Paths
    /// L'interface embarquée dans l'app, utilisée quand rien d'autre n'est utilisable.
    public let usine: URL
    private let cle: ClePublique
    private let coque: Version
    private var chargees: [String: InterfaceChargee?] = [:]
    private var fichierEtat: URL { paths.interface.appendingPathComponent("actuelle.json") }

    public init(paths: Paths, usine: URL, cle: ClePublique, coque: Version) {
        self.paths = paths
        self.usine = usine
        self.cle = cle
        self.coque = coque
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
    /// La version en service si elle n'a pas encore prouvé qu'elle démarre.
    public var enEssai: Version? { etat().flatMap { $0.essai == nil ? nil : Version($0.version) } }

    public func dossier(_ version: Version) -> URL { paths.interface.appendingPathComponent(version.description, isDirectory: true) }

    /// L'interface embarquée dans l'app, vérifiée par ses empreintes. `nil` si l'app est abîmée.
    public private(set) lazy var usineChargee: InterfaceChargee? = try? Paquet.charger(usine, cle: nil, coque: coque)

    /// Une version installée, si elle est vérifiée. Le résultat est gardé pour la durée du lancement.
    private func chargee(_ version: Version) -> InterfaceChargee? {
        if let connue = chargees[version.description] { return connue }
        let d = dossier(version)
        var resultat = try? Paquet.charger(d, cle: cle, coque: coque)
        // Pas signée : elle n'est acceptée que si c'est la copie de l'interface d'usine, et c'est alors celle de l'app qui sert.
        if resultat == nil, let usine = usineChargee, (try? Data(contentsOf: d.appendingPathComponent(Manifest.nomDeFichier))) == usine.manifesteBrut {
            resultat = usine
        }
        chargees[version.description] = .some(resultat)
        return resultat
    }

    /// Ce que la fenêtre doit charger : la version en service si elle est vérifiée, sinon l'interface d'usine.
    public func active() -> InterfaceChargee? {
        if let v = actuelle, let interface = chargee(v) { return interface }
        return usineChargee
    }

    /// Vrai si la version en service est vérifiée (et donc réellement servie).
    public var enServiceVerifiee: Bool { actuelle.map { chargee($0) != nil } ?? false }

    /// Vrai s'il existe une version précédente qu'on peut remettre en service.
    public var peutRevenir: Bool { precedente.map { chargee($0) != nil } ?? false }

    /// Copie un paquet déjà vérifié dans `interface/<version>/`, d'un seul coup (dossier provisoire puis renommage).
    public func installer(_ paquet: URL, _ m: Manifest) throws {
        guard let version = Version(m.version) else { throw UpdateError.manifesteIllisible }
        let fm = FileManager.default
        try fm.createDirectory(at: paths.interface, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let provisoire = paths.interface.appendingPathComponent(version.description + ".tmp", isDirectory: true)
        try? fm.removeItem(at: provisoire)
        try fm.createDirectory(at: provisoire, withIntermediateDirectories: true)
        var noms = Array(m.fichiers.keys) + [Manifest.nomDeFichier]
        if fm.fileExists(atPath: paquet.appendingPathComponent(Paquet.nomSignature).path) { noms.append(Paquet.nomSignature) }
        for nom in noms {
            let cible = provisoire.appendingPathComponent(nom)
            try fm.createDirectory(at: cible.deletingLastPathComponent(), withIntermediateDirectories: true)
            try fm.copyItem(at: paquet.appendingPathComponent(nom), to: cible)
        }
        try? fm.removeItem(at: dossier(version))
        try fm.moveItem(at: provisoire, to: dossier(version))
        chargees[version.description] = nil
    }

    /// Met `vers` en service ; la version en service devient la précédente. `essai` : on garde l'état d'avant
    /// jusqu'à `confirmer()`, pour pouvoir le remettre tel quel si la version ne démarre pas.
    public func basculer(vers: Version, essai: Bool = false) throws {
        let avant = etat()
        let ancienne = avant.flatMap { Version($0.version) }
        if ancienne == vers { return }
        let retenu = essai ? avant.map { Avant(version: $0.version, precedente: $0.precedente) } : nil
        try ecrire(Etat(version: vers.description, precedente: ancienne?.description, essai: retenu))
    }

    /// La version à l'essai a démarré : elle est en service pour de bon.
    public func confirmer() {
        guard var e = etat(), e.essai != nil else { return }
        e.essai = nil
        try? ecrire(e)
    }

    /// La version à l'essai n'a pas démarré : l'état redevient exactement ce qu'il était avant elle.
    /// Rend la version remise en service, ou `nil` s'il n'y avait pas d'essai en cours.
    @discardableResult
    public func annulerEssai() -> Version? {
        guard let e = etat(), let avant = e.essai, let version = Version(avant.version) else { return nil }
        guard (try? ecrire(Etat(version: avant.version, precedente: avant.precedente, essai: nil))) != nil else { return nil }
        return version
    }

    /// Remet en service la version précédente. Ne touche à aucune donnée.
    public func revenir() throws {
        guard let avant = precedente, chargee(avant) != nil, let maintenant = actuelle else { throw UpdateError.rienAvant }
        try ecrire(Etat(version: avant.description, precedente: maintenant.description, essai: nil))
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
