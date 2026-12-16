# SDK des extensions de Pégase

Bibliothèque TypeScript et outils en ligne de commande pour écrire des extensions de
[Pégase](https://github.com/PoongalOO/pegaselab), sous licence **MIT** : une extension qui l'utilise peut avoir la licence
de son choix.

- **Client du pont `pegase-pont/1`** : l'interface d'une extension tourne dans une iframe isolée (origine opaque, aucun
  accès au réseau) et parle au Core uniquement par messages ; le SDK enveloppe ces messages dans des fonctions typées.
- **Types** de l'API d'extension v1 (contexte, documents, projets, événements, erreurs).
- **`pegase-extension valider`** : contrôle le manifeste `pegase-extension.json` (schéma officiel, dans `schemas/`) et
  les fichiers, comme Pégase avant installation.
- **`pegase-extension construire`** : produit l'archive `.pegext` reproductible (tar ustar trié, dates à zéro, gzip
  sans date) et son empreinte SHA-256, à publier avec la release.

## Installation

Chaque version est publiée comme archive npm attachée à sa release GitHub (empreinte d'intégrité inscrite dans le
`package-lock.json` du projet qui l'installe) :

```sh
npm install --save-dev https://github.com/PoongalOO/pegaselab-extension-sdk/releases/download/v0.10.0/pegase-extension-sdk-0.10.0.tgz
```

L'interface d'une extension doit être livrée en fichiers statiques sans dépendance externe : regroupez votre code et
le SDK avec un outil comme esbuild (l'iframe ne peut charger aucun script d'un autre domaine).

## Utilisation

```ts
import { pegase, ErreurPegase } from '@pegase/extension-sdk';

const p = pegase();
const contexte = await p.demarrer();          // signal « pret », contexte envoyé par le Core

if (!contexte.utilisateur.connecte) {
  bouton.addEventListener('click', () => p.connexion());   // formulaire de connexion de Pégase, puis retour
} else {
  const { salutation } = await p.parametres.lire<{ salutation: string }>();
  const profil = await p.utilisateur.profil();               // permission utilisateur:profil
  titre.textContent = `${salutation} ${profil.prenom} ${profil.nom}`;   // textContent, jamais innerHTML
}

const messages = p.stockage.collection<{ texte: string }>('messages');
const actuel = await messages.lireOuNull('message');
try {
  await messages.ecrire('message', { texte: 'Bonjour' }, { version: actuel?.version ?? 0 });
} catch (erreur) {
  if (erreur instanceof ErreurPegase && erreur.code === 'conflit') { /* modifié ailleurs */ }
}

p.ajusterHauteur();                           // hauteur de l'iframe suivie automatiquement
```

Autres fonctions : `permissions.possede()`, `fichiers.deposer(blob)`, `fichiers.lire(id)` et `fichiers.adresse(id)`
(image prête à afficher), `fichiers.declarerPolice(id, famille)`, `projets.*` (dont `publier`), `parcours.lire()`, `resultats.enregistrer()` et `joueur.etat.*` (joueur),
`evenements.lister()` et `evenements.acquitter()`, `ressources.lire(url)`, `ia.disponible()` et `ia.completer(demande)`
(IA réglée dans Mon compte, permission `ia:completer`), `naviguer(page, parametre)`,
`message(niveau, texte)`, `titre(texte)`, `ouvrirLien(adresse)`, `surDesactivation(rappel)`. Chaque appel est vérifié par le Core : permission
accordée par un administrateur et droits de l'utilisateur.

## Outils

```sh
npx pegase-extension valider .
npx pegase-extension construire . --sortie=dist
```

## Développement

```sh
npm install
npm test        # compilation TypeScript puis tests (node --test)
```

Les schémas de `schemas/` sont des copies de `docs/extensions/schemas/` du dépôt de Pégase.

Publier une version : mettre à jour `version` dans `package.json`, commit, étiquette `vX.Y.Z` poussée ; le workflow
**Publication** teste, construit l'archive npm et crée la release.

## Licence

MIT, voir [LICENSE](LICENSE).

## Proposer une extension

Pour faire installer votre extension sur PégaseLab ou un autre portail Pégase : [CONTRIBUER.md](CONTRIBUER.md)
(liste de vérification, formulaire « Proposer une extension », relecture et mises à jour).

## Versions

- **0.18.0** (Pégase 1.71.0) : `projets.statistiques(id)`, type `StatistiquesParcours` : téléchargements dans PégaseLab,
  lancements et parties lancées depuis d'autres sites du parcours publié, au total et par mois (du premier mois compté au
  mois en cours). Comptés pour tout parcours publié, au catalogue ou non ; permission `parcours:publier`.
- **0.17.0** (Pégase 1.70.0) : `tags_nfc` dans `Publication`, page d'écriture des tags NFC du parcours (adresses de ses
  QR codes à écrire sur des tags NFC ou à copier), à ouvrir par un bouton « Écrire les tags NFC » sous « Imprimer ses QR
  codes ».
- **0.16.0** (Pégase 1.69.0, PégaseLab 2.27.0) : `lectureAutomatique` dans `Contexte`, vrai quand PégaseLab ouvre le
  parcours par une carte NFC : le joueur commence seul et avance sans geste de l'utilisateur.
- **0.15.0** (Pégase 1.65.0) : `qr_telechargement` dans `Publication`, image SVG du QR code « Télécharger dans
  PégaseLab » du parcours publié, à montrer dans la page de publication à côté d'un lien vers `codes_qr`.
- **0.14.0** (Pégase 1.64.0) : sons allégés au dépôt, `fichiers.deposer(fichier, { alleger: true })` : la page hôte
  propose de convertir le son en AAC (.m4a) ou en Opus (.webm) dans le navigateur, avec la fenêtre commune du portail
  (poids estimé, écoute, choix du son allégé ou de l'original) ; abandon : erreur `annule_par_utilisateur`.
- **0.13.0** (Pégase 1.61.0) : barre d'actions du joueur, `joueur.barre.definir({ actions, statut })` (Accueil, Étapes,
  Plan ou actions propres, 5 au plus, avec les icônes du Core ; statut dans la barre du titre) et
  `joueur.barre.surAction(id => …)`, `contexte.barre`, types `BarreJoueur`, `ActionBarre` et `IconeBarre`.
- **0.12.0** (Pégase 1.60.0) : état du joueur gardé sur l'appareil, `joueur.etat.lire(profil?)`,
  `joueur.etat.ecrire(valeur, profil?)` et `joueur.etat.effacer(profil?)` (mode joueur ; un document JSON de 64 Kio par
  parcours et par profil, en ligne comme hors ligne, jamais envoyé au portail), type `EtatJoueur`, erreur
  `stockage_indisponible`.
- **0.11.0** (Pégase 1.58.0) : catalogue public, `projets.cataloguer(id, catalogue, fiche?)` (confirmé par la personne ;
  le parcours publié est proposé au catalogue du portail et de PégaseLab avec sa fiche : description, mots-clés, auteur
  affiché, catégories, niveaux, classes, licence, acceptation des CGU et des droits ; il active l'intégration web ;
  refusé pour un parcours non publié ou retiré ; un retrait du parcours le retire du catalogue),
  `Publication.au_catalogue` et `Publication.fiche_catalogue` ; `catalogue.listes()` : valeurs permises dans la fiche.
- **0.10.0** (Pégase 1.55.0) : intégration web du parcours publié, `projets.integrer(id, web)` (confirmée par la
  personne ; intégrable dans d'autres sites avec les plugins PégaseLab pour SPIP, WordPress et Moodle, une iframe ou
  oEmbed, tant qu'il est publié ; refusée pour un parcours retiré), `Publication.integration_web` et
  `Publication.integration` (codes à copier : `spip`, `wordpress`, `moodle`, `carte`, `iframe`) ;
  `projets.integrations(id)` : parties lancées depuis d'autres sites, et ces sites.
- **0.9.0** (Pégase 1.48.0) : IA de la personne connectée, `ia.disponible()` (réglée dans Mon compte, libellé du
  fournisseur) et `ia.completer({ consigne, texte, schema })` (réponse JSON, clé jamais transmise, 30 demandes par heure
  et par compte, délai de 5 minutes) ; permission `ia:completer` ; erreurs `ia_indisponible` et `ia_echec`.
- **0.8.0** (Pégase 1.33.0) : vignette du parcours publié, `projets.publier(id, { vignette })` (identifiant d'une image
  déposée par l'extension, `null` pour la retirer), montrée sur la carte du parcours dans PégaseLab et gardée hors ligne
  avec lui ; `Publication.vignette`. Avec un Pégase plus ancien, la vignette est ignorée.
- **0.7.0** (Pégase 1.31.0) : `ouvrirLien(adresse)` (signal `lien` : autre site ouvert après confirmation de la
  personne) ; `fichiers.declarerPolice` reprend le nom entre guillemets quand le navigateur le refuse (WebKit refusait « Baloo 2 »).
- **0.6.0** (Pégase 1.30.0) : sons WAV et polices (TTF, OTF, WOFF, WOFF2) déposés avec `fichiers.deposer` (nature
  `police`) ; `fichiers.declarerPolice(id, famille)` déclare une police déposée avec l'API FontFace, en ligne comme hors
  ligne ; `ressources.lire` relaie aussi les feuilles de style, les sons et les polices ; projets de 1 Mio par le pont.
- **0.5.0** (Pégase 1.16.0) : `projets.depublier(id)` (parcours plus téléchargeable ni jouable en ligne) et
  `projets.desinstaller(id)` (en plus effacé des appareils qui l'ont gardé : lecteur web et PégaseLab), confirmés par le
  Core ; `Publication.retrait` et `retire` ; une nouvelle publication rétablit le parcours, même code.
- **0.4.0** (Pégase 1.9.0) : parcours joués hors ligne par le lecteur (`contexte.horsLigne`),
  `parcours.surPointDEntree(rappel)` (QR code d'une œuvre scanné pendant la partie), `parcours.lire()` rend les points
  d'entrée. Joueur hors ligne : un seul module JavaScript (bundle), fichiers cités dans le HTML et le CSS seulement.
- **0.3.0** (Pégase 1.9.0) : sons et vidéos (`fichiers.deposer(fichier, { progression })`, permission
  `fichiers:medias`, 15 Mo au plus), `fichiers.adresse(id)` rend une adresse signée et temporaire servie par le Core
  (lecture par plages, repli en adresse data: avec un Core plus ancien), `fichiers.adresseSignee`, `fichiers.lister`,
  `fichiers.supprimer`, `quota()`, points d'entrée d'un parcours publié (`projets.publier(id, { acces })`, contexte
  `parametre` du joueur), manifeste `stockage.quota_compte_mo`.
- **0.2.0** : `parcours.lire()` rend le titre du parcours, `resultats.enregistrer()` accepte le pseudo du joueur,
  `fichiers.adresse(id)` et `adresseData(blob)` pour afficher une image dans l'iframe.
- **0.1.0** : première version.
