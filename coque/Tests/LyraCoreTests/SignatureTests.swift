import XCTest
import CryptoKit
@testable import LyraCore

/// Un paquet « en un seul fichier », tel qu'il est publié : le manifeste, sa signature et chaque fichier en base64.
func paquetEnUnFichier(_ dossier: URL, retouche: (inout [String: Any]) -> Void = { _ in }) -> Data {
    let m = try! Manifest.lire(dossier.appendingPathComponent("manifeste.json"))
    var fichiers: [String: String] = [:]
    for nom in m.fichiers.keys { fichiers[nom] = try! Data(contentsOf: dossier.appendingPathComponent(nom)).base64EncodedString() }
    var objet: [String: Any] = ["format": 1, "manifeste": lire(dossier.appendingPathComponent("manifeste.json")),
                                "signature": lire(dossier.appendingPathComponent("manifeste.sig")), "fichiers": fichiers]
    retouche(&objet)
    return try! JSONSerialization.data(withJSONObject: objet)
}

final class SignatureTests: XCTestCase {
    var p: Paths!, usine: URL!, store: InterfaceStore!, maj: Updater!

    override func setUp() {
        p = dossierTemporaire()
        usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0", signe: false)
        store = InterfaceStore(paths: p, usine: usine)
        maj = Updater(paths: p, store: store, coque: Version("2.0.0")!)
        ecrire(espaceValide, p.espace)
    }

    // MARK: Signature des paquets

    func test_unsigned_package_is_refused_and_not_offered() throws {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1", signe: false)
        XCTAssertThrowsError(try maj.verifier(d)) { XCTAssertEqual($0 as? UpdateError, .signature) }
        XCTAssertNil(maj.disponible())
        XCTAssertThrowsError(try maj.installer(d, backups: Backups(paths: p)))
        XCTAssertNil(store.actuelle)
    }

    func test_package_signed_by_another_key_is_refused() {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1", signe: false)
        signer(d, avec: Curve25519.Signing.PrivateKey())
        XCTAssertThrowsError(try maj.verifier(d)) { XCTAssertEqual($0 as? UpdateError, .signature) }
        XCTAssertNil(maj.disponible())
    }

    func test_manifest_changed_after_signing_is_refused() throws {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        var m = try Manifest.lire(d.appendingPathComponent("manifeste.json"))
        m.nouveautes = ["Autre chose"]
        try JSONEncoder().encode(m).write(to: d.appendingPathComponent("manifeste.json"))
        XCTAssertThrowsError(try maj.verifier(d)) { XCTAssertEqual($0 as? UpdateError, .signature) }
    }

    func test_signature_file_is_not_an_undeclared_file_and_is_installed() throws {
        let d = paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        _ = try maj.installer(d, backups: Backups(paths: p))
        XCTAssertTrue(FileManager.default.fileExists(atPath: p.interface.appendingPathComponent("2.0.1/manifeste.sig").path))
    }

    func test_factory_installs_without_signature() throws {
        XCTAssertEqual(try maj.installer(usine, backups: Backups(paths: p), signature: false).version, "2.0.0")
        XCTAssertEqual(store.actuelle, Version("2.0.0"))
    }

    func test_available_ignores_set_aside_and_misnamed_folders() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        paquet(p.misesAJour.appendingPathComponent("2.0.1.echec"), version: "2.0.1")
        paquet(p.misesAJour.appendingPathComponent("un-dossier"), version: "2.0.2")
        XCTAssertNil(maj.disponible())
        paquet(p.misesAJour.appendingPathComponent("2.0.3"), version: "2.0.3")
        XCTAssertEqual(maj.disponible()?.1.version, "2.0.3")
    }

    // MARK: Paquet reçu en un seul fichier

    func test_receives_a_single_file_package() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        let source = paquet(p.racine.appendingPathComponent("source"), version: "2.0.1", fichiers: ["index.html": "<html>", "app.js": "js", "sous/f.css": "c"])
        XCTAssertEqual(try maj.recevoir(paquetEnUnFichier(source)).version, "2.0.1")
        XCTAssertEqual(lire(p.misesAJour.appendingPathComponent("2.0.1/sous/f.css")), "c")
        XCTAssertEqual(maj.disponible()?.1.version, "2.0.1")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.misesAJour.path), ["2.0.1"])
        // Le recevoir une seconde fois remplace le dossier sans erreur.
        XCTAssertNoThrow(try maj.recevoir(paquetEnUnFichier(source)))
    }

    func test_refuses_a_received_package_that_does_not_verify() throws {
        let source = paquet(p.racine.appendingPathComponent("source"), version: "2.0.1")
        let alteree = paquetEnUnFichier(source) { objet in
            var f = objet["fichiers"] as! [String: String]; f["app.js"] = Data("autre".utf8).base64EncodedString(); objet["fichiers"] = f
        }
        XCTAssertThrowsError(try maj.recevoir(alteree)) { XCTAssertEqual($0 as? UpdateError, .empreinte("app.js")) }
        let sansSignature = paquetEnUnFichier(source) { $0["signature"] = "AAAA" }
        XCTAssertThrowsError(try maj.recevoir(sansSignature)) { XCTAssertEqual($0 as? UpdateError, .signature) }
        for mauvais in ["../x", "/etc/x", "a/../../x", ""] {
            let sortant = paquetEnUnFichier(source) { objet in
                var f = objet["fichiers"] as! [String: String]; f[mauvais] = "eA=="; objet["fichiers"] = f
            }
            XCTAssertThrowsError(try maj.recevoir(sortant), mauvais)
        }
        XCTAssertThrowsError(try maj.recevoir(Data("pas un paquet".utf8))) { XCTAssertEqual($0 as? UpdateError, .manifesteIllisible) }
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.misesAJour.path), [], "rien ne reste d'un paquet refusé")
        XCTAssertFalse(FileManager.default.fileExists(atPath: p.racine.appendingPathComponent("x").path))
    }

    // MARK: Ce qui est servi à la fenêtre

    func test_serves_exactly_what_was_verified() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1"), backups: Backups(paths: p))
        XCTAssertEqual(store.active()?.fichier("app.js"), Data("js".utf8))
        XCTAssertNotNil(store.active()?.fichier("manifeste.json"))
        XCTAssertNil(store.active()?.fichier("../../espace.json"))
        // Le fichier change sur le disque après le chargement : la fenêtre reçoit toujours ce qui a été vérifié.
        ecrire("js piégé", p.interface.appendingPathComponent("2.0.1/app.js"))
        XCTAssertEqual(store.active()?.fichier("app.js"), Data("js".utf8))
        // Au lancement suivant, la version altérée n'est plus servie : c'est l'interface d'usine.
        let relance = InterfaceStore(paths: p, usine: usine)
        XCTAssertEqual(relance.active()?.manifeste.version, "2.0.0")
    }

    func test_unsigned_installed_version_is_not_served_nor_offered_for_rollback() throws {
        // Une version installée par une coque d'avant les signatures.
        paquet(p.interface.appendingPathComponent("2.0.5"), version: "2.0.5", signe: false)
        ecrire(#"{"version":"2.0.5"}"#, p.interface.appendingPathComponent("actuelle.json"))
        XCTAssertEqual(store.active()?.manifeste.version, "2.0.0")
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.6"), version: "2.0.6"), backups: Backups(paths: p))
        XCTAssertEqual(store.precedente, Version("2.0.5"))
        XCTAssertFalse(store.peutRevenir)
        XCTAssertThrowsError(try store.revenir()) { XCTAssertEqual($0 as? UpdateError, .rienAvant) }
    }

    func test_factory_copy_is_served_without_signature() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        let relance = InterfaceStore(paths: p, usine: usine)
        XCTAssertEqual(relance.active()?.manifeste.version, "2.0.0")
        XCTAssertEqual(relance.active()?.fichier("index.html"), Data("<html>".utf8))
    }

    func test_damaged_factory_serves_nothing() {
        ecrire("abîmé", usine.appendingPathComponent("app.js"))
        XCTAssertNil(InterfaceStore(paths: p, usine: usine).active())
    }

    // MARK: Mise à jour à l'essai

    private func troisVersions() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1"), backups: Backups(paths: p))
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.2"), version: "2.0.2"), backups: Backups(paths: p), essai: true)
    }

    func test_a_trial_that_starts_is_confirmed() throws {
        try troisVersions()
        XCTAssertEqual(store.enEssai, Version("2.0.2"))
        XCTAssertEqual(InterfaceStore(paths: p, usine: usine).enEssai, Version("2.0.2"), "l'essai survit à une relance")
        store.confirmer()
        XCTAssertNil(store.enEssai)
        XCTAssertEqual(store.actuelle, Version("2.0.2"))
        XCTAssertEqual(store.precedente, Version("2.0.1"))
    }

    func test_a_trial_that_fails_restores_the_exact_previous_state() throws {
        try troisVersions()
        XCTAssertEqual(store.annulerEssai(), Version("2.0.1"))
        XCTAssertNil(store.enEssai)
        XCTAssertEqual(store.actuelle, Version("2.0.1"))
        XCTAssertEqual(store.precedente, Version("2.0.0"), "« Revenir à la version précédente » ne propose pas la version ratée")
        XCTAssertNil(store.annulerEssai(), "rien à annuler")
        maj.ecarter("2.0.2")
        XCTAssertNil(maj.disponible(), "la version mise de côté n'est plus proposée")
    }

    // MARK: Interface d'usine plus récente (l'app a été remplacée)

    func test_newer_factory_takes_over_older_current() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        XCTAssertNil(try maj.installerUsineSiPlusRecente(backups: Backups(paths: p)), "même version : rien à faire")
        let nouvelle = paquet(p.racine.appendingPathComponent("usine-2.1.0"), version: "2.1.0", signe: false)
        let store2 = InterfaceStore(paths: p, usine: nouvelle)
        let maj2 = Updater(paths: p, store: store2, coque: Version("2.1.0")!)
        XCTAssertEqual(try maj2.installerUsineSiPlusRecente(backups: Backups(paths: p))?.version, "2.1.0")
        XCTAssertEqual(store2.actuelle, Version("2.1.0"))
        XCTAssertEqual(store2.active()?.manifeste.version, "2.1.0")
        XCTAssertTrue(Backups(paths: p).liste().contains { $0.lastPathComponent.contains("avant-maj-2.1.0") })
        // Une interface plus récente que celle de l'app, installée par le menu, reste en service.
        _ = try maj2.installer(paquet(p.misesAJour.appendingPathComponent("2.2.0"), version: "2.2.0"), backups: Backups(paths: p))
        XCTAssertNil(try maj2.installerUsineSiPlusRecente(backups: Backups(paths: p)))
        XCTAssertEqual(store2.actuelle, Version("2.2.0"))
    }

    func test_first_launch_installs_factory() throws {
        XCTAssertEqual(try maj.installerUsineSiPlusRecente(backups: Backups(paths: p))?.version, "2.0.0")
        XCTAssertEqual(store.actuelle, Version("2.0.0"))
    }
}
