import XCTest
@testable import LyraCore

final class BackupsTests: XCTestCase {
    func test_no_space_file_means_no_backup() throws {
        let p = dossierTemporaire()
        try Backups(paths: p).avantEcriture()
        XCTAssertEqual(Backups(paths: p).liste(), [])
    }

    func test_first_write_of_day_makes_one_backup() throws {
        let p = dossierTemporaire()
        ecrire(espaceValide, p.espace)
        var maintenant = date("2026-12-13 09:00:00")
        let b = Backups(paths: p, now: { maintenant })
        try b.avantEcriture()
        maintenant = date("2026-12-13 15:30:00"); try b.avantEcriture()
        maintenant = date("2026-12-13 23:59:59"); try b.avantEcriture()
        XCTAssertEqual(b.liste().map(\.lastPathComponent), ["espace-2026-12-13-090000.json"])
        maintenant = date("2026-12-14 00:00:01"); try b.avantEcriture()
        XCTAssertEqual(b.liste().count, 2)
        XCTAssertEqual(lire(b.liste()[0]), espaceValide)
    }

    func test_marquer_names_the_reason() throws {
        let p = dossierTemporaire()
        ecrire(espaceValide, p.espace)
        let b = Backups(paths: p, now: { date("2026-12-13 09:00:00") })
        XCTAssertEqual(try b.marquer("avant-maj-2.0.1")?.lastPathComponent, "espace-2026-12-13-090000-avant-maj-2.0.1.json")
        XCTAssertEqual(try b.marquer("../../etc Passwd")?.lastPathComponent, "espace-2026-12-13-090000-etc-passwd.json")
    }

    func test_rotation_keeps_30_and_pinned() throws {
        let p = dossierTemporaire()
        ecrire(espaceValide, p.espace)
        ecrire("ancien", p.sauvegardes.appendingPathComponent("espace-avant-2.0.json"))
        for jour in 1...40 {
            let d = date(String(format: "2026-%02d-%02d 08:00:00", jour <= 28 ? 1 : 2, jour <= 28 ? jour : jour - 28))
            try Backups(paths: p, now: { d }).avantEcriture()
        }
        let noms = Backups(paths: p).liste().map(\.lastPathComponent)
        XCTAssertEqual(noms.filter { $0.hasPrefix("espace-20") }.count, 30)
        XCTAssertTrue(noms.contains("espace-avant-2.0.json"))
        XCTAssertFalse(noms.contains("espace-2026-01-01-080000.json"))
        XCTAssertTrue(noms.contains("espace-2026-02-12-080000.json"))
    }
}
