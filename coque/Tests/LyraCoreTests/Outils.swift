import Foundation
import XCTest
import CryptoKit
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

/// La clé qui signe les paquets des tests, et la clé publique que les tests donnent à la coque.
let cleEssai = Curve25519.Signing.PrivateKey()
let clePubliqueEssai = ClePublique(base64: cleEssai.publicKey.rawRepresentation.base64EncodedString())!

/// Signe le manifeste d'un dossier d'interface (`manifeste.sig`). À refaire après toute retouche du manifeste.
func signer(_ dossier: URL, avec cle: Curve25519.Signing.PrivateKey = cleEssai) {
    let manifeste = try! Data(contentsOf: dossier.appendingPathComponent("manifeste.json"))
    ecrire(try! cle.signature(for: manifeste).base64EncodedString(), dossier.appendingPathComponent("manifeste.sig"))
}

extension InterfaceStore {
    /// Le magasin des tests : il reconnaît la clé d'essai.
    convenience init(paths: Paths, usine: URL) { self.init(paths: paths, usine: usine, cle: clePubliqueEssai, coque: Coque.version) }
}

extension Updater {
    init(paths: Paths, store: InterfaceStore, coque: Version) { self.init(paths: paths, store: store, coque: coque, cle: clePubliqueEssai) }
}
