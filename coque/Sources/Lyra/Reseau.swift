import Foundation

/// Le seul code réseau de l'app : aller chercher un fichier public chez GitHub, quand l'utilisateur demande une
/// recherche de mise à jour en ligne. Pas de cookie, pas de cache, pas d'identifiant ; l'en-tête ne dit que « Lyra ».
enum Reseau {
    enum Erreur: Error { case reponse(Int), tropGros, redirection }

    /// Le contenu d'une adresse, d'au plus `max` octets. Bloque le fil qui l'appelle : jamais depuis le fil principal.
    static func telecharger(_ url: URL, max: Int) throws -> Data {
        let garde = Garde(max: max, fichierLocal: url.isFileURL)
        let reglages = URLSessionConfiguration.ephemeral
        reglages.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        reglages.httpCookieStorage = nil
        reglages.httpShouldSetCookies = false
        reglages.urlCredentialStorage = nil
        reglages.timeoutIntervalForRequest = 20
        reglages.timeoutIntervalForResource = 60
        reglages.httpAdditionalHeaders = ["User-Agent": "Lyra"]
        let session = URLSession(configuration: reglages, delegate: garde, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        session.dataTask(with: url).resume()
        garde.fin.wait()
        if let erreur = garde.erreur { throw erreur }
        return garde.donnees
    }

    /// Accumule la réponse, refuse ce qui dépasse la taille permise et toute redirection hors de GitHub.
    private final class Garde: NSObject, URLSessionDataDelegate {
        let max: Int, fichierLocal: Bool
        let fin = DispatchSemaphore(value: 0)
        var donnees = Data()
        var erreur: Error?

        init(max: Int, fichierLocal: Bool) { self.max = max; self.fichierLocal = fichierLocal }

        private static func chezGitHub(_ url: URL?) -> Bool {
            guard let url, url.scheme == "https", let hote = url.host?.lowercased() else { return false }
            return hote == "github.com" || hote.hasSuffix(".github.com") || hote.hasSuffix(".githubusercontent.com")
        }

        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection reponse: HTTPURLResponse,
                        newRequest requete: URLRequest, completionHandler suite: @escaping (URLRequest?) -> Void) {
            if Self.chezGitHub(requete.url) { return suite(requete) }
            erreur = Erreur.redirection
            suite(nil)
        }

        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive reponse: URLResponse,
                        completionHandler suite: @escaping (URLSession.ResponseDisposition) -> Void) {
            if let http = reponse as? HTTPURLResponse, http.statusCode != 200 {
                erreur = Erreur.reponse(http.statusCode)
                return suite(.cancel)
            }
            if reponse.expectedContentLength > Int64(max) { erreur = Erreur.tropGros; return suite(.cancel) }
            suite(.allow)
        }

        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive morceau: Data) {
            donnees.append(morceau)
            if donnees.count > max { erreur = Erreur.tropGros; dataTask.cancel() }
        }

        func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError echec: Error?) {
            if erreur == nil { erreur = echec }
            fin.signal()
        }
    }
}
