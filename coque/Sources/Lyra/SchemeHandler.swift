import Foundation
import WebKit

/// Sert l'interface à la fenêtre sous l'adresse privée `lyra://app/…`, depuis le dossier de la version en service.
/// Rien ne passe par le réseau : chaque requête est un fichier lu sur le disque.
final class SchemeHandler: NSObject, WKURLSchemeHandler {
    static let schema = "lyra"
    static let accueil = URL(string: "lyra://app/index.html")!

    private let racine: () -> URL
    private let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
                         "woff2": "font/woff2", "json": "application/json", "txt": "text/plain; charset=utf-8",
                         "png": "image/png", "svg": "image/svg+xml"]

    init(racine: @escaping () -> URL) { self.racine = racine }

    func webView(_ webView: WKWebView, start tache: WKURLSchemeTask) {
        guard let url = tache.request.url, url.host == "app" else { return refuser(tache) }
        let chemin = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
        // Liens symboliques résolus avant le contrôle : rien n'est servi hors du dossier de l'interface.
        let base = racine().resolvingSymlinksInPath()
        let fichier = base.appendingPathComponent(chemin).resolvingSymlinksInPath()
        guard fichier.path.hasPrefix(base.path + "/"), let donnees = try? Data(contentsOf: fichier) else { return refuser(tache) }
        let reponse = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": types[fichier.pathExtension.lowercased()] ?? "application/octet-stream",
            "Content-Length": String(donnees.count),
            "Cache-Control": "no-store",
        ])!
        tache.didReceive(reponse)
        tache.didReceive(donnees)
        tache.didFinish()
    }

    func webView(_ webView: WKWebView, stop tache: WKURLSchemeTask) {}

    private func refuser(_ tache: WKURLSchemeTask) {
        tache.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
    }
}
