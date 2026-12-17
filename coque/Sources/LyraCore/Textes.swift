import Foundation

/// Tous les textes que la coque affiche ou rend à l'interface, dans les deux langues.
///
/// Pas de fichier `.strings` ni de dossier `.lproj` : la langue est celle de l'espace (`Langue.courante`), pas celle
/// de macOS. Ajouter un texte, c'est ajouter un cas et sa paire ; le compilateur refuse un cas sans paire, et un test
/// vérifie qu'aucune des deux langues n'est vide. Une valeur s'écrit `{nom}` et se donne à `texte(["nom": …])`.
///
/// Ce qui n'est pas ici, parce que ce n'est pas du texte affiché : les lignes du journal (toujours les mêmes mots,
/// pour qu'on puisse les chercher), la réponse « Commande inconnue » du pont (l'interface la reconnaît telle quelle
/// pour savoir qu'une coque ne connaît pas un acte), et les noms propres (« Lyra », « OK »).
public enum Texte: CaseIterable {
    // Barre des menus
    case menuAPropos, menuRechercherMaj, menuRevenir, menuMasquer, menuQuitter
    case menuEdition, menuAnnuler, menuRetablir, menuCouper, menuCopier, menuColler, menuToutSelectionner
    case menuFenetre, menuReduire, menuAgrandir, menuPleinEcran, menuFermer
    case copyright

    // Démarrage
    case dejaOuverteTitre, dejaOuverteDetail, demarrageImpossibleTitre, demarrageImpossibleDetail

    // Mises à jour
    case aJour, majDisponible, majSauvegarde, boutonInstaller, boutonPlusTard, majNonInstallee
    case majPasDemarreTitre, majPasDemarreDetail
    case majAucune, majRefusee, majImpossible, revenirImpossible
    case majEmpreinte, majCheminInterdit, majCoqueTropAncienne, majIncomplet, majManifesteIllisible, majRienAvant, majSignature, majDejaEcartee

    // Recherche d'une mise à jour en ligne (seulement quand on la demande)
    case majEnLigneDetail, boutonChercherEnLigne, majInjoignableTitre, majInjoignableDetail
    case majAppRequiseDetail, boutonOuvrirPage, majAnnonceIllisible

    // Dossier de secours
    case secoursPanneau, secoursIntrouvable, secoursDansLyra, secoursEcriture, secoursRienACopier

    // Panneaux et alertes
    case boutonAnnuler, boutonChoisir, boutonOuvrir, boutonEnregistrer, importMessage

    // L'espace et ses sauvegardes
    case fichierVide, espaceIllisible, ecritureRefusee, sauvegardeInconnue, sauvegardeIllisible

    // Fichiers lus pour l'interface (dépôt, structure d'un projet, import)
    case fichierTropGros, fichierPasTexte
    case depotNomInvalide, depotIntrouvable
    case exportIntrouvable, exportTropVaste, exportZipRefuse
    case projetHorsRacine, projetTypeRefuse, projetLectureSeule, projetIntrouvable, projetNomInvalide, projetExisteDeja
    case racineRelative, racineAbsente, racinePersonnelle, racineTropLarge, racineSysteme, racineApplications, racineLyra
    case lienRefuse

    // Modèles d'un nouveau skill ou d'un nouvel agent
    case modeleSkillDescription, modeleSkillQuand, modeleSkillEtapes, modeleAgentDescription, modeleAgentCorps

    // Clé des notes Hors IA
    case cleRefusee, cleTrousseau, cleInvalide, cleAleatoire, trousseauLibelle

    /// Le texte dans une langue (par défaut la langue courante), ses valeurs posées.
    public func texte(_ valeurs: [String: String] = [:], langue: Langue = .courante) -> String {
        let modele = langue == .fr ? paire.fr : paire.en
        guard !valeurs.isEmpty else { return modele }
        // Un seul passage : une valeur qui contient elle-même des accolades n'est pas relue.
        var resultat = "", reste = Substring(modele)
        while let debut = reste.firstIndex(of: "{"), let fin = reste[debut...].firstIndex(of: "}") {
            let nom = String(reste[reste.index(after: debut)..<fin])
            resultat += reste[..<debut]
            resultat += valeurs[nom] ?? String(reste[debut...fin])
            reste = reste[reste.index(after: fin)...]
        }
        return resultat + reste
    }

    private var paire: (fr: String, en: String) {
        switch self {
        case .menuAPropos: return ("À propos de Lyra", "About Lyra")
        case .menuRechercherMaj: return ("Rechercher une mise à jour…", "Check for Updates…")
        case .menuRevenir: return ("Revenir à la version précédente", "Go Back to the Previous Version")
        case .menuMasquer: return ("Masquer Lyra", "Hide Lyra")
        case .menuQuitter: return ("Quitter Lyra", "Quit Lyra")
        case .menuEdition: return ("Édition", "Edit")
        case .menuAnnuler: return ("Annuler", "Undo")
        case .menuRetablir: return ("Rétablir", "Redo")
        case .menuCouper: return ("Couper", "Cut")
        case .menuCopier: return ("Copier", "Copy")
        case .menuColler: return ("Coller", "Paste")
        case .menuToutSelectionner: return ("Tout sélectionner", "Select All")
        case .menuFenetre: return ("Fenêtre", "Window")
        case .menuReduire: return ("Réduire", "Minimize")
        case .menuAgrandir: return ("Agrandir", "Zoom")
        case .menuPleinEcran: return ("Plein écran", "Enter Full Screen")
        case .menuFermer: return ("Fermer", "Close")
        case .copyright: return ("Lyra • Notes locales", "Lyra • Local notes")

        case .dejaOuverteTitre: return ("Lyra est déjà ouverte.", "Lyra is already open.")
        case .dejaOuverteDetail:
            return ("Un autre exemplaire de Lyra utilise déjà ces notes.", "Another copy of Lyra is already using these notes.")
        case .demarrageImpossibleTitre: return ("Lyra n'arrive pas à démarrer.", "Lyra can't start.")
        case .demarrageImpossibleDetail:
            return ("Tes notes sont intactes dans le dossier de Lyra. Demande une réparation.",
                    "Your notes are intact in Lyra's folder. The app needs to be repaired.")

        case .aJour: return ("Lyra est à jour ({version}).", "Lyra is up to date ({version}).")
        case .majDisponible: return ("Lyra {version} est disponible", "Lyra {version} is available")
        case .majSauvegarde:
            return ("Tes notes sont sauvegardées avant l'installation.", "Your notes are backed up before installing.")
        case .boutonInstaller: return ("Installer", "Install")
        case .boutonPlusTard: return ("Plus tard", "Later")
        case .majNonInstallee: return ("Mise à jour non installée", "Update not installed")
        case .majPasDemarreTitre: return ("La mise à jour {version} n'a pas démarré.", "Update {version} didn't start.")
        case .majPasDemarreDetail:
            return ("Lyra est revenue à la version {version}. Tes notes n'ont pas été touchées.",
                    "Lyra went back to version {version}. Your notes were not touched.")
        case .majAucune: return ("Aucune mise à jour disponible.", "No update available.")
        case .majRefusee: return ("Mise à jour refusée ({raison}).", "Update refused ({raison}).")
        case .majImpossible: return ("Mise à jour impossible : {erreur}", "Update failed: {erreur}")
        case .revenirImpossible: return ("Aucune version précédente à laquelle revenir.", "No previous version to go back to.")
        case .majEmpreinte:
            return ("empreinte : le fichier {fichier} ne correspond pas au manifeste",
                    "checksum: the file {fichier} doesn't match the manifest")
        case .majCheminInterdit: return ("chemin interdit : {fichier}", "forbidden path: {fichier}")
        case .majCoqueTropAncienne:
            return ("cette mise à jour demande une version plus récente de l'application", "this update needs a newer version of the app")
        case .majIncomplet: return ("incomplet : {fichier} manque", "incomplete: {fichier} is missing")
        case .majManifesteIllisible: return ("manifeste illisible", "unreadable manifest")
        case .majRienAvant: return ("aucune version précédente", "no previous version")
        case .majSignature: return ("elle n'est pas signée par Lyra", "it is not signed by Lyra")
        case .majDejaEcartee:
            return ("la version {version} n'a pas démarré sur ce Mac et a été mise de côté",
                    "version {version} did not start on this Mac and was set aside")
        case .majEnLigneDetail:
            return ("Rechercher une version plus récente sur github.com ? Lyra y demande seulement le numéro de la dernière version : rien d'autre n'est envoyé.",
                    "Look for a newer version on github.com? Lyra only asks for the latest version number: nothing else is sent.")
        case .boutonChercherEnLigne: return ("Rechercher en ligne", "Check online")
        case .majInjoignableTitre: return ("GitHub ne répond pas", "GitHub can't be reached")
        case .majInjoignableDetail: return ("Vérifie ta connexion, puis réessaie.", "Check your connection, then try again.")
        case .majAppRequiseDetail:
            return ("Cette version demande de remplacer l'application elle-même. Tes notes ne sont pas touchées.",
                    "This version requires replacing the app itself. Your notes are not touched.")
        case .boutonOuvrirPage: return ("Ouvrir la page de téléchargement", "Open the download page")
        case .majAnnonceIllisible: return ("la réponse de GitHub est illisible", "GitHub's answer can't be read")
        case .secoursPanneau:
            return ("Choisis le dossier où Lyra rangera une copie de tes notes chaque jour.",
                    "Choose the folder where Lyra will keep a daily copy of your notes.")
        case .secoursIntrouvable:
            return ("Le dossier de secours est introuvable. Il a peut-être été déplacé, ou son disque n'est pas branché.",
                    "The backup folder can't be found. It may have been moved, or its disk isn't connected.")
        case .secoursDansLyra: return ("Choisis un dossier en dehors de celui de Lyra.", "Choose a folder outside Lyra's own folder.")
        case .secoursEcriture: return ("Lyra n'a pas pu écrire dans le dossier de secours.", "Lyra couldn't write to the backup folder.")
        case .secoursRienACopier: return ("Il n'y a pas encore de notes à copier.", "There are no notes to copy yet.")

        case .boutonAnnuler: return ("Annuler", "Cancel")
        case .boutonChoisir: return ("Choisir", "Choose")
        case .boutonOuvrir: return ("Ouvrir", "Open")
        case .boutonEnregistrer: return ("Enregistrer", "Save")
        case .importMessage:
            return ("Choisis le dossier de l'export Notion, ou son archive ZIP.", "Choose the Notion export folder, or its ZIP archive.")

        case .fichierVide: return ("Fichier vide. Restaurez une sauvegarde.", "Empty file. Restore a backup.")
        case .espaceIllisible: return ("Le fichier des notes n'est pas du texte UTF-8.", "The notes file is not UTF-8 text.")
        case .ecritureRefusee:
            return ("Écriture refusée : les données ne sont pas un espace Lyra.", "Write refused: the data is not a Lyra space.")
        case .sauvegardeInconnue: return ("Cette sauvegarde n'existe pas.", "This backup doesn't exist.")
        case .sauvegardeIllisible: return ("Cette sauvegarde est illisible.", "This backup can't be read.")

        case .fichierTropGros: return ("Fichier de plus de 1 Mo.", "File larger than 1 MB.")
        case .fichierPasTexte: return ("Le fichier n'est pas du texte UTF-8.", "The file is not UTF-8 text.")
        case .depotNomInvalide: return ("Nom de dépôt invalide.", "Invalid dropped file name.")
        case .depotIntrouvable: return ("Dépôt introuvable.", "Dropped file not found.")
        case .exportIntrouvable: return ("Dossier introuvable.", "Folder not found.")
        case .exportTropVaste:
            return ("Ce dossier contient trop de fichiers pour être un export.", "This folder has too many files to be an export.")
        case .exportZipRefuse: return ("Impossible d'ouvrir cette archive ZIP.", "This ZIP archive can't be opened.")
        case .projetHorsRacine:
            return ("Ce fichier est hors des emplacements déclarés par le projet.", "This file is outside the locations declared by the project.")
        case .projetTypeRefuse:
            return ("Lyra n'ouvre ici que des fichiers Markdown (.md).", "Lyra only opens Markdown (.md) files here.")
        case .projetLectureSeule:
            return ("Ce fichier vient d'un plugin : il est en lecture seule.", "This file comes from a plugin: it is read-only.")
        case .projetIntrouvable: return ("Fichier introuvable.", "File not found.")
        case .projetNomInvalide:
            return ("Nom invalide : minuscules, chiffres et tirets seulement.", "Invalid name: lowercase letters, digits and hyphens only.")
        case .projetExisteDeja: return ("Ce nom est déjà pris.", "This name is already taken.")
        case .racineRelative:
            return ("Le chemin doit être absolu ou commencer par ~/.", "The path must be absolute or start with ~/.")
        case .racineAbsente: return ("Ce dossier n'existe pas.", "This folder doesn't exist.")
        case .racinePersonnelle:
            return ("Trop large : c'est le dossier personnel, ou un dossier qui le contient.",
                    "Too broad: this is the home folder, or a folder that contains it.")
        case .racineTropLarge:
            return ("Trop large pour être l'emplacement d'un projet.", "Too broad to be a project location.")
        case .racineSysteme: return ("C'est un dossier du système.", "This is a system folder.")
        case .racineApplications: return ("C'est un dossier réservé aux applications.", "This folder is reserved for apps.")
        case .racineLyra: return ("C'est le dossier de Lyra.", "This is Lyra's folder.")
        case .lienRefuse: return ("Seules les adresses http et https s'ouvrent.", "Only http and https addresses can be opened.")

        case .modeleSkillDescription:
            return ("Décris ici, en une phrase, quand utiliser ce skill.", "Describe here, in one sentence, when to use this skill.")
        case .modeleSkillQuand: return ("Quand l'utiliser", "When to use it")
        case .modeleSkillEtapes: return ("Étapes", "Steps")
        case .modeleAgentDescription:
            return ("Décris ici, en une phrase, ce que fait cet agent et quand le lancer.",
                    "Describe here, in one sentence, what this agent does and when to launch it.")
        case .modeleAgentCorps:
            return ("Tu es un agent spécialisé. Décris ici son rôle, ce qu'il doit rendre et ce qu'il ne doit pas faire.",
                    "You are a specialized agent. Describe here its role, what it must deliver and what it must not do.")

        case .cleRefusee:
            return ("macOS n’a pas donné la clé des notes Hors IA : l’accès au Trousseau a été refusé.",
                    "macOS didn’t provide the key for Off AI notes: access to the Keychain was denied.")
        case .cleTrousseau:
            return ("Le Trousseau de macOS n’a pas pu donner la clé des notes Hors IA (code {code}).",
                    "The macOS Keychain couldn’t provide the key for Off AI notes (code {code}).")
        case .cleInvalide:
            return ("La clé des notes Hors IA est abîmée. Lyra ne la remplace pas, pour ne pas rendre ces notes illisibles.",
                    "The key for Off AI notes is damaged. Lyra doesn’t replace it, so these notes don’t become unreadable.")
        case .cleAleatoire: return ("Impossible de créer la clé des notes Hors IA.", "Couldn’t create the key for Off AI notes.")
        case .trousseauLibelle:
            return ("Lyra — clé des notes Hors IA (ne pas autoriser un autre programme)",
                    "Lyra — key for Off AI notes (do not allow another program)")
        }
    }
}
