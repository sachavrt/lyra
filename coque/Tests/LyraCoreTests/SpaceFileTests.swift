import XCTest
@testable import LyraCore

final class SpaceFileTests: XCTestCase {
    func test_paths_use_given_home() {
        let p = Paths(home: URL(fileURLWithPath: "/tmp/x"))
        XCTAssertEqual(p.espace.path, "/tmp/x/espace.json")
        XCTAssertEqual(p.verrou.lastPathComponent, "session.lock")
        XCTAssertEqual(p.journal.lastPathComponent, "journal.log")
    }

    func test_read_missing_returns_empty() throws {
        XCTAssertEqual(try SpaceFile(paths: dossierTemporaire()).read(), "")
    }

    func test_read_empty_file_throws_vide() {
        let p = dossierTemporaire()
        ecrire("", p.espace)
        XCTAssertThrowsError(try SpaceFile(paths: p).read()) { XCTAssertEqual($0 as? SpaceError, .vide) }
    }

    func test_read_corrupt_file_is_never_overwritten() throws {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        ecrire(#"{"notes":["#, p.espace)
        XCTAssertEqual(try f.read(), #"{"notes":["#)
        XCTAssertThrowsError(try f.write("")) { XCTAssertEqual($0 as? SpaceError, .chargeInvalide) }
        XCTAssertEqual(lire(p.espace), #"{"notes":["#)
    }

    func test_write_rejects_non_space_payload() {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        ecrire(espaceValide, p.espace)
        for charge in ["", "[]", #"{"version":2}"#, #"{"notes":"x"}"#, "undefined"] {
            XCTAssertThrowsError(try f.write(charge), charge) { XCTAssertEqual($0 as? SpaceError, .chargeInvalide) }
        }
        XCTAssertEqual(lire(p.espace), espaceValide)
    }

    func test_write_is_atomic_and_private() throws {
        let p = dossierTemporaire(), f = SpaceFile(paths: p)
        try f.write(espaceValide)
        XCTAssertEqual(lire(p.espace), espaceValide)
        let droits = try FileManager.default.attributesOfItem(atPath: p.espace.path)[.posixPermissions] as! NSNumber
        XCTAssertEqual(droits.intValue, 0o600)
        let restants = try FileManager.default.contentsOfDirectory(atPath: p.racine.path).filter { $0.contains("tmp") }
        XCTAssertEqual(restants, [])
    }

    func test_second_lock_fails() throws {
        let p = dossierTemporaire()
        let premier = SpaceFile(paths: p), second = SpaceFile(paths: p)
        try premier.lock()
        XCTAssertThrowsError(try second.lock()) { XCTAssertEqual($0 as? SpaceError, .dejaOuverte) }
        premier.unlock()
        XCTAssertNoThrow(try second.lock())
    }
}
