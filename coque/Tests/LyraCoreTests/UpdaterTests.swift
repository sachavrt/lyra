import XCTest
import CryptoKit
@testable import LyraCore

/// Fabrique un dossier d'interface (paquet) avec son manifeste.
@discardableResult
func paquet(_ dossier: URL, version: String, coqueMin: String = "2.0.0", fichiers: [String: String] = ["index.html": "<html>", "app.js": "js"],
            nouveautes: [String] = ["Essai"], nouveautesEn: [String]? = nil, signe: Bool = true) -> URL {
    try! FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
    var empreintes: [String: String] = [:]
    for (nom, contenu) in fichiers {
        let url = dossier.appendingPathComponent(nom)
        try! FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        ecrire(contenu, url)
        empreintes[nom] = SHA256.hash(data: contenu.data(using: .utf8)!).map { String(format: "%02x", $0) }.joined()
    }
    let m = Manifest(version: version, date: "2026-12-13", nouveautes: nouveautes, nouveautesEn: nouveautesEn, coqueMin: coqueMin, format: 2, fichiers: empreintes)
    try! JSONEncoder().encode(m).write(to: dossier.appendingPathComponent("manifeste.json"))
    if signe { signer(dossier) }
    return dossier
}

final class UpdaterTests: XCTestCase {
    var p: Paths!, usine: URL!, store: InterfaceStore!, maj: Updater!

    override func setUp() {
        p = dossierTemporaire()
        usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0")
        store = InterfaceStore(paths: p, usine: usine)
        maj = Updater(paths: p, store: store, coque: Version("2.0.0")!)
        ecrire(espaceValide, p.espace)
    }

    func test_version_ordering() {
        XCTAssertTrue(Version("2.0.10")! > Version("2.0.9")!)
        XCTAssertTrue(Version("2.1.0")! > Version("2.0.99")!)
        XCTAssertNil(Version("2.0"))
        XCTAssertNil(Version("../x"))
        XCTAssertEqual(Version("2.0.1")!.description, "2.0.1")
    }

    func test_available_picks_highest_newer_compatible() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p))
        XCTAssertNil(maj.disponible())
        paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        paquet(p.misesAJour.appendingPathComponent("2.0.3"), version: "2.0.3")
        paquet(p.misesAJour.appendingPathComponent("2.9.0"), version: "2.9.0", coqueMin: "3.0.0")
        paquet(p.misesAJour.appendingPathComponent("1.9.0"), version: "1.9.0")
        try FileManager.default.createDirectory(at: p.misesAJour.appendingPathComponent("vide"), withIntermediateDirectories: true)
        XCTAssertEqual(maj.disponible()?.1.version, "2.0.3")
    }

    func test_verify_rejects_bad_hash() throws {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        ecrire("js altéré", d.appendingPathComponent("app.js"))
        XCTAssertThrowsError(try maj.verifier(d)) { XCTAssertEqual($0 as? UpdateError, .empreinte("app.js")) }
    }

    func test_verify_rejects_too_old_shell() {
        let d = paquet(p.misesAJour.appendingPathComponent("2.5.0"), version: "2.5.0", coqueMin: "2.1.0")
        XCTAssertThrowsError(try maj.verifier(d)) { XCTAssertEqual($0 as? UpdateError, .coqueTropAncienne) }
    }

    func test_install_rejects_escaping_paths() throws {
        let fm = FileManager.default
        // chemin relatif qui sort du dossier, chemin absolu : déclarés dans le manifeste
        for mauvais in ["../x", "/etc/x", "a/../../x"] {
            let d = paquet(p.misesAJour.appendingPathComponent(UUID().uuidString), version: "2.0.1")
            var m = try Manifest.lire(d.appendingPathComponent("manifeste.json"))
            m.fichiers[mauvais] = "00"
            try JSONEncoder().encode(m).write(to: d.appendingPathComponent("manifeste.json"))
            signer(d)
            XCTAssertThrowsError(try maj.installer(d, backups: Backups(paths: p)), mauvais) { XCTAssertEqual($0 as? UpdateError, .cheminInterdit(mauvais)) }
        }
        // lien symbolique dans le paquet
        let lien = paquet(p.misesAJour.appendingPathComponent("lien"), version: "2.0.1")
        try fm.createSymbolicLink(at: lien.appendingPathComponent("secret"), withDestinationURL: p.espace)
        XCTAssertThrowsError(try maj.installer(lien, backups: Backups(paths: p))) { XCTAssertEqual($0 as? UpdateError, .cheminInterdit("secret")) }
        // fichier présent mais non déclaré
        let enTrop = paquet(p.misesAJour.appendingPathComponent("entrop"), version: "2.0.1")
        ecrire("x", enTrop.appendingPathComponent("intrus.js"))
        XCTAssertThrowsError(try maj.installer(enTrop, backups: Backups(paths: p))) { XCTAssertEqual($0 as? UpdateError, .cheminInterdit("intrus.js")) }
        // rien n'a été installé
        XCTAssertFalse(fm.fileExists(atPath: p.interface.appendingPathComponent("2.0.1").path))
        XCTAssertNil(store.actuelle)
    }

    func test_install_rejects_symlinked_package_root() throws {
        let dehors = paquet(p.racine.appendingPathComponent("dehors"), version: "2.0.1")
        ecrire("x", dehors.appendingPathComponent("fuite.txt"))
        let lien = p.misesAJour.appendingPathComponent("2.0.1")
        try FileManager.default.createSymbolicLink(at: lien, withDestinationURL: dehors)
        XCTAssertThrowsError(try maj.installer(lien, backups: Backups(paths: p))) { XCTAssertEqual($0 as? UpdateError, .cheminInterdit("2.0.1")) }
        XCTAssertNil(maj.disponible(), "un dossier de mise à jour qui est un lien n'est pas proposé")
        XCTAssertFalse(FileManager.default.fileExists(atPath: p.interface.appendingPathComponent("2.0.1").path))
    }

    func test_verify_requires_index_html() {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1", fichiers: ["app.js": "js"])
        XCTAssertThrowsError(try maj.verifier(d)) { XCTAssertEqual($0 as? UpdateError, .incomplet("index.html")) }
    }

    func test_verify_ignores_finder_files() throws {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        ecrire("", d.appendingPathComponent(".DS_Store"))
        XCTAssertEqual(try maj.verifier(d).version, "2.0.1")
        _ = try maj.installer(d, backups: Backups(paths: p))
        XCTAssertFalse(FileManager.default.fileExists(atPath: p.interface.appendingPathComponent("2.0.1/.DS_Store").path))
    }

    func test_install_backs_up_then_switches() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p))
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1", fichiers: ["index.html": "<html>", "app.js": "js", "sous/dossier/f.css": "c"])
        let m = try maj.installer(d, backups: Backups(paths: p))
        XCTAssertEqual(m.version, "2.0.1")
        XCTAssertEqual(store.actuelle, Version("2.0.1"))
        XCTAssertEqual(store.precedente, Version("2.0.0"))
        XCTAssertEqual(store.active()?.manifeste.version, "2.0.1")
        XCTAssertEqual(store.active()?.fichier("sous/dossier/f.css"), Data("c".utf8))
        XCTAssertTrue(Backups(paths: p).liste().contains { $0.lastPathComponent.contains("avant-maj-2.0.1") })
        XCTAssertEqual(store.historique().map(\.version), ["2.0.1", "2.0.0"])
    }

    func test_rollback_swaps_and_leaves_space_untouched() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p))
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1"), backups: Backups(paths: p))
        let avant = try Data(contentsOf: p.espace)
        try store.revenir()
        XCTAssertEqual(store.actuelle, Version("2.0.0"))
        XCTAssertEqual(store.precedente, Version("2.0.1"))
        XCTAssertEqual(try Data(contentsOf: p.espace), avant)
        XCTAssertEqual(maj.disponible()?.1.version, "2.0.1", "après un retour arrière, la version quittée peut être réinstallée")
    }

    func test_rollback_without_previous_throws() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p))
        XCTAssertThrowsError(try store.revenir()) { XCTAssertEqual($0 as? UpdateError, .rienAvant) }
    }
}

final class InterfaceStoreTests: XCTestCase {
    func test_missing_current_falls_back_to_factory() throws {
        let p = dossierTemporaire()
        let usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0")
        let store = InterfaceStore(paths: p, usine: usine)
        XCTAssertEqual(store.active()?.manifeste.version, "2.0.0", "rien d'installé")
        let maj = Updater(paths: p, store: store, coque: Version("2.0.0")!)
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1"), backups: Backups(paths: p))
        try FileManager.default.removeItem(at: p.interface.appendingPathComponent("2.0.1/app.js"))
        XCTAssertEqual(InterfaceStore(paths: p, usine: usine).active()?.manifeste.version, "2.0.0", "un fichier du manifeste manque")
        ecrire("pas du json", p.interface.appendingPathComponent("actuelle.json"))
        XCTAssertEqual(InterfaceStore(paths: p, usine: usine).active()?.manifeste.version, "2.0.0", "état illisible")
    }

    func test_interrupted_install_leaves_previous_active() throws {
        let p = dossierTemporaire()
        let usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0")
        let maj = Updater(paths: p, store: InterfaceStore(paths: p, usine: usine), coque: Version("2.0.0")!)
        _ = try maj.installer(usine, backups: Backups(paths: p))
        let orphelin = p.interface.appendingPathComponent("2.0.1.tmp")
        try FileManager.default.createDirectory(at: orphelin, withIntermediateDirectories: true)
        ecrire("<html>", orphelin.appendingPathComponent("index.html"))
        let store = InterfaceStore(paths: p, usine: usine)
        XCTAssertEqual(store.actuelle, Version("2.0.0"))
        XCTAssertEqual(store.active()?.manifeste.version, "2.0.0")
        XCTAssertFalse(FileManager.default.fileExists(atPath: orphelin.path))
        XCTAssertEqual(store.historique().map(\.version), ["2.0.0"])
    }
}
