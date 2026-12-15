import AppKit
import UniformTypeIdentifiers
import LyraCore

/// Actes du pont pour l'import Notion (étape 2) : choisir un dossier d'export ou son archive ZIP,
/// et en rendre le contenu à l'interface. La lecture elle-même est dans `LyraCore.ExportFolder`.
extension AppDelegate {
    private struct ExportLu: Encodable {
        let nom: String
        let fichiers: [ExportFolder.Fichier]
    }

    func installerActesImport() {
        // Ouvre le panneau de choix. Rend `{nom, fichiers}` en JSON, ou "" si rien n'a été choisi.
        actes["importChoisir"] = { [unowned self] _, _ in
            guard let url = choisirExport() else { return "" }
            return try lireExport(url)
        }
        // Une archive déposée dans la fenêtre : l'interface en donne les octets (base64), jamais un chemin du disque.
        actes["importZip"] = { [unowned self] data, name in
            guard let octets = Data(base64Encoded: data), !octets.isEmpty else { throw ExportError.zipRefuse }
            let provisoire = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-import-\(UUID().uuidString).zip")
            try octets.write(to: provisoire)
            defer { try? FileManager.default.removeItem(at: provisoire) }
            let fichiers = try ExportFolder.lireZip(provisoire)
            journal("import-lu \(fichiers.count) fichiers (archive déposée)")
            return Bridge.json(ExportLu(nom: (name as NSString).deletingPathExtension, fichiers: fichiers))
        }
    }

    /// Le dossier ou l'archive choisis par l'utilisateur. En mode d'essai, pas de panneau : le chemin vient de
    /// `LYRA_ESSAI_IMPORT` (voir outils/essai-import.sh).
    private func choisirExport() -> URL? {
        let environnement = ProcessInfo.processInfo.environment
        if environnement["LYRA_ESSAI"] != nil || environnement["LYRA_ESSAI_ACTION"] != nil {
            return environnement["LYRA_ESSAI_IMPORT"].map { URL(fileURLWithPath: $0) }
        }
        let panneau = NSOpenPanel()
        panneau.message = Texte.importMessage.texte()
        panneau.prompt = Texte.boutonChoisir.texte()
        panneau.canChooseDirectories = true
        panneau.canChooseFiles = true
        panneau.allowsMultipleSelection = false
        panneau.allowedContentTypes = [.zip, .folder]
        return panneau.runModal() == .OK ? panneau.url : nil
    }

    private func lireExport(_ url: URL) throws -> String {
        var estDossier: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &estDossier) else { throw ExportError.introuvable }
        let fichiers = estDossier.boolValue ? try ExportFolder.lire(url) : try ExportFolder.lireZip(url)
        // Le journal ne garde qu'un nombre : ni nom de dossier, ni nom de fichier.
        journal("import-lu \(fichiers.count) fichiers")
        let nom = estDossier.boolValue ? url.lastPathComponent : url.deletingPathExtension().lastPathComponent
        return Bridge.json(ExportLu(nom: nom, fichiers: fichiers))
    }

    /// Essai de bout en bout (LYRA_ESSAI_ACTION=importNotion) : l'interface réelle ouvre l'aperçu par le pont,
    /// clique « Importer », et le résultat est noté au journal en nombres.
    func essaiImport() {
        let script = """
            const attendre = async (selecteur) => {
              for (let i = 0; i < 100; i++) {
                const trouve = document.querySelector(selecteur)
                if (trouve) return trouve
                await new Promise((ok) => setTimeout(ok, 100))
              }
              throw new Error('introuvable : ' + selecteur)
            }
            ;(await attendre('[data-a="prefs"]')).click()
            ;(await attendre('[data-a="tab:Données"]')).click()
            ;(await attendre('[data-a="importNotion"]')).click()
            ;(await attendre('[data-a="importNotionValider"]')).click()
            await attendre('#overlay [data-a="notes"]')
            return [...document.querySelectorAll('#overlay .importe > .pref output')].map((o) => o.textContent).join(' ')
            """
        vue.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { [weak self] resultat in
            switch resultat {
            case .success(let nombres): self?.journal("import-essai \(nombres)")
            case .failure(let erreur): self?.journal("erreur import-essai \(erreur.localizedDescription)")
            }
        }
    }
}
