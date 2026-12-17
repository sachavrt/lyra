import Foundation
import CryptoKit

/// Recherche, vérifie et installe une mise à jour de l'interface déposée dans `mises-a-jour/<version>/`.
/// Un paquet n'est accepté que si son manifeste est signé par la clé de Lyra.
public struct Updater {
    private let paths: Paths
    private let store: InterfaceStore
    private let coque: Version
    private let cle: ClePublique

    public init(paths: Paths, store: InterfaceStore, coque: Version, cle: ClePublique) {
        self.paths = paths; self.store = store; self.coque = coque; self.cle = cle
    }

    /// La plus haute version déposée qui soit plus récente que celle en service, compatible avec cette coque et signée.
    /// Le dossier doit porter le nom de sa version : un paquet mis de côté (`<version>.echec`) n'est donc plus proposé.
    /// Après un retour arrière, la version quittée est de nouveau proposée.
    public func disponible() -> (URL, Manifest)? {
        let dossiers = (try? FileManager.default.contentsOfDirectory(at: paths.misesAJour, includingPropertiesForKeys: nil)) ?? []
        let reference = store.actuelle
        return dossiers.compactMap { d -> (Version, URL, Manifest)? in
            if Paquet.estUnLien(d) { return nil }
            guard let m = try? Manifest.lire(d.appendingPathComponent(Manifest.nomDeFichier)), d.lastPathComponent == m.version,
                  let v = Version(m.version), let min = Version(m.coqueMin), min <= coque, Paquet.signe(d, par: cle) else { return nil }
            if let reference, v <= reference { return nil }
            return (v, d, m)
        }.max { $0.0 < $1.0 }.map { ($0.1, $0.2) }
    }

    /// Vérifie un paquet sans rien copier : manifeste lisible et signé, coque assez récente, chemins sûrs,
    /// aucun fichier en trop, chaque empreinte exacte. `signature: false` ne sert qu'à l'interface embarquée dans l'app.
    @discardableResult
    public func verifier(_ paquet: URL, signature: Bool = true) throws -> Manifest {
        try Paquet.charger(paquet, cle: signature ? cle : nil, coque: coque).manifeste
    }

    /// Vrai si cette version a été mise de côté sur ce Mac parce qu'elle n'a pas démarré.
    public func ecartee(_ version: String) -> Bool {
        FileManager.default.fileExists(atPath: paths.misesAJour.appendingPathComponent(version + ".echec").path)
    }

    /// Au lancement : efface ce qu'un téléchargement interrompu aurait laissé.
    public func nettoyer() {
        for nom in (try? FileManager.default.contentsOfDirectory(atPath: paths.misesAJour.path)) ?? [] where nom.hasPrefix(".recu-") {
            try? FileManager.default.removeItem(at: paths.misesAJour.appendingPathComponent(nom))
        }
    }

    /// Met de côté un paquet qui n'a pas démarré, pour qu'il ne soit plus proposé (`<version>.echec`).
    public func ecarter(_ version: String) {
        let dossier = paths.misesAJour.appendingPathComponent(version)
        let cible = paths.misesAJour.appendingPathComponent(version + ".echec")
        try? FileManager.default.removeItem(at: cible)
        try? FileManager.default.moveItem(at: dossier, to: cible)
    }

    /// Vérifie, sauvegarde l'espace, installe et met en service. En cas d'erreur, rien n'a changé.
    /// `essai` : la version est en service « à l'essai » jusqu'à ce qu'elle ait démarré (voir `InterfaceStore`).
    @discardableResult
    public func installer(_ paquet: URL, backups: Backups, signature: Bool = true, essai: Bool = false) throws -> Manifest {
        let m = try verifier(paquet, signature: signature)
        try backups.marquer("avant-maj-\(m.version)")
        try store.installer(paquet, m)
        try store.basculer(vers: Version(m.version)!, essai: essai)
        return m
    }

    /// Au lancement : si l'interface embarquée dans l'app est plus récente que celle en service (premier lancement,
    /// ou app remplacée par une version plus récente), elle prend le service. Rend son manifeste, ou `nil` s'il n'y a rien à faire.
    @discardableResult
    public func installerUsineSiPlusRecente(backups: Backups) throws -> Manifest? {
        guard let usine = store.usineChargee, let version = Version(usine.manifeste.version) else { throw UpdateError.manifesteIllisible }
        // Une version en service qu'on ne peut pas vérifier (état retouché, version d'avant les signatures) ne compte
        // pas : l'interface de l'app reprend le service, sinon cette version fantôme masquerait toute mise à jour.
        if let actuelle = store.actuelle, actuelle >= version, store.enServiceVerifiee { return nil }
        // Une mise à jour encore à l'essai n'a jamais démarré : elle ne doit pas devenir « la version précédente ».
        store.annulerEssai()
        return try installer(store.usine, backups: backups, signature: false)
    }

    /// Reçoit un paquet publié en un seul fichier (téléchargé) : le déplie à part, le vérifie comme tout paquet, puis
    /// le range dans `mises-a-jour/<version>/`. En cas de refus, il n'en reste rien. `attendue` : la version qu'on a
    /// demandée ; un paquet d'une autre version est refusé.
    @discardableResult
    public func recevoir(_ donnees: Data, attendue: Version? = nil) throws -> Manifest {
        guard let recu = try? JSONDecoder().decode(PaquetPublie.self, from: donnees), recu.format == 1,
              let brut = recu.manifeste.data(using: .utf8), let m = try? JSONDecoder().decode(Manifest.self, from: brut),
              let version = Version(m.version), attendue == nil || attendue == version else { throw UpdateError.manifesteIllisible }
        if ecartee(version.description) { throw UpdateError.dejaEcartee(version.description) }
        // Les fichiers ne peuvent pas apporter leur propre manifeste ni leur propre signature (ils remplaceraient ceux
        // qu'on vient d'écrire, sous ce nom ou sous une autre casse).
        let reserves = [Manifest.nomDeFichier, Paquet.nomSignature]
        for nom in recu.fichiers.keys.sorted() where !Paquet.cheminSur(nom) || reserves.contains(nom.lowercased()) { throw UpdateError.cheminInterdit(nom) }
        let fm = FileManager.default
        try fm.createDirectory(at: paths.misesAJour, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let provisoire = paths.misesAJour.appendingPathComponent(".recu-\(UUID().uuidString)", isDirectory: true)
        do {
            try fm.createDirectory(at: provisoire, withIntermediateDirectories: true)
            try brut.write(to: provisoire.appendingPathComponent(Manifest.nomDeFichier))
            try Data(recu.signature.utf8).write(to: provisoire.appendingPathComponent(Paquet.nomSignature))
            for (nom, contenu) in recu.fichiers {
                guard let octets = Data(base64Encoded: contenu) else { throw UpdateError.empreinte(nom) }
                let cible = provisoire.appendingPathComponent(nom)
                try fm.createDirectory(at: cible.deletingLastPathComponent(), withIntermediateDirectories: true)
                try octets.write(to: cible)
            }
            // Le dossier porte le nom de la version vérifiée, qui doit être celle qu'on a lue en ouvrant le paquet.
            guard try verifier(provisoire).version == m.version else { throw UpdateError.manifesteIllisible }
            let cible = paths.misesAJour.appendingPathComponent(m.version, isDirectory: true)
            try? fm.removeItem(at: cible)
            try fm.moveItem(at: provisoire, to: cible)
        } catch {
            try? fm.removeItem(at: provisoire)
            throw error
        }
        return m
    }
}
