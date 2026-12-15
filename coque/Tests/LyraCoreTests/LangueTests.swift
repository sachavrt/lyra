import XCTest
@testable import LyraCore

/// Les valeurs entre accolades d'un texte : « Lyra {version} est disponible » → ["version"].
private func valeurs(_ texte: String) -> Set<String> {
    var trouvees = Set<String>(), reste = Substring(texte)
    while let debut = reste.firstIndex(of: "{"), let fin = reste[debut...].firstIndex(of: "}") {
        trouvees.insert(String(reste[reste.index(after: debut)..<fin]))
        reste = reste[reste.index(after: fin)...]
    }
    return trouvees
}

final class TextesTests: XCTestCase {
    override func tearDown() { Langue.courante = .parDefaut }

    func test_chaque_texte_existe_dans_les_deux_langues() {
        XCTAssertEqual(Langue.allCases, [.en, .fr])
        XCTAssertGreaterThan(Texte.allCases.count, 60, "la table couvre menus, mises à jour, panneaux, alertes et erreurs")
        for texte in Texte.allCases {
            let fr = texte.texte(langue: .fr), en = texte.texte(langue: .en)
            XCTAssertFalse(fr.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, "\(texte) : français vide")
            XCTAssertFalse(en.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, "\(texte) : anglais vide")
            XCTAssertNotEqual(fr, en, "\(texte) : le même texte dans les deux langues")
            XCTAssertEqual(valeurs(fr), valeurs(en), "\(texte) : les valeurs entre accolades diffèrent d'une langue à l'autre")
        }
    }

    func test_un_texte_ne_sert_pas_deux_fois_sous_deux_noms() {
        var vus: [String: Texte] = [:]
        for texte in Texte.allCases {
            let cle = texte.texte(langue: .fr) + "\u{0}" + texte.texte(langue: .en)
            XCTAssertNil(vus[cle], "\(texte) répète \(String(describing: vus[cle]))")
            vus[cle] = texte
        }
    }

    func test_les_valeurs_sont_posees_dans_le_texte() {
        XCTAssertEqual(Texte.majDisponible.texte(["version": "2.3.0"], langue: .fr), "Lyra 2.3.0 est disponible")
        XCTAssertEqual(Texte.majDisponible.texte(["version": "2.3.0"], langue: .en), "Lyra 2.3.0 is available")
        XCTAssertEqual(Texte.majPasDemarreDetail.texte(["version": "2.2.3"], langue: .fr),
                       "Lyra est revenue à la version 2.2.3. Tes notes n'ont pas été touchées.")
        // Une valeur qui contient elle-même des accolades n'est pas relue.
        XCTAssertEqual(Texte.majImpossible.texte(["erreur": "{version}", "version": "x"], langue: .fr), "Mise à jour impossible : {version}")
    }

    func test_sans_langue_donnee_c_est_la_langue_courante_et_l_anglais_par_defaut() {
        XCTAssertEqual(Langue.parDefaut, .en)
        XCTAssertEqual(Langue.courante, .en)
        XCTAssertEqual(Texte.menuEdition.texte(), "Edit")
        Langue.courante = .fr
        XCTAssertEqual(Texte.menuEdition.texte(), "Édition")
    }

    /// Le français d'avant la traduction ne bouge pas : ce sont les textes de la coque 2.1.0, mot pour mot.
    func test_le_francais_n_a_pas_change() {
        let attendus: [(Texte, String)] = [
            (.menuAPropos, "À propos de Lyra"), (.menuRechercherMaj, "Rechercher une mise à jour…"),
            (.menuRevenir, "Revenir à la version précédente"), (.menuMasquer, "Masquer Lyra"), (.menuQuitter, "Quitter Lyra"),
            (.menuEdition, "Édition"), (.menuAnnuler, "Annuler"), (.menuRetablir, "Rétablir"), (.menuCouper, "Couper"),
            (.menuCopier, "Copier"), (.menuColler, "Coller"), (.menuToutSelectionner, "Tout sélectionner"),
            (.menuFenetre, "Fenêtre"), (.menuReduire, "Réduire"), (.menuAgrandir, "Agrandir"), (.menuPleinEcran, "Plein écran"),
            (.menuFermer, "Fermer"),
            (.dejaOuverteTitre, "Lyra est déjà ouverte."), (.dejaOuverteDetail, "Un autre exemplaire de Lyra utilise déjà ces notes."),
            (.majPasDemarreTitre, "La mise à jour {version} n'a pas démarré."),
            (.demarrageImpossibleTitre, "Lyra n'arrive pas à démarrer."),
            (.demarrageImpossibleDetail, "Tes notes sont intactes dans le dossier de Lyra. Demande une réparation."),
            (.majAucune, "Aucune mise à jour disponible."), (.majRefusee, "Mise à jour refusée ({raison})."),
            (.revenirImpossible, "Aucune version précédente à laquelle revenir."), (.aJour, "Lyra est à jour ({version})."),
            (.majSauvegarde, "Tes notes sont sauvegardées avant l'installation."), (.boutonInstaller, "Installer"),
            (.boutonPlusTard, "Plus tard"), (.majNonInstallee, "Mise à jour non installée"), (.boutonAnnuler, "Annuler"),
            (.fichierVide, "Fichier vide. Restaurez une sauvegarde."),
            (.ecritureRefusee, "Écriture refusée : les données ne sont pas un espace Lyra."),
            (.importMessage, "Choisis le dossier de l'export Notion, ou son archive ZIP."), (.boutonChoisir, "Choisir"),
            (.lienRefuse, "Seules les adresses http et https s'ouvrent."),
            (.trousseauLibelle, "Lyra — clé des notes Hors IA (ne pas autoriser un autre programme)"),
        ]
        for (texte, francais) in attendus { XCTAssertEqual(texte.texte(langue: .fr), francais) }
    }

    func test_les_menus_anglais_suivent_les_usages_de_macos() {
        let attendus: [(Texte, String)] = [
            (.menuAPropos, "About Lyra"), (.menuRechercherMaj, "Check for Updates…"), (.menuMasquer, "Hide Lyra"), (.menuQuitter, "Quit Lyra"),
            (.menuEdition, "Edit"), (.menuAnnuler, "Undo"), (.menuRetablir, "Redo"), (.menuCouper, "Cut"), (.menuCopier, "Copy"),
            (.menuColler, "Paste"), (.menuToutSelectionner, "Select All"), (.menuFenetre, "Window"), (.menuReduire, "Minimize"),
            (.menuAgrandir, "Zoom"), (.menuFermer, "Close"), (.boutonAnnuler, "Cancel"), (.boutonInstaller, "Install"),
        ]
        for (texte, anglais) in attendus { XCTAssertEqual(texte.texte(langue: .en), anglais) }
    }

    // MARK: Ce que la coque rend à l'interface

    func test_les_erreurs_rendues_a_l_interface_suivent_la_langue() {
        XCTAssertEqual(DepotError.tropGros.localizedDescription, "File larger than 1 MB.")
        XCTAssertEqual(ProjectFilesError.typeRefuse.localizedDescription, "Lyra only opens Markdown (.md) files here.")
        XCTAssertEqual(ExportError.zipRefuse.localizedDescription, "This ZIP archive can't be opened.")
        XCTAssertEqual(BackupEditError.contenuInvalide.localizedDescription, Texte.ecritureRefusee.texte(langue: .en))
        XCTAssertEqual(SpaceError.vide.localizedDescription, "Empty file. Restore a backup.")
        Langue.courante = .fr
        XCTAssertEqual(DepotError.tropGros.localizedDescription, "Fichier de plus de 1 Mo.")
        XCTAssertEqual(ProjectFilesError.typeRefuse.localizedDescription, "Lyra n'ouvre ici que des fichiers Markdown (.md).")
        XCTAssertEqual(ExportError.zipRefuse.localizedDescription, "Impossible d'ouvrir cette archive ZIP.")
        XCTAssertEqual(BackupEditError.inconnue.localizedDescription, "Cette sauvegarde n'existe pas.")
        XCTAssertEqual(SpaceError.vide.localizedDescription, "Fichier vide. Restaurez une sauvegarde.")
        XCTAssertEqual(SpaceError.chargeInvalide.localizedDescription, "Écriture refusée : les données ne sont pas un espace Lyra.")
        XCTAssertEqual(KeyStoreError.trousseau(-50).localizedDescription, "Le Trousseau de macOS n’a pas pu donner la clé des notes Hors IA (code -50).")
    }

    /// Aucune erreur de la coque ne montre son nom de code à l'utilisateur, dans aucune des deux langues.
    func test_chaque_erreur_a_un_message_lisible_dans_les_deux_langues() {
        let erreurs: [Error] = [
            DepotError.nomInvalide, DepotError.introuvable, DepotError.tropGros, DepotError.illisible,
            ExportError.introuvable, ExportError.tropVaste, ExportError.zipRefuse,
            BackupEditError.inconnue, BackupEditError.illisible, BackupEditError.contenuInvalide,
            KeyStoreError.refuse(-128), KeyStoreError.trousseau(-50), KeyStoreError.cleInvalide, KeyStoreError.aleatoire,
            ProjectFilesError.horsRacine, ProjectFilesError.typeRefuse, ProjectFilesError.tropGros, ProjectFilesError.illisible,
            ProjectFilesError.lectureSeule, ProjectFilesError.introuvable, ProjectFilesError.nomInvalide, ProjectFilesError.existeDeja,
            SpaceError.vide, SpaceError.illisible, SpaceError.chargeInvalide, SpaceError.dejaOuverte,
        ]
        var messages: [Langue: [String]] = [:]
        for langue in Langue.allCases {
            Langue.courante = langue
            messages[langue] = erreurs.map(\.localizedDescription)
            for message in messages[langue]! {
                XCTAssertFalse(message.contains("Error"), message)
                XCTAssertFalse(message.contains("LyraCore"), message)
                XCTAssertFalse(message.contains("{"), message)
            }
        }
        for (fr, en) in zip(messages[.fr]!, messages[.en]!) { XCTAssertNotEqual(fr, en) }
    }

    func test_la_raison_d_un_refus_de_mise_a_jour_dans_les_deux_langues() {
        XCTAssertEqual(UpdateError.empreinte("app.js").raison(.fr), "empreinte : le fichier app.js ne correspond pas au manifeste")
        XCTAssertEqual(UpdateError.cheminInterdit("../x").raison(.fr), "chemin interdit : ../x")
        XCTAssertEqual(UpdateError.coqueTropAncienne.raison(.fr), "cette mise à jour demande une version plus récente de l'application")
        XCTAssertEqual(UpdateError.incomplet("index.html").raison(.fr), "incomplet : index.html manque")
        XCTAssertEqual(UpdateError.manifesteIllisible.raison(.fr), "manifeste illisible")
        XCTAssertEqual(UpdateError.rienAvant.raison(.fr), "aucune version précédente")
        XCTAssertEqual(UpdateError.empreinte("app.js").raison(.en), "checksum: the file app.js doesn't match the manifest")
        XCTAssertEqual(UpdateError.incomplet("index.html").raison(.en), "incomplete: index.html is missing")
        XCTAssertEqual(UpdateError.coqueTropAncienne.raison(.en), "this update needs a newer version of the app")
    }

    func test_le_refus_d_un_emplacement_de_projet_suit_la_langue() {
        let fichiers = ProjectFiles(paths: dossierTemporaire())
        guard case .failure(let anglais) = fichiers.examiner("relatif/sans/racine") else { return XCTFail("un chemin relatif doit être refusé") }
        XCTAssertEqual(anglais.raison, "The path must be absolute or start with ~/.")
        guard case .failure(let systeme) = fichiers.examiner("/usr") else { return XCTFail("/usr doit être refusé") }
        XCTAssertEqual(systeme.raison, "This is a system folder.")
        Langue.courante = .fr
        guard case .failure(let francais) = fichiers.examiner("relatif/sans/racine") else { return XCTFail("un chemin relatif doit être refusé") }
        XCTAssertEqual(francais.raison, "Le chemin doit être absolu ou commencer par ~/.")
        guard case .failure(let absent) = fichiers.examiner("/dossier-qui-n-existe-pas-\(UUID().uuidString)") else { return XCTFail("un dossier absent doit être refusé") }
        XCTAssertEqual(absent.raison, "Ce dossier n'existe pas.")
    }

    func test_le_modele_d_un_skill_ou_d_un_agent_suit_la_langue() {
        XCTAssertEqual(ProjectFiles.modele(.skills, nom: "carte", langue: .fr),
                       "---\nname: carte\ndescription: Décris ici, en une phrase, quand utiliser ce skill.\n---\n\n# carte\n\n## Quand l'utiliser\n\n\n## Étapes\n\n1. \n")
        XCTAssertEqual(ProjectFiles.modele(.agents, nom: "guide", langue: .fr),
                       "---\nname: guide\ndescription: Décris ici, en une phrase, ce que fait cet agent et quand le lancer.\n---\n\nTu es un agent spécialisé. Décris ici son rôle, ce qu'il doit rendre et ce qu'il ne doit pas faire.\n")
        let skill = ProjectFiles.modele(.skills, nom: "carte", langue: .en)
        XCTAssertTrue(skill.hasPrefix("---\nname: carte\ndescription: Describe here, in one sentence, when to use this skill.\n---\n\n# carte\n\n## When to use it\n"), skill)
        XCTAssertTrue(skill.hasSuffix("## Steps\n\n1. \n"), skill)
        XCTAssertTrue(ProjectFiles.modele(.agents, nom: "guide", langue: .en).hasPrefix("---\nname: guide\ndescription: Describe here, in one sentence, what this agent does"))
        XCTAssertEqual(ProjectFiles.modele(.skills, nom: "carte"), skill, "sans langue donnée : la langue courante, l'anglais par défaut")
    }
}

final class LangueRetenueTests: XCTestCase {
    private var domaine = ""
    private var preferences: UserDefaults!

    override func setUp() {
        // Un domaine de préférences jetable : jamais celui de l'app.
        domaine = "lyra-test-\(UUID().uuidString)"
        preferences = UserDefaults(suiteName: domaine)
    }

    override func tearDown() {
        preferences.removePersistentDomain(forName: domaine)
        Langue.courante = .parDefaut
    }

    // Une coque neuve posée sur un espace qui existait déjà (interface d'avant la 2.3, qui n'envoie jamais `lang`) :
    // la langue vient de l'espace, comme dans l'interface. Sans `lang`, un espace était en français.
    private func dossierAvecEspace(_ contenu: String?) throws -> Paths {
        let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-langue-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: dossier) }
        let paths = Paths(home: dossier)
        if let contenu { try Data(contenu.utf8).write(to: paths.espace) }
        return paths
    }

    func test_au_lancement_sans_rien_de_retenu_un_espace_existant_sans_langue_est_en_francais() throws {
        let paths = try dossierAvecEspace(#"{"version":2,"notes":[],"folders":[],"prefs":{"theme":"Nuit"}}"#)
        XCTAssertEqual(LangueRetenue(paths: paths).auLancement(espace: paths.espace), .fr)
    }

    func test_au_lancement_sans_rien_de_retenu_la_langue_de_l_espace_est_suivie() throws {
        let anglais = try dossierAvecEspace(#"{"version":2,"notes":[],"folders":[],"prefs":{"lang":"en"}}"#)
        XCTAssertEqual(LangueRetenue(paths: anglais).auLancement(espace: anglais.espace), .en)
        let francais = try dossierAvecEspace(#"{"version":2,"notes":[],"folders":[],"prefs":{"lang":"fr"}}"#)
        XCTAssertEqual(LangueRetenue(paths: francais).auLancement(espace: francais.espace), .fr)
    }

    func test_au_lancement_sans_espace_ou_avec_un_espace_illisible_c_est_l_anglais() throws {
        let vide = try dossierAvecEspace(nil)
        XCTAssertEqual(LangueRetenue(paths: vide).auLancement(espace: vide.espace), .en)
        let abime = try dossierAvecEspace("pas du JSON")
        XCTAssertEqual(LangueRetenue(paths: abime).auLancement(espace: abime.espace), .en)
    }

    func test_au_lancement_ce_qui_est_retenu_passe_avant_l_espace() throws {
        let paths = try dossierAvecEspace(#"{"version":2,"notes":[],"folders":[],"prefs":{"theme":"Nuit"}}"#)
        let retenue = LangueRetenue(paths: paths)
        retenue.retenir("en")
        XCTAssertEqual(retenue.auLancement(espace: paths.espace), .en)
    }

    func test_rien_de_retenu_c_est_l_anglais() {
        let p = dossierTemporaire()
        XCTAssertEqual(LangueRetenue(paths: p, preferences: preferences).lire(), .en)
        XCTAssertEqual(LangueRetenue(rangement: .preferences(preferences)).lire(), .en)
    }

    func test_dans_un_dossier_d_essai_la_langue_va_dans_ce_dossier_et_pas_dans_les_preferences() {
        let p = dossierTemporaire()
        let retenue = LangueRetenue(paths: p, preferences: preferences)
        XCTAssertEqual(retenue.retenir("fr"), .fr)
        XCTAssertEqual(lire(p.racine.appendingPathComponent("langue.txt")), "fr")
        XCTAssertNil(preferences.object(forKey: LangueRetenue.cle), "un essai n'écrit rien dans les préférences")
        XCTAssertEqual(LangueRetenue(paths: p, preferences: preferences).lire(), .fr, "retenue d'un lancement à l'autre")
        XCTAssertEqual(retenue.retenir("en"), .en)
        XCTAssertEqual(LangueRetenue(paths: p, preferences: preferences).lire(), .en)
    }

    func test_dans_un_dossier_d_essai_les_preferences_ne_sont_meme_pas_lues() {
        let p = dossierTemporaire()
        preferences.set("fr", forKey: LangueRetenue.cle)
        XCTAssertEqual(LangueRetenue(paths: p, preferences: preferences).lire(), .en)
    }

    func test_hors_essai_la_langue_va_dans_les_preferences() {
        let retenue = LangueRetenue(rangement: .preferences(preferences))
        XCTAssertEqual(retenue.retenir("fr"), .fr)
        XCTAssertEqual(preferences.string(forKey: "langue"), "fr")
        XCTAssertEqual(LangueRetenue(rangement: .preferences(preferences)).lire(), .fr)
    }

    func test_une_valeur_inconnue_est_ignoree() {
        let p = dossierTemporaire()
        let retenue = LangueRetenue(paths: p, preferences: preferences)
        retenue.retenir("fr")
        for inconnue in ["", "de", "FR", "fr-FR", " fr", "français", "{\"lang\":\"en\"}"] {
            XCTAssertNil(retenue.retenir(inconnue), inconnue)
            XCTAssertEqual(retenue.lire(), .fr, inconnue)
        }
        let dansPreferences = LangueRetenue(rangement: .preferences(preferences))
        dansPreferences.retenir("fr")
        XCTAssertNil(dansPreferences.retenir("es"))
        XCTAssertEqual(dansPreferences.lire(), .fr)
    }

    func test_ce_qui_est_retenu_mais_illisible_vaut_l_anglais() {
        let p = dossierTemporaire()
        ecrire("klingon\n", p.racine.appendingPathComponent("langue.txt"))
        XCTAssertEqual(LangueRetenue(paths: p, preferences: preferences).lire(), .en)
        preferences.set(42, forKey: LangueRetenue.cle)
        XCTAssertEqual(LangueRetenue(rangement: .preferences(preferences)).lire(), .en)
        // Un fichier écrit à la main, avec un retour à la ligne : accepté.
        ecrire("fr\n", p.racine.appendingPathComponent("langue.txt"))
        XCTAssertEqual(LangueRetenue(paths: p, preferences: preferences).lire(), .fr)
    }

    func test_le_dossier_reel_est_le_seul_qui_range_dans_les_preferences() {
        XCTAssertFalse(Paths(home: FileManager.default.temporaryDirectory).reel)
        let avant = ProcessInfo.processInfo.environment["LYRA_HOME"]
        defer { if let avant { setenv("LYRA_HOME", avant, 1) } else { unsetenv("LYRA_HOME") } }
        setenv("LYRA_HOME", FileManager.default.temporaryDirectory.appendingPathComponent("lyra-test-essai").path, 1)
        XCTAssertFalse(Paths().reel, "LYRA_HOME : un dossier d'essai")
        unsetenv("LYRA_HOME")
        // On ne fait que calculer le chemin : rien n'est lu ni créé dans le vrai dossier.
        let reel = Paths()
        XCTAssertTrue(reel.reel)
        XCTAssertTrue(reel.racine.path.hasSuffix("/Library/Application Support/Lyra"))
    }
}
