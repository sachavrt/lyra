import XCTest
@testable import LyraCore

private func espace(_ ids: [String]) -> String {
    let notes = ids.map { #"{"id":"\#($0)","title":"t"}"# }.joined(separator: ",")
    return #"{"version":2,"folders":[],"notes":[\#(notes)],"prefs":{}}"#
}

final class EcritureTests: XCTestCase {
    func test_the_app_key_is_a_valid_public_key() {
        XCTAssertNotNil(ClePublique(base64: Coque.clePublique))
        XCTAssertNil(ClePublique(base64: "pas une clé"))
    }

    func test_a_sharp_drop_in_notes_is_reported_once_and_still_written() throws {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        ecrire(espace((1...12).map { "n\($0)" }), p.espace)
        var raisons: [String] = []
        try f.write(espace(["n1", "n2", "n3"])) { raisons.append($0); return true }
        XCTAssertEqual(raisons, ["chute"])
        XCTAssertEqual(lire(p.espace), espace(["n1", "n2", "n3"]), "l'écriture n'est pas refusée")
        try f.write(espace(["n1"])) { raisons.append($0); return true }
        XCTAssertEqual(raisons, ["chute"], "trois notes : plus assez pour parler de chute")
    }

    func test_ordinary_writes_report_nothing() throws {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        var raisons: [String] = []
        try f.write(espace(["a"])) { raisons.append($0); return true }                                   // premier enregistrement
        try f.write(espace((1...12).map { "n\($0)" })) { raisons.append($0); return true }
        try f.write(espace((1...7).map { "n\($0)" })) { raisons.append($0); return true }                 // 12 → 7 : pas une chute
        try f.write(espace(["a", "b", "c"])) { raisons.append($0); return true }                          // petit espace : jamais une chute
        XCTAssertEqual(raisons, [])
    }

    func test_a_note_that_is_not_a_note_is_reported_and_still_written() throws {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        var raisons: [String] = []
        let douteux = #"{"version":2,"notes":[1,{"title":"sans identifiant"},{"id":"a"}]}"#
        try f.write(douteux) { raisons.append($0); return true }
        XCTAssertEqual(raisons, ["forme"])
        XCTAssertEqual(lire(p.espace), douteux)
    }

    func test_orphan_temporary_files_are_removed() throws {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        ecrire("x", p.racine.appendingPathComponent(".espace-ABC.tmp"))
        ecrire("x", p.sauvegardes.appendingPathComponent(".reecriture-ABC.tmp"))
        ecrire(espaceValide, p.espace)
        f.nettoyerProvisoires()
        XCTAssertFalse(FileManager.default.fileExists(atPath: p.racine.appendingPathComponent(".espace-ABC.tmp").path))
        XCTAssertFalse(FileManager.default.fileExists(atPath: p.sauvegardes.appendingPathComponent(".reecriture-ABC.tmp").path))
        XCTAssertEqual(lire(p.espace), espaceValide)
    }

    func test_named_copies_do_not_push_out_daily_copies() throws {
        let p = dossierTemporaire()
        ecrire(espaceValide, p.espace)
        ecrire("ancien", p.sauvegardes.appendingPathComponent("espace-avant-2.0.json"))
        for jour in 1...28 { try Backups(paths: p, now: { date(String(format: "2026-01-%02d 08:00:00", jour)) }).avantEcriture() }
        for minute in 0..<25 { try Backups(paths: p, now: { date(String(format: "2026-02-01 09:%02d:00", minute)) }).marquer("avant-maj-2.0.\(minute)") }
        let noms = Backups(paths: p).liste().map(\.lastPathComponent)
        XCTAssertEqual(noms.filter { $0.hasPrefix("espace-2026-01-") }.count, 28, "les copies quotidiennes sont toutes là")
        XCTAssertEqual(noms.filter { $0.contains("avant-maj") }.count, Backups.nommeesConservees)
        XCTAssertFalse(noms.contains { $0.contains("avant-maj-2.0.0.json") }, "ce sont les plus anciennes copies nommées qui partent")
        XCTAssertTrue(noms.contains("espace-avant-2.0.json"))
    }

    func test_a_backup_rewrite_must_keep_the_same_notes() throws {
        let p = dossierTemporaire()
        let copie = p.sauvegardes.appendingPathComponent("espace-2026-12-13-090000.json")
        ecrire(espace(["a", "b"]), copie)
        let e = BackupEditor(paths: p)
        for contenu in [espace(["a"]), espace(["a", "c"]), espace(["a", "b", "c"]), #"{"notes":[]}"#] {
            XCTAssertThrowsError(try e.reecrire("espace-2026-12-13-090000.json", contenu: contenu), contenu) {
                XCTAssertEqual($0 as? BackupEditError, .contenuInvalide)
            }
        }
        XCTAssertEqual(lire(copie), espace(["a", "b"]))
        let chiffre = #"{"version":2,"folders":[],"notes":[{"id":"b","noai":true,"boxa":"y"},{"id":"a","title":"t"}],"prefs":{}}"#
        XCTAssertNoThrow(try e.reecrire("espace-2026-12-13-090000.json", contenu: chiffre))
        XCTAssertEqual(lire(copie), chiffre)
    }
}

final class SecoursTests: XCTestCase {
    private func cas(_ jour: String = "2026-12-17 10:00:00") -> (Paths, URL, Secours) {
        let p = dossierTemporaire()
        ecrire(espace(["a"]), p.espace)
        let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-secours-\(UUID().uuidString)")
        try! FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
        return (p, dossier, Secours(paths: p, now: { date(jour) }))
    }

    func test_state_always_carries_its_four_keys() throws {
        let (_, _, s) = cas()
        let json = String(data: try JSONEncoder().encode(s.etat()), encoding: .utf8)!
        for cle in [#""dossier":null"#, #""derniere":null"#, #""copies":0"#, #""erreur":null"#] { XCTAssertTrue(json.contains(cle), json) }
    }

    func test_off_by_default() {
        let (_, _, s) = cas()
        XCTAssertNil(s.etat().dossier)
        XCTAssertEqual(s.etat().copies, 0)
        s.siNecessaire()
        XCTAssertNil(s.etat().erreur)
    }

    func test_choosing_a_folder_makes_a_first_copy() throws {
        let (p, dossier, s) = cas()
        try s.choisir(dossier)
        let copie = dossier.appendingPathComponent("Lyra Backup/lyra-2026-12-17.json")
        XCTAssertEqual(lire(copie), lire(p.espace))
        let e = s.etat()
        XCTAssertEqual(e.dossier, dossier.path)
        XCTAssertEqual(e.derniere, "2026-12-17")
        XCTAssertEqual(e.copies, 1)
        XCTAssertNil(e.erreur)
        // Le choix est retenu d'un lancement à l'autre.
        XCTAssertEqual(Secours(paths: p).etat().dossier, dossier.path)
    }

    func test_one_copy_a_day_refreshed_on_demand() throws {
        let (p, dossier, s) = cas()
        try s.choisir(dossier)
        ecrire(espace(["a", "b"]), p.espace)
        s.siNecessaire()
        let copie = dossier.appendingPathComponent("Lyra Backup/lyra-2026-12-17.json")
        XCTAssertEqual(lire(copie), espace(["a"]), "la copie du jour existe : rien n'est refait")
        try s.copier()
        XCTAssertEqual(lire(copie), espace(["a", "b"]))
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: dossier.appendingPathComponent("Lyra Backup").path), ["lyra-2026-12-17.json"])
    }

    func test_keeps_the_last_fourteen_days() throws {
        let (p, dossier, s) = cas()
        try s.choisir(dossier)
        for jour in 1...20 { try Secours(paths: p, now: { date(String(format: "2027-01-%02d 08:00:00", jour)) }).copier() }
        let noms = try FileManager.default.contentsOfDirectory(atPath: dossier.appendingPathComponent("Lyra Backup").path).sorted()
        XCTAssertEqual(noms.count, Secours.conservees)
        XCTAssertEqual(noms.last, "lyra-2027-01-20.json")
        XCTAssertFalse(noms.contains("lyra-2026-12-17.json"))
        // Un fichier qui n'est pas une copie de Lyra n'est jamais supprimé.
        ecrire("x", dossier.appendingPathComponent("Lyra Backup/notes.txt"))
        try Secours(paths: p, now: { date("2027-01-21 08:00:00") }).copier()
        XCTAssertTrue(FileManager.default.fileExists(atPath: dossier.appendingPathComponent("Lyra Backup/notes.txt").path))
    }

    func test_refuses_a_folder_inside_lyra_or_missing() {
        let (p, dossier, s) = cas()
        XCTAssertThrowsError(try s.choisir(p.racine)) { XCTAssertEqual($0 as? SecoursError, .dansLyra) }
        XCTAssertThrowsError(try s.choisir(p.sauvegardes)) { XCTAssertEqual($0 as? SecoursError, .dansLyra) }
        XCTAssertThrowsError(try s.choisir(dossier.appendingPathComponent("absent"))) { XCTAssertEqual($0 as? SecoursError, .introuvable) }
        XCTAssertNil(s.etat().dossier)
    }

    func test_an_unreachable_folder_is_reported_and_never_blocks() throws {
        let (p, dossier, _) = cas()
        var maintenant = date("2026-12-17 10:00:00")
        let s = Secours(paths: p, now: { maintenant })
        try s.choisir(dossier)
        try FileManager.default.removeItem(at: dossier)
        s.siNecessaire()   // la copie du jour est faite : on ne retourne pas voir le disque
        XCTAssertNil(s.etat().erreur)
        maintenant = date("2026-12-18 08:00:00")
        s.siNecessaire()   // le lendemain : la copie échoue, sans rien lever
        XCTAssertNotNil(s.etat().erreur)
        XCTAssertEqual(s.etat().dossier, dossier.path, "le réglage est gardé : le disque reviendra peut-être")
    }

    func test_stopping_keeps_the_copies() throws {
        let (p, dossier, s) = cas()
        try s.choisir(dossier)
        s.arreter()
        XCTAssertNil(s.etat().dossier)
        XCTAssertNil(Secours(paths: p).etat().dossier)
        XCTAssertTrue(FileManager.default.fileExists(atPath: dossier.appendingPathComponent("Lyra Backup/lyra-2026-12-17.json").path))
    }
}

final class PublicationTests: XCTestCase {
    var p: Paths!, usine: URL!, store: InterfaceStore!, maj: Updater!
    var demandes: [URL] = []

    override func setUp() {
        p = dossierTemporaire()
        usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0", signe: false)
        store = InterfaceStore(paths: p, usine: usine)
        maj = Updater(paths: p, store: store, coque: Version("2.0.0")!)
        ecrire(espaceValide, p.espace)
        _ = try! maj.installer(usine, backups: Backups(paths: p), signature: false)
        demandes = []
    }

    private func chercher(annonce: String, paquet: Data? = nil) throws -> Publication.Resultat {
        try Publication.chercher(actuelle: store.actuelle, coque: Version("2.0.0")!, updater: maj) { url, _ in
            self.demandes.append(url)
            if url == Publication.annonce { return Data(annonce.utf8) }
            guard let paquet else { throw URLError(.fileDoesNotExist) }
            return paquet
        }
    }

    func test_up_to_date_downloads_nothing_more() throws {
        XCTAssertEqual(try chercher(annonce: #"{"version":"2.0.0","coqueMin":"2.0.0"}"#), .aJour)
        XCTAssertEqual(try chercher(annonce: #"{"version":"1.9.0","coqueMin":"1.0.0"}"#), .aJour)
        XCTAssertEqual(demandes, [Publication.annonce, Publication.annonce])
    }

    func test_a_version_that_needs_a_newer_app_is_not_downloaded() throws {
        XCTAssertEqual(try chercher(annonce: #"{"version":"2.5.0","coqueMin":"2.5.0"}"#), .appRequise("2.5.0"))
        XCTAssertEqual(demandes, [Publication.annonce])
    }

    func test_downloads_verifies_and_files_the_package() throws {
        let source = LyraCoreTests.paquet(p.racine.appendingPathComponent("source"), version: "2.0.1")
        XCTAssertEqual(try chercher(annonce: #"{"version":"2.0.1","coqueMin":"2.0.0"}"#, paquet: paquetEnUnFichier(source)), .disponible("2.0.1"))
        XCTAssertEqual(demandes.last?.absoluteString, "https://github.com/sachavrt/lyra/releases/download/v2.0.1/Lyra-interface-2.0.1.json")
        XCTAssertEqual(maj.disponible()?.1.version, "2.0.1")
        // Déjà là et vérifié : une seconde recherche ne le retélécharge pas.
        demandes = []
        XCTAssertEqual(try chercher(annonce: #"{"version":"2.0.1","coqueMin":"2.0.0"}"#), .disponible("2.0.1"))
        XCTAssertEqual(demandes, [Publication.annonce])
    }

    func test_an_unreachable_address_is_not_an_unreadable_announcement() {
        XCTAssertThrowsError(try Publication.chercher(actuelle: store.actuelle, coque: Version("2.0.0")!, updater: maj) { _, _ in
            throw URLError(.notConnectedToInternet)
        }) { XCTAssertEqual(($0 as? URLError)?.code, .notConnectedToInternet) }
    }

    func test_refuses_what_does_not_match_the_announcement() throws {
        XCTAssertThrowsError(try chercher(annonce: "pas du json")) { XCTAssertEqual($0 as? PublicationError, .annonceIllisible) }
        XCTAssertThrowsError(try chercher(annonce: #"{"version":"../x","coqueMin":"2.0.0"}"#))
        let autre = LyraCoreTests.paquet(p.racine.appendingPathComponent("autre"), version: "2.0.9")
        XCTAssertThrowsError(try chercher(annonce: #"{"version":"2.0.1","coqueMin":"2.0.0"}"#, paquet: paquetEnUnFichier(autre)))
        XCTAssertNil(maj.disponible(), "un paquet qui n'est pas la version annoncée n'est pas gardé")
        let nonSigne = LyraCoreTests.paquet(p.racine.appendingPathComponent("nonsigne"), version: "2.0.1", signe: false)
        ecrire("AAAA", nonSigne.appendingPathComponent("manifeste.sig"))
        XCTAssertThrowsError(try chercher(annonce: #"{"version":"2.0.1","coqueMin":"2.0.0"}"#, paquet: paquetEnUnFichier(nonSigne))) {
            XCTAssertEqual($0 as? UpdateError, .signature)
        }
    }
}
