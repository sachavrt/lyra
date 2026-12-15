import XCTest
@testable import LyraCore

/// Réécriture des copies de `sauvegardes/` (pour y chiffrer une note devenue « Hors IA »).
final class BackupEditorTests: XCTestCase {
    private let avant = #"{"version":2,"folders":[],"notes":[{"id":"a","title":"en clair"}],"prefs":{}}"#
    private let apres = #"{"version":2,"folders":[],"notes":[{"id":"a","noai":true,"iv":"x","boxa":"y"}],"prefs":{}}"#

    private func droits(_ url: URL) -> Int? { try? FileManager.default.attributesOfItem(atPath: url.path)[.posixPermissions] as? Int }

    func test_lists_only_json_files_of_the_backup_folder() throws {
        let p = dossierTemporaire()
        ecrire(avant, p.sauvegardes.appendingPathComponent("espace-2026-12-13-090000.json"))
        ecrire(avant, p.sauvegardes.appendingPathComponent("espace-avant-2.0.json"))
        ecrire(avant, p.sauvegardes.appendingPathComponent("Copie à la main.json"))
        ecrire("x", p.sauvegardes.appendingPathComponent("notes.txt"))
        ecrire("x", p.sauvegardes.appendingPathComponent(".cache.json"))
        try FileManager.default.createDirectory(at: p.sauvegardes.appendingPathComponent("dossier.json"), withIntermediateDirectories: true)
        XCTAssertEqual(BackupEditor(paths: p).noms(), ["Copie à la main.json", "espace-2026-12-13-090000.json", "espace-avant-2.0.json"])
        XCTAssertEqual(BackupEditor(paths: Paths(home: p.racine.appendingPathComponent("absent"))).noms(), [])
    }

    func test_reads_a_backup() throws {
        let p = dossierTemporaire()
        ecrire(avant, p.sauvegardes.appendingPathComponent("espace-2026-12-13-090000.json"))
        XCTAssertEqual(try BackupEditor(paths: p).lire("espace-2026-12-13-090000.json"), avant)
    }

    func test_rewrites_a_backup_in_one_go() throws {
        let p = dossierTemporaire()
        let copie = p.sauvegardes.appendingPathComponent("espace-2026-12-13-090000.json")
        let autre = p.sauvegardes.appendingPathComponent("espace-2026-12-12-090000.json")
        ecrire(avant, copie); ecrire(avant, autre)
        try BackupEditor(paths: p).reecrire("espace-2026-12-13-090000.json", contenu: apres)
        XCTAssertEqual(lire(copie), apres)
        XCTAssertEqual(lire(autre), avant)
        XCTAssertEqual(droits(copie), 0o600)
        // Aucun fichier provisoire ne reste, et le nombre de copies n'a pas changé.
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.sauvegardes.path).sorted(),
                       ["espace-2026-12-12-090000.json", "espace-2026-12-13-090000.json"])
    }

    func test_refuses_any_name_that_is_not_an_existing_backup() throws {
        let p = dossierTemporaire()
        ecrire(avant, p.espace)
        ecrire(avant, p.sauvegardes.appendingPathComponent("espace-2026-12-13-090000.json"))
        let e = BackupEditor(paths: p)
        for nom in ["../espace.json", "espace-2026-12-13-090000.json/../../espace.json", p.espace.path, "", ".", "..",
                    "nouvelle.json", "sous/espace.json", "espace-2026-12-13-090000", "espace-2026-12-13-090000.json\0"] {
            XCTAssertThrowsError(try e.reecrire(nom, contenu: apres), nom) { XCTAssertEqual($0 as? BackupEditError, .inconnue) }
            XCTAssertThrowsError(try e.lire(nom), nom) { XCTAssertEqual($0 as? BackupEditError, .inconnue) }
        }
        // L'espace lui-même n'est pas atteignable par ici, et rien n'a été créé.
        XCTAssertEqual(lire(p.espace), avant)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.sauvegardes.path), ["espace-2026-12-13-090000.json"])
        XCTAssertFalse(FileManager.default.fileExists(atPath: p.racine.appendingPathComponent("nouvelle.json").path))
    }

    func test_ignores_a_link_that_points_outside() throws {
        let p = dossierTemporaire()
        ecrire(avant, p.espace)
        try FileManager.default.createSymbolicLink(at: p.sauvegardes.appendingPathComponent("lien.json"), withDestinationURL: p.espace)
        let e = BackupEditor(paths: p)
        XCTAssertEqual(e.noms(), [])
        XCTAssertThrowsError(try e.reecrire("lien.json", contenu: apres))
        XCTAssertThrowsError(try e.lire("lien.json"))
        XCTAssertEqual(lire(p.espace), avant)
    }

    func test_refuses_content_that_is_not_a_space() throws {
        let p = dossierTemporaire()
        let copie = p.sauvegardes.appendingPathComponent("espace-2026-12-13-090000.json")
        ecrire(avant, copie)
        for contenu in ["", "pas du json", "[]", #"{"notes":"non"}"#, #"{"version":2}"#] {
            XCTAssertThrowsError(try BackupEditor(paths: p).reecrire("espace-2026-12-13-090000.json", contenu: contenu), contenu) {
                XCTAssertEqual($0 as? BackupEditError, .contenuInvalide)
            }
        }
        XCTAssertEqual(lire(copie), avant)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: p.sauvegardes.path), ["espace-2026-12-13-090000.json"])
    }

    func test_rotation_still_recognises_rewritten_backups() throws {
        let p = dossierTemporaire()
        ecrire(avant, p.espace)
        let b = Backups(paths: p, now: { date("2026-12-13 09:00:00") })
        try b.avantEcriture()
        try BackupEditor(paths: p).reecrire("espace-2026-12-13-090000.json", contenu: apres)
        try b.avantEcriture() // la copie du jour existe toujours : pas de nouvelle copie
        XCTAssertEqual(b.liste().map(\.lastPathComponent), ["espace-2026-12-13-090000.json"])
        XCTAssertEqual(lire(b.liste()[0]), apres)
    }
}
