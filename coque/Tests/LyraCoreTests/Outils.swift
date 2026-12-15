import Foundation
import XCTest
@testable import LyraCore

/// Un dossier Lyra jetable par test.
func dossierTemporaire() -> Paths {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-test-\(UUID().uuidString)")
    let paths = Paths(home: url)
    try! paths.creerDossiers()
    return paths
}

let espaceValide = #"{"version":2,"folders":[],"notes":[],"prefs":{},"projects":[]}"#

func ecrire(_ texte: String, _ url: URL) { try! texte.data(using: .utf8)!.write(to: url) }
func lire(_ url: URL) -> String { String(data: try! Data(contentsOf: url), encoding: .utf8)! }

func date(_ iso: String) -> Date {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd HH:mm:ss"
    return f.date(from: iso)!
}
