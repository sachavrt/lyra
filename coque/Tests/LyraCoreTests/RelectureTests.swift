import XCTest
import CryptoKit
@testable import LyraCore

/// Les défauts trouvés par la relecture indépendante de la coque 2.4.0, chacun avec l'essai qui le reproduit.
final class RelectureTests: XCTestCase {
    var p: Paths!, usine: URL!, store: InterfaceStore!, maj: Updater!

    override func setUp() {
        p = dossierTemporaire()
        usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0", signe: false)
        store = InterfaceStore(paths: p, usine: usine)
        maj = Updater(paths: p, store: store, coque: Version("2.0.0")!)
        ecrire(espaceValide, p.espace)
    }

    private func sha(_ texte: String) -> String { SHA256.hash(data: Data(texte.utf8)).map { String(format: "%02x", $0) }.joined() }

    /// Le manifeste dont on vérifie la signature et celui dont on lit les empreintes doivent être les mêmes octets :
    /// sinon, un programme qui échange le fichier entre les deux lectures fait servir des fichiers non signés.
    func test_swapping_the_manifest_during_loading_never_serves_unsigned_files() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1"), backups: Backups(paths: p))
        let d = p.interface.appendingPathComponent("2.0.1")
        let authentique = try Data(contentsOf: d.appendingPathComponent("manifeste.json"))
        ecrire("PIRATE", d.appendingPathComponent("index.html"))
        let faux = try JSONEncoder().encode(Manifest(version: "2.0.1", date: "2026-12-13", nouveautes: ["x"], coqueMin: "2.0.0", format: 2,
                                                     fichiers: ["index.html": sha("PIRATE"), "app.js": sha("js")]))
        let a = p.racine.appendingPathComponent("m-a"), b = p.racine.appendingPathComponent("m-b")
        let cible = d.appendingPathComponent("manifeste.json").path
        let arret = DispatchSemaphore(value: 0)
        let bascule = Thread {
            while arret.wait(timeout: .now()) == .timedOut {
                try? authentique.write(to: a); rename(a.path, cible)
                try? faux.write(to: b); rename(b.path, cible)
            }
        }
        bascule.start()
        var pirate = 0
        for _ in 0..<1500 where InterfaceStore(paths: p, usine: usine).active()?.fichier("index.html") == Data("PIRATE".utf8) { pirate += 1 }
        arret.signal()
        while !bascule.isFinished { usleep(1000) }
        XCTAssertEqual(pirate, 0, "du contenu non signé a été servi")
    }

    /// LYRA_HOME qui désigne le vrai dossier (directement ou par un lien) n'en fait pas un dossier d'essai.
    func test_the_real_folder_stays_real_however_it_is_named() throws {
        let vrai = dossierTemporaire().racine
        let lien = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-lien-\(UUID().uuidString)")
        try FileManager.default.createSymbolicLink(at: lien, withDestinationURL: vrai)
        XCTAssertTrue(Paths(environnement: [:], reelle: vrai).reel)
        XCTAssertTrue(Paths(environnement: ["LYRA_HOME": vrai.path], reelle: vrai).reel)
        XCTAssertTrue(Paths(environnement: ["LYRA_HOME": vrai.path + "/"], reelle: vrai).reel)
        XCTAssertTrue(Paths(environnement: ["LYRA_HOME": lien.path], reelle: vrai).reel)
        XCTAssertTrue(Paths(home: lien, reelle: vrai).reel)
        let essai = Paths(environnement: ["LYRA_HOME": p.racine.path], reelle: vrai)
        XCTAssertFalse(essai.reel)
        XCTAssertEqual(essai.racine.path, p.racine.path)
    }

    /// Une version qui n'a pas démarré sur ce Mac n'est ni retéléchargée ni reproposée.
    func test_a_version_set_aside_is_not_downloaded_again() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        let source = paquet(p.racine.appendingPathComponent("source"), version: "2.0.2")
        try maj.recevoir(paquetEnUnFichier(source))
        maj.ecarter("2.0.2")
        var demandes = 0
        XCTAssertThrowsError(try Publication.chercher(actuelle: store.actuelle, coque: Version("2.0.0")!, updater: maj) { url, _ in
            demandes += 1
            return url == Publication.annonce ? Data(#"{"version":"2.0.2","coqueMin":"2.0.0"}"#.utf8) : paquetEnUnFichier(source)
        }) { XCTAssertEqual($0 as? UpdateError, .dejaEcartee("2.0.2")) }
        XCTAssertEqual(demandes, 1, "le paquet n'est pas retéléchargé")
        XCTAssertThrowsError(try maj.recevoir(paquetEnUnFichier(source))) { XCTAssertEqual($0 as? UpdateError, .dejaEcartee("2.0.2")) }
        XCTAssertNil(maj.disponible())
    }

    /// Les fichiers d'un paquet reçu ne peuvent pas remplacer son manifeste ni sa signature.
    func test_a_received_package_cannot_carry_its_own_manifest() throws {
        let annonce = paquet(p.racine.appendingPathComponent("annonce"), version: "2.0.1")
        let autre = paquet(p.racine.appendingPathComponent("autre"), version: "2.0.9")
        for noms in [("manifeste.json", "manifeste.sig"), ("Manifeste.JSON", "MANIFESTE.sig")] {
            let piege = paquetEnUnFichier(annonce) { objet in
                var f = objet["fichiers"] as! [String: String]
                f[noms.0] = try! Data(contentsOf: autre.appendingPathComponent("manifeste.json")).base64EncodedString()
                f[noms.1] = try! Data(contentsOf: autre.appendingPathComponent("manifeste.sig")).base64EncodedString()
                objet["fichiers"] = f
            }
            XCTAssertThrowsError(try maj.recevoir(piege), noms.0)
        }
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.misesAJour.path), [])
    }

    /// Une version « en service » qu'on ne peut pas vérifier ne bloque pas les mises à jour : l'état est réparé au lancement.
    func test_an_unverifiable_current_version_is_repaired_at_launch() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        ecrire(#"{"version":"9.0.0","precedente":"2.0.0"}"#, p.interface.appendingPathComponent("actuelle.json"))
        paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        XCTAssertNil(maj.disponible(), "avant réparation, la version fantôme masque tout")
        XCTAssertEqual(try maj.installerUsineSiPlusRecente(backups: Backups(paths: p))?.version, "2.0.0")
        XCTAssertEqual(store.actuelle, Version("2.0.0"))
        XCTAssertEqual(maj.disponible()?.1.version, "2.0.1")
        XCTAssertFalse(store.peutRevenir)
    }

    /// App remplacée pendant qu'une mise à jour était encore à l'essai : la version jamais démarrée ne devient pas « la précédente ».
    func test_a_pending_trial_is_cancelled_when_a_newer_factory_takes_over() throws {
        _ = try maj.installer(usine, backups: Backups(paths: p), signature: false)
        _ = try maj.installer(paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1"), backups: Backups(paths: p), essai: true)
        let nouvelle = paquet(p.racine.appendingPathComponent("usine-2.1.0"), version: "2.1.0", signe: false)
        let store2 = InterfaceStore(paths: p, usine: nouvelle)
        let maj2 = Updater(paths: p, store: store2, coque: Version("2.1.0")!)
        XCTAssertEqual(try maj2.installerUsineSiPlusRecente(backups: Backups(paths: p))?.version, "2.1.0")
        XCTAssertEqual(store2.actuelle, Version("2.1.0"))
        XCTAssertEqual(store2.precedente, Version("2.0.0"))
        XCTAssertNil(store2.enEssai)
    }

    func test_leftovers_of_an_interrupted_download_are_removed() throws {
        try FileManager.default.createDirectory(at: p.misesAJour.appendingPathComponent(".recu-ABC"), withIntermediateDirectories: true)
        paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1")
        maj.nettoyer()
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.misesAJour.path), ["2.0.1"])
    }

    // MARK: Écriture et sauvegardes

    private func espace(_ n: Int) -> String {
        #"{"version":2,"notes":[\#((0..<n).map { #"{"id":"n\#($0)"}"# }.joined(separator: ","))]}"#
    }

    func test_every_sharp_drop_is_reported_not_only_the_first() throws {
        let f = SpaceFile(paths: p)
        ecrire(espace(100), p.espace)
        var raisons: [String] = []
        try f.write(espace(40)) { raisons.append($0); return true }
        try f.write(espace(0)) { raisons.append($0); return true }
        XCTAssertEqual(raisons, ["chute", "chute"])
    }

    func test_a_copy_that_failed_is_tried_again_at_the_next_odd_write() throws {
        let f = SpaceFile(paths: p)
        let douteux = #"{"version":2,"notes":[{"title":"sans identifiant"}]}"#
        var appels = 0
        try f.write(douteux) { _ in appels += 1; return false }   // la copie a échoué
        try f.write(douteux) { _ in appels += 1; return true }
        try f.write(douteux) { _ in appels += 1; return true }
        XCTAssertEqual(appels, 2, "retentée tant qu'elle n'a pas réussi, puis une fois suffit")
    }

    func test_a_day_that_starts_with_a_named_copy_still_gets_its_daily_copy() throws {
        let b = Backups(paths: p, now: { date("2026-12-13 09:00:00") })
        try b.marquer("avant-maj-2.0.1")
        try Backups(paths: p, now: { date("2026-12-13 09:05:00") }).avantEcriture()
        try Backups(paths: p, now: { date("2026-12-13 09:06:00") }).avantEcriture()
        XCTAssertEqual(b.liste().map(\.lastPathComponent), ["espace-2026-12-13-090000-avant-maj-2.0.1.json", "espace-2026-12-13-090500.json"])
    }

    func test_rotation_never_deletes_a_file_the_user_named() throws {
        let aMoi = "espace-2026-01-01-101500 copie a garder.json"
        ecrire("x", p.sauvegardes.appendingPathComponent(aMoi))
        for minute in 0..<25 { try Backups(paths: p, now: { date(String(format: "2026-02-01 09:%02d:00", minute)) }).marquer("avant-maj-2.0.\(minute)") }
        XCTAssertTrue(Backups(paths: p).liste().map(\.lastPathComponent).contains(aMoi))
    }

    // MARK: Dossier de secours

    private func dossierDeSecours() -> URL {
        let d = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-secours-\(UUID().uuidString)")
        try! FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    func test_a_failed_daily_copy_is_tried_again_later_the_same_day() throws {
        let dossier = dossierDeSecours()
        var maintenant = date("2026-12-17 10:00:00")
        let s = Secours(paths: p, now: { maintenant })
        try s.choisir(dossier)
        try FileManager.default.removeItem(at: dossier)                      // disque débranché
        maintenant = date("2026-12-18 09:00:00")
        s.siNecessaire()
        XCTAssertNotNil(s.etat().erreur)
        try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)   // rebranché
        maintenant = date("2026-12-18 09:01:00")
        s.siNecessaire()
        XCTAssertNotNil(s.etat().erreur, "pas de nouvel essai à chaque enregistrement")
        maintenant = date("2026-12-18 09:20:00")
        s.siNecessaire()
        XCTAssertNil(s.etat().erreur)
        XCTAssertEqual(s.etat().derniere, "2026-12-18")
    }

    func test_backup_subfolder_that_leads_back_into_lyra_is_refused() throws {
        let dossier = dossierDeSecours()
        try FileManager.default.createSymbolicLink(at: dossier.appendingPathComponent("Lyra Backup"), withDestinationURL: p.sauvegardes)
        XCTAssertThrowsError(try Secours(paths: p).choisir(dossier)) { XCTAssertEqual($0 as? SecoursError, .dansLyra) }
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.sauvegardes.path), [])
        XCTAssertNil(Secours(paths: p).etat().dossier)
    }

    func test_rotation_only_removes_plain_copy_files_and_clears_stale_temporaries() throws {
        let dossier = dossierDeSecours(), rangee = dossier.appendingPathComponent("Lyra Backup")
        try FileManager.default.createDirectory(at: rangee.appendingPathComponent("lyra-2020-01-01.json"), withIntermediateDirectories: true)
        ecrire("x", rangee.appendingPathComponent("lyra-2020-01-01.json/a-moi.txt"))
        ecrire("x", rangee.appendingPathComponent(".lyra-ABC.tmp"))
        try Secours(paths: p, now: { date("2026-12-17 10:00:00") }).choisir(dossier)
        for jour in 1...16 { try Secours(paths: p, now: { date(String(format: "2027-01-%02d 08:00:00", jour)) }).copier() }
        XCTAssertTrue(FileManager.default.fileExists(atPath: rangee.appendingPathComponent("lyra-2020-01-01.json/a-moi.txt").path))
        XCTAssertFalse(FileManager.default.fileExists(atPath: rangee.appendingPathComponent(".lyra-ABC.tmp").path))
    }
}
