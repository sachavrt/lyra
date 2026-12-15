import Foundation
import CryptoKit

/// Recherche, vérifie et installe une mise à jour de l'interface déposée dans `mises-a-jour/<version>/`.
public struct Updater {
    private let paths: Paths
    private let store: InterfaceStore
    private let coque: Version

    public init(paths: Paths, store: InterfaceStore, coque: Version) {
        self.paths = paths; self.store = store; self.coque = coque
    }

    /// La plus haute version déposée qui soit plus récente que celle en service et compatible avec cette coque.
    /// Après un retour arrière, la version quittée est donc de nouveau proposée.
    public func disponible() -> (URL, Manifest)? {
        let dossiers = (try? FileManager.default.contentsOfDirectory(at: paths.misesAJour, includingPropertiesForKeys: nil)) ?? []
        let reference = store.actuelle
        return dossiers.compactMap { d -> (Version, URL, Manifest)? in
            if Self.estUnLien(d) { return nil }
            guard let m = try? Manifest.lire(d.appendingPathComponent(Manifest.nomDeFichier)),
                  let v = Version(m.version), let min = Version(m.coqueMin), min <= coque else { return nil }
            if let reference, v <= reference { return nil }
            return (v, d, m)
        }.max { $0.0 < $1.0 }.map { ($0.1, $0.2) }
    }

    /// Vérifie un paquet sans rien copier : manifeste lisible, coque assez récente, chemins sûrs,
    /// aucun fichier en trop, chaque empreinte exacte.
    public func verifier(_ paquet: URL) throws -> Manifest {
        // Le dossier du paquet lui-même ne doit pas être un lien : son contenu échapperait aux contrôles.
        if Self.estUnLien(paquet) { throw UpdateError.cheminInterdit(paquet.lastPathComponent) }
        let m = try Manifest.lire(paquet.appendingPathComponent(Manifest.nomDeFichier))
        if m.fichiers["index.html"] == nil { throw UpdateError.incomplet("index.html") }
        guard let min = Version(m.coqueMin), min <= coque else { throw UpdateError.coqueTropAncienne }
        for nom in m.fichiers.keys.sorted() {
            let parties = nom.split(separator: "/", omittingEmptySubsequences: false)
            if nom.hasPrefix("/") || nom.isEmpty || parties.contains("..") || parties.contains(".") || parties.contains("") {
                throw UpdateError.cheminInterdit(nom)
            }
        }
        // Tout ce que contient réellement le dossier doit être déclaré, et rien ne doit être un lien.
        let racine = paquet.resolvingSymlinksInPath().path
        let parcours = FileManager.default.enumerator(at: paquet, includingPropertiesForKeys: [.isSymbolicLinkKey, .isDirectoryKey], options: [])
        while let url = parcours?.nextObject() as? URL {
            let relatif = String(url.resolvingSymlinksInPath().path.dropFirst(racine.count + 1))
            let valeurs = try url.resourceValues(forKeys: [.isSymbolicLinkKey, .isDirectoryKey])
            if valeurs.isSymbolicLink == true { throw UpdateError.cheminInterdit(url.lastPathComponent) }
            if valeurs.isDirectory == true || relatif == Manifest.nomDeFichier || url.lastPathComponent == ".DS_Store" { continue }
            if m.fichiers[relatif] == nil { throw UpdateError.cheminInterdit(relatif) }
        }
        for (nom, attendue) in m.fichiers.sorted(by: { $0.key < $1.key }) {
            guard let donnees = try? Data(contentsOf: paquet.appendingPathComponent(nom)) else { throw UpdateError.empreinte(nom) }
            let obtenue = SHA256.hash(data: donnees).map { String(format: "%02x", $0) }.joined()
            if obtenue != attendue.lowercased() { throw UpdateError.empreinte(nom) }
        }
        return m
    }

    static func estUnLien(_ url: URL) -> Bool {
        (try? url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true
    }

    /// Met de côté un paquet qui n'a pas démarré, pour qu'il ne soit plus proposé (`<version>.echec`).
    public func ecarter(_ version: String) {
        let dossier = paths.misesAJour.appendingPathComponent(version)
        let cible = paths.misesAJour.appendingPathComponent(version + ".echec")
        try? FileManager.default.removeItem(at: cible)
        try? FileManager.default.moveItem(at: dossier, to: cible)
    }

    /// Vérifie, sauvegarde l'espace, installe et met en service. En cas d'erreur, rien n'a changé.
    @discardableResult
    public func installer(_ paquet: URL, backups: Backups) throws -> Manifest {
        let m = try verifier(paquet)
        try backups.marquer("avant-maj-\(m.version)")
        try store.installer(paquet, m)
        try store.basculer(vers: Version(m.version)!)
        return m
    }
}
