// Récupération : ce que Lyra montre quand le fichier des notes est illisible, ou introuvable alors que des
// sauvegardes existent ; et la fenêtre des notes mises de côté par la lecture tolérante (donnees/format.js).
//
// Règle de cet écran : rien n'est écrit tant que l'utilisateur n'a pas choisi, et un fichier abîmé n'est jamais
// remplacé sans qu'une copie en soit gardée dans les sauvegardes.
import {
  echapper,
  icone,
  bouton,
  pluriel,
  zonePrincipale,
  toast,
  afficherErreur,
  aujourdhui,
} from "../outils.js";
import { ICONES } from "../icones.js";
import { etat } from "../etat.js";
import { appeler } from "../pont.js";
import { tr, localeDates } from "../i18n.js";
import { lireEspaceAvecBilan } from "../donnees/format.js";
import { ACTIONS } from "./navigation.js";
import { ouvrirFenetre, fermerFenetre, confirmer } from "./fenetre.js";

// Les deux icônes de l'écran (tracés Lucide) : un fichier abîmé, un fichier introuvable.
Object.assign(ICONES, {
  FileWarning:
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  FileQuestion:
    '<path d="M12 17h.01"/><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M9.1 9a3 3 0 0 1 5.82 1c0 2-3 3-3 3"/>',
});

// L'écran en cours : { raison: 'illisible' | 'absent', detail, copies: [{ nom, date, raison, etat, notes, taille }],
// precedente, suite } ; `suite(texte)` ouvre Lyra sur le texte donné ('' : un espace neuf).
let ecran = null;

const message = (erreur) => String(erreur?.message || erreur || "");

// Les noms des copies de sauvegardes/, ou [] si la coque ne sait pas les lister (ou hors de l'app).
export async function listerSauvegardes() {
  try {
    const noms = JSON.parse(await appeler("sauvegardesLister"));
    return Array.isArray(noms)
      ? noms.filter((nom) => typeof nom == "string")
      : [];
  } catch {
    return [];
  }
}

// « espace-2026-12-12-183000-avant-maj-2.3.1.json » : sa date et sa raison. Une copie au nom libre n'a pas de date.
function decrire(nom) {
  const m =
    /^espace-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(.+))?\.json$/.exec(
      nom,
    );
  return m
    ? {
        nom,
        date: +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]),
        raison: m[7] || "",
      }
    : { nom, date: null, raison: "" };
}

const taille = (caracteres) =>
  caracteres < 1e6
    ? tr("{n} Ko", { n: Math.max(1, Math.round(caracteres / 1e3)) })
    : tr("{n} Mo", {
        n: (caracteres / 1e6).toLocaleString(localeDates(), {
          maximumFractionDigits: 1,
        }),
      });

const quand = (date) =>
  new Date(date).toLocaleString(localeDates(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

// La langue de l'écran : il n'y a pas d'espace ouvert, donc pas de réglage. On la lit dans le fichier abîmé si elle
// s'y trouve encore, sinon dans la sauvegarde lisible la plus récente (un espace sans langue est en français),
// sinon c'est celle du système.
const poserLangue = (lang) =>
  (etat.prefs = { lang: lang === "fr" ? "fr" : "en" });
const langueDuTexte = (texte) =>
  /"lang"\s*:\s*"(fr|en)"/.exec(texte || "")?.[1];

// Affiche l'écran de récupération. `texte` : le fichier abîmé tel que lu (ou '' s'il n'a pas pu l'être).
export async function recuperer({
  raison,
  texte = "",
  detail = "",
  noms,
  suite,
}) {
  brancherActions();
  noms ??= await listerSauvegardes();
  const copies = noms
    .map(decrire)
    .sort(
      (a, b) =>
        (a.date === null) - (b.date === null) ||
        b.date - a.date ||
        a.nom.localeCompare(b.nom),
    );
  for (const copie of copies) copie.etat = "attente";
  ecran = {
    raison,
    detail,
    copies,
    precedente: null,
    suite,
    langueSure: !!langueDuTexte(texte),
  };
  poserLangue(
    langueDuTexte(texte) ||
      (/^fr/i.test(navigator.language || "") ? "fr" : "en"),
  );
  document.body.classList.add("recuperation");
  dessiner();
  // La version précédente de l'interface, s'il y en a une : utile si le souci est apparu avec une mise à jour.
  appeler("info")
    .then(
      (infos) => (
        (ecran.precedente = JSON.parse(infos).precedente || null),
        ecran && dessiner()
      ),
    )
    .catch(() => {});
  // Chaque copie est lue l'une après l'autre, la plus récente d'abord : l'écran se complète au fur et à mesure.
  const celui = ecran;
  for (const copie of copies) {
    if (ecran !== celui) return;
    try {
      const contenu = await appeler("sauvegardeLire", "", copie.nom);
      const lu = lireEspaceAvecBilan(contenu);
      Object.assign(copie, {
        etat: "lisible",
        notes: lu.espace.notes.length,
        taille: contenu.length,
      });
      if (!celui.langueSure)
        ((celui.langueSure = !0), poserLangue(lu.espace.prefs.lang));
    } catch {
      copie.etat = "illisible";
    }
    ecran === celui && dessiner();
  }
}

function dessiner() {
  if (!ecran) return;
  const absent = ecran.raison === "absent";
  const premiere = ecran.copies.findIndex((c) => c.etat !== "illisible");
  zonePrincipale.className = "";
  zonePrincipale.innerHTML =
    '<section class="recup">' +
    icone(absent ? "FileQuestion" : "FileWarning", 34) +
    "<h1>" +
    (absent
      ? tr("Le fichier de tes notes est introuvable")
      : tr("Lyra n’arrive pas à lire tes notes")) +
    "</h1><p>" +
    (absent
      ? tr(
          "Lyra ne trouve plus le fichier de tes notes, mais des sauvegardes sont là. Rien n’a été modifié. Reprends une sauvegarde, ou commence un nouvel espace.",
        )
      : tr(
          "Le fichier de tes notes est abîmé. Rien n’a été modifié. Tu peux reprendre une sauvegarde : le fichier abîmé sera gardé à côté, dans le dossier des sauvegardes.",
        )) +
    "</p><h5>" +
    tr("Sauvegardes") +
    "</h5>" +
    (ecran.copies.length
      ? '<ul class="copies">' +
        ecran.copies
          .map(
            (copie, rang) =>
              "<li><div><b>" +
              echapper(copie.date === null ? copie.nom : quand(copie.date)) +
              "</b><small>" +
              echapper(
                [
                  copie.raison,
                  copie.etat === "lisible"
                    ? pluriel(copie.notes, "note") +
                      " \xB7 " +
                      taille(copie.taille)
                    : copie.etat === "illisible"
                      ? tr("Illisible")
                      : tr("Lecture…"),
                ]
                  .filter(Boolean)
                  .join(" \xB7 "),
              ) +
              "</small></div>" +
              (copie.etat === "lisible"
                ? bouton(
                    "recupRestaurer:" + rang,
                    "",
                    rang === premiere
                      ? tr("Restaurer cette sauvegarde")
                      : tr("Restaurer"),
                    rang === premiere ? "primary" : "soft",
                  )
                : '<button type="button" class="soft" disabled>' +
                  (copie.etat === "illisible"
                    ? tr("Illisible")
                    : tr("Lecture…")) +
                  "</button>") +
              "</li>",
          )
          .join("") +
        "</ul>"
      : '<p class="vide">' + tr("Aucune sauvegarde trouvée.") + "</p>") +
    '<div class="suite">' +
    bouton(
      "recupDossier",
      "Folder",
      tr("Afficher le dossier dans le Finder"),
      "soft",
    ) +
    (absent
      ? bouton("recupNouveau", "Plus", tr("Commencer un nouvel espace"), "soft")
      : "") +
    (ecran.precedente
      ? bouton(
          "recupRevenir",
          "Undo2",
          echapper(
            tr("Revenir à la version précédente de Lyra ({version})", {
              version: ecran.precedente,
            }),
          ),
          "soft",
        )
      : "") +
    "</div>" +
    (ecran.precedente
      ? "<small>" +
        tr(
          "Si le problème est apparu juste après une mise à jour, reviens d’abord à la version précédente.",
        ) +
        "</small>"
      : "") +
    (ecran.detail
      ? '<small class="detail">' + echapper(ecran.detail) + "</small>"
      : "") +
    "</section>";
}

// Referme l'écran et ouvre Lyra sur `texte` ('' : espace neuf).
function poursuivre(texte) {
  const { suite } = ecran;
  ecran = null;
  document.body.classList.remove("recuperation");
  zonePrincipale.innerHTML = "";
  // La langue de l'écran reste posée : un espace neuf la prendra ; un espace restauré apporte la sienne.
  return suite(texte);
}

// Les actions de l'écran et de la fenêtre. Elles sont posées au premier usage, pas au chargement : ce module et
// navigation.js s'importent l'un l'autre.
let branchees = !1;
function brancherActions() {
  if (branchees) return;
  branchees = !0;
  ACTIONS["recupDossier"] = () => appeler("folder").catch(() => {});

  ACTIONS["recupNouveau"] = () => ecran?.raison === "absent" && poursuivre("");

  ACTIONS["recupRevenir"] = async () => {
    try {
      const reponse = await appeler("majRevenir");
      reponse && reponse !== "ok" && afficherErreur(reponse);
    } catch (erreur) {
      afficherErreur(message(erreur));
    }
  };

  ACTIONS["recupRestaurer"] = async (rang) => {
    const copie = ecran?.copies[Number(rang)];
    if (!copie || copie.etat !== "lisible") return;
    let contenu;
    try {
      // La copie est relue et revérifiée au moment de s'en servir.
      contenu = await appeler("sauvegardeLire", "", copie.nom);
      lireEspaceAvecBilan(contenu);
    } catch (erreur) {
      copie.etat = "illisible";
      dessiner();
      return afficherErreur(
        tr("Cette sauvegarde n’a pas pu être lue. {erreur}", {
          erreur: message(erreur),
        }),
      );
    }
    const ecrire = async () => {
      try {
        await appeler("write", contenu);
      } catch (erreur) {
        return afficherErreur(
          tr(
            "La sauvegarde n’a pas pu être restaurée. Rien n’a été modifié. {erreur}",
            { erreur: message(erreur) },
          ),
        );
      }
      afficherErreur("");
      await poursuivre(contenu);
      toast(tr("Sauvegarde restaurée"));
    };
    if (ecran.raison === "absent") return ecrire();
    // Le fichier abîmé est d'abord copié dans sauvegardes/, sous un nom qui le dit. Si la copie échoue, on demande.
    try {
      await appeler("sauvegarder", "", "fichier-abime");
    } catch (erreur) {
      return confirmer(
        tr("Le fichier abîmé n’a pas pu être copié"),
        tr(
          "Si tu continues, il sera remplacé par la sauvegarde et ne pourra peut-être plus être récupéré. {erreur}",
          { erreur: message(erreur) },
        ),
        tr("Restaurer quand même"),
        ecrire,
        !0,
      );
    }
    return ecrire();
  };

  ACTIONS["aRevoir"] = () => fenetreARevoir();

  ACTIONS["aRevoirExporter"] = () =>
    appeler(
      "export",
      JSON.stringify({ aRevoir: misesDeCote() }, null, 2),
      "Lyra-a-revoir-" + aujourdhui() + ".json",
    )
      .then((fait) => fait && (fermerFenetre(), toast(tr("Export créé"))))
      .catch(() => toast(tr("Échec de l’export")));
}

// --- Notes mises de côté par la lecture tolérante ---

const misesDeCote = () =>
  Array.isArray(etat.espace?.aRevoir) ? etat.espace.aRevoir : [];

// La fenêtre qui dit ce qui a été mis de côté, et permet de l'exporter. `copie` : dit si l'original du fichier a
// été copié dans les sauvegardes à cette ouverture (vrai, faux, ou rien si la fenêtre est ouverte plus tard).
export function fenetreARevoir(copie) {
  brancherActions();
  const liste = misesDeCote(),
    ecartees = liste.filter((r) => r?.sorte !== "reparee").length,
    reparees = liste.length - ecartees;
  ouvrirFenetre(
    tr("Notes mises de côté"),
    (ecartees
      ? "<p>" +
        tr(
          "Mis de côté à l’ouverture, car illisibles : {elements}. Rien n’est perdu : ils restent dans le fichier de tes notes, mais Lyra ne peut pas les afficher. Exporte-les pour les garder ou les faire réparer.",
          {
            elements: pluriel(ecartees, "\xE9l\xE9ment"),
          },
        ) +
        "</p>"
      : "") +
      (reparees
        ? "<p>" +
          tr(
            "Réparé à l’ouverture (une date, un titre ou des étiquettes illisibles) : {notes}. La version d’origine est gardée ici aussi.",
            { notes: pluriel(reparees, "note") },
          ) +
          "</p>"
        : "") +
      (copie === !0
        ? "<p>" +
          tr(
            "Le fichier d’origine a été copié dans le dossier des sauvegardes avant toute modification.",
          ) +
          "</p>"
        : "") +
      (copie === !1
        ? "<p>" +
          tr(
            "Le fichier d’origine n’a pas pu être copié dans les sauvegardes : exporte ces éléments maintenant.",
          ) +
          "</p>"
        : "") +
      '<div class="actions">' +
      bouton("close", "", tr("Fermer"), "soft") +
      bouton("aRevoirExporter", "Download", tr("Exporter"), "primary") +
      "</div>",
  );
}

// La ligne de l'onglet « Données » des Réglages, quand quelque chose a été mis de côté.
export const ligneARevoir = () =>
  (brancherActions(), misesDeCote().length)
    ? bouton(
        "aRevoir",
        "FileWarning",
        tr("Notes mises de côté ({n})", { n: misesDeCote().length }),
        "nav",
      )
    : "";
