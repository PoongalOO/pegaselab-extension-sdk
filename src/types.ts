/**
 * Types de l'API d'extension v1 de Pégase (docs/extensions/extension-api.md et openapi/extension-api-v1.yaml du dépôt
 * de Pégase).
 */

export const PONT = 'pegase-pont/1';

export type CodeErreur =
  | 'non_connecte' | 'jeton_expire' | 'permission_refusee' | 'droit_utilisateur_refuse' | 'extension_inactive'
  | 'introuvable' | 'conflit' | 'quota_depasse' | 'trop_volumineux' | 'invalide' | 'debit_depasse'
  | 'annule_par_utilisateur' | 'runtime_indisponible' | 'erreur_interne' | 'erreur_reseau'
  | 'ia_indisponible' | 'ia_echec' | 'stockage_indisponible';

export type Niveau = 'connecte' | 'valide' | 'administration';

export interface Contexte {
  pont: typeof PONT;
  extension: { id: string; version: string };
  /** id : identifiant pseudonyme propre à l'extension, jamais l'identifiant du compte */
  utilisateur: { connecte: false } | { connecte: true; id: string; niveau: Niveau | null };
  joueur?: { session: string; pseudo: string | null; parcours: string };
  permissions: string[];
  page: string;
  /** paramètre d'adresse de la page, ou point d'entrée du parcours ouvert par le joueur (/extensions/joueur/{code}/{parametre}) */
  parametre?: string | null;
  langue: 'fr';
  /** joueur ouvert par le lecteur (web ou PégaseLab) à partir du paquet gardé sur l'appareil, avec ou sans réseau */
  horsLigne?: boolean;
  /** l'hôte du joueur affiche la barre d'actions (joueur.barre.definir, Pégase 1.61.0) ; absent sinon */
  barre?: boolean;
  /**
   * lecture automatique demandée par l'hôte : parcours lancé par une carte NFC dans PégaseLab (Pégase 1.69.0, PégaseLab
   * 2.27.0). Le joueur commence seul et avance sans geste de l'utilisateur (Boîte à histoires : pages enchaînées) ;
   * absent sinon
   */
  lectureAutomatique?: boolean;
}

export interface Profil {
  prenom: string;
  nom: string;
  institution?: string | null;
}

export interface Document<T = unknown> {
  cle: string;
  valeur: T;
  version: number;
  modifie: string;
}

export interface PageDocuments<T = unknown> {
  documents: Document<T>[];
  suivant: string | null;
}

/**
 * Image (fichiers:deposer, réencodée en PNG ou JPEG), son, vidéo ou police (fichiers:medias, 15 Mo au plus ; WAV et
 * polices depuis Pégase 1.30.0)
 */
export interface Fichier {
  id: string;
  type:
    | 'image/png' | 'image/jpeg'
    | 'audio/mpeg' | 'audio/mp4' | 'audio/webm' | 'audio/wav'
    | 'video/mp4' | 'video/webm'
    | 'font/ttf' | 'font/otf' | 'font/woff' | 'font/woff2';
  /** depuis Pégase 1.9.0 ; « police » depuis Pégase 1.30.0 */
  nature?: 'image' | 'audio' | 'video' | 'police';
  taille: number;
  /** images seulement */
  largeur?: number;
  hauteur?: number;
  /** sons, vidéos et polices : nom du fichier déposé, nettoyé */
  nom?: string | null;
  /** sons et vidéos : lecture possible avant la fin du téléchargement (MP4 « faststart ») ; false pour une police */
  progressif?: boolean;
  cree?: string;
}

/** Adresse signée et temporaire d'une image, d'un son ou d'une vidéo, pour <img>, <audio> ou <video> */
export interface AdresseFichier {
  adresse: string;
  /** date ISO 8601 ; au moins 4 heures après la demande */
  expire: string;
}

/** Place utilisée et quota, en octets, du compte connecté et des données partagées */
export interface Quota {
  compte: { utilise: number; quota: number } | null;
  partage: { utilise: number; quota: number };
}

/** Point d'entrée d'un parcours publié : ouvert par l'adresse du joueur suivie de son paramètre, imprimé en QR code */
export interface Acces {
  parametre: string;
  libelle: string;
}

export interface Publication {
  code: string;
  version: number;
  publie: string;
  adresse?: string;
  /** page des QR codes du parcours (depuis Pégase 1.9.0) */
  codes_qr?: string;
  /**
   * image SVG publique du QR code « Télécharger dans PégaseLab » (depuis Pégase 1.65.0), à montrer dans la page de
   * publication ; suivie de « ?telecharger=1 », proposée au téléchargement
   */
  qr_telechargement?: string;
  /**
   * page d'écriture des tags NFC du parcours (depuis Pégase 1.70.0), réservée à son auteur : à ouvrir par un bouton
   * « Écrire les tags NFC » sous « Imprimer ses QR codes » (pegase.ouvrirLien, sans confirmation)
   */
  tags_nfc?: string;
  /**
   * Parcours retiré par son auteur jusqu'à sa prochaine publication (depuis Pégase 1.16.0) : « depublie », plus
   * téléchargeable ni jouable en ligne ; « desinstalle », en plus effacé des appareils qui l'ont gardé
   */
  retrait?: Retrait;
  /** date du retrait */
  retire?: string;
  /** vignette du parcours : image déposée par l'extension (Pégase 1.33.0), null si aucune */
  vignette?: string | null;
  /**
   * Intégration web choisie par l'auteur (Pégase 1.55.0, projets.integrer) : le parcours peut être intégré dans
   * d'autres sites tant qu'il est publié ; gardée d'une publication à la suivante
   */
  integration_web?: boolean;
  /** codes à copier pour l'intégrer, présents quand integration_web est vraie (Pégase 1.55.0) */
  integration?: CodesIntegration;
  /** parcours au catalogue public de Pégase (Pégase 1.58.0, projets.cataloguer) ; retiré par un retrait du parcours */
  au_catalogue?: boolean;
  /** fiche du catalogue enregistrée (Pégase 1.58.0), gardée après un retrait du catalogue pour être reprise */
  fiche_catalogue?: FicheCatalogue;
}

/**
 * Fiche d'un parcours au catalogue public (Pégase 1.58.0). Les valeurs des listes et des licences sont celles de
 * catalogue.listes()
 */
export interface FicheCatalogue {
  /** 5000 caractères au plus, obligatoire */
  description: string;
  /** mots-clés, 250 caractères au plus */
  mot_cle: string;
  /** nom de l'auteur affiché sur la fiche, 100 caractères au plus (vide : non affiché) */
  auteur: string;
  /** une catégorie au moins */
  categories: number[];
  /** un niveau au moins */
  niveaux: number[];
  classes: number[];
  /** licence de diffusion, obligatoire */
  licence: number;
  /** texte de la licence personnelle (obligatoire pour la licence « personnelle »), 5000 caractères au plus */
  licence_personnelle: string;
  /** conditions générales d'utilisation acceptées : obligatoire */
  cgu: boolean;
  /** l'auteur détient les droits du contenu et des médias : obligatoire */
  propriete_intellectuelle: boolean;
}

/** Valeurs permises dans la fiche du catalogue (Pégase 1.58.0) */
export interface ListesCatalogue {
  categories: ValeurCatalogue[];
  niveaux: ValeurCatalogue[];
  classes: ValeurCatalogue[];
  licences: ValeurCatalogue[];
}

export interface ValeurCatalogue {
  valeur: number;
  libelle: string;
}

/** Codes à copier pour intégrer un parcours publié dans un autre site (Pégase 1.55.0) */
export interface CodesIntegration {
  /** modèle du plugin PégaseLab pour SPIP : <pegase|code=…> */
  spip: string;
  /** raccourci du plugin PégaseLab pour WordPress : [pegase code="…"] */
  wordpress: string;
  /** raccourci du filtre PégaseLab pour Moodle : [pegase code=…] */
  moodle: string;
  /** adresse de la carte du parcours, à coller dans un outil qui reconnaît les liens enrichis (oEmbed) */
  carte: string;
  /** iframe de la carte, pour tout autre site qui accepte le code HTML */
  iframe: string;
}

/** Parties lancées depuis d'autres sites qui intègrent le parcours publié (Pégase 1.55.0) */
export interface Integrations {
  parties: number;
  /** du plus joué au moins joué ; site null : parties dont le site n'est pas connu */
  sites: { site: string | null; parties: number; dernierePartie: string }[];
}

/**
 * Téléchargements, lancements et parties intégrées du parcours publié (Pégase 1.71.0), au total et par mois.
 * Téléchargement : parcours ajouté dans PégaseLab ; lancement : ouverture dans le lecteur web, PégaseLab ou la page du
 * joueur ; intégration : partie lancée depuis un autre site. Comptés pour tout parcours publié, au catalogue ou non.
 */
export interface StatistiquesParcours {
  telechargements: number;
  lancements: number;
  integrations: number;
  /** du premier mois compté au mois en cours, mois vides compris (mois au format AAAA-MM) ; vide si rien n'est compté */
  mois: { mois: string; telechargements: number; lancements: number; integrations: number }[];
}

export type Retrait = 'depublie' | 'desinstalle';

export interface Projet<T = unknown> {
  id: string;
  titre: string;
  contenu: T;
  version: number;
  cree: string;
  modifie: string;
  publication: Publication | null;
}

export interface Resultat {
  pseudo: string | null;
  score: number;
  termine?: boolean;
  details?: Record<string, unknown>;
  date: string;
}

export interface Evenement<D = Record<string, unknown>> {
  id: string;
  type: string;
  version: number;
  date: string;
  donnees: D;
}

export type ValeurParametre = string | number | boolean | null;

export type Methode =
  | 'contexte.lire' | 'utilisateur.profil' | 'permissions.verifier' | 'parametres.lire'
  | 'stockage.lire' | 'stockage.lister' | 'stockage.ecrire' | 'stockage.supprimer'
  | 'fichiers.deposer' | 'fichiers.lire' | 'fichiers.adresse' | 'fichiers.lister' | 'fichiers.supprimer' | 'quota.lire'
  | 'projets.lister' | 'projets.lire' | 'projets.creer' | 'projets.modifier' | 'projets.supprimer' | 'projets.publier'
  | 'projets.depublier' | 'projets.desinstaller' | 'projets.integrer' | 'projets.integrations' | 'projets.statistiques'
  | 'projets.cataloguer'
  | 'catalogue.listes'
  | 'parcours.lire' | 'resultats.lister' | 'resultats.enregistrer'
  | 'evenements.lister' | 'evenements.acquitter' | 'evenements.publier'
  | 'ressources.lire'
  | 'ia.disponible' | 'ia.completer'
  | 'joueur.etat.lire' | 'joueur.etat.ecrire' | 'joueur.etat.effacer'
  | 'joueur.barre.definir';

export type NomSignal = 'pret' | 'hauteur' | 'naviguer' | 'connexion' | 'message' | 'titre' | 'lien';

export interface MessagePont {
  pont: typeof PONT;
  type: 'requete' | 'reponse' | 'signal' | 'notification';
  [cle: string]: unknown;
}

/** Icônes du Core pour les actions de la barre du joueur (Pégase 1.61.0) */
export type IconeBarre = 'accueil' | 'etapes' | 'plan' | 'sac' | 'son' | 'muet' | 'info' | 'etoile' | 'livre' | 'boites';

/**
 * Action de la barre du joueur (Pégase 1.61.0). Actions standards « accueil », « etapes » et « plan » : libellé et icône
 * fournis et traduits par l'hôte, libelle les remplace. Autres actions : libelle obligatoire (24 caractères), icône
 * « info » par défaut. Identifiant « scanner » réservé à l'hôte.
 */
export interface ActionBarre {
  /** 1 à 32 caractères : a-z, 0-9, - */
  id: 'accueil' | 'etapes' | 'plan' | (string & {});
  libelle?: string;
  icone?: IconeBarre;
  /** 8 caractères, par exemple « 3/6 » */
  badge?: string | null;
  /** action dont la fenêtre est ouverte */
  courante?: boolean;
}

/** Barre d'actions du joueur : 5 actions au plus, statut de 16 caractères dans la barre du titre (chronomètre, score) */
export interface BarreJoueur {
  actions?: ActionBarre[];
  statut?: string | null;
}

/** État du joueur gardé sur l'appareil (Pégase 1.60.0) : valeur null et modifie null s'il n'y a rien */
export interface EtatJoueur<T = unknown> {
  valeur: T | null;
  /** date de la dernière écriture (ISO 8601) */
  modifie: string | null;
}

/** IA réglée par la personne connectée dans Mon compte (Pégase 1.48.0) */
export interface DisponibiliteIA {
  disponible: boolean;
  /** libellé du fournisseur (« Mistral AI »…), pour la mention de confidentialité ; null si aucune IA n'est réglée */
  fournisseur: string | null;
}

/** Demande à l'IA : consigne (20 000 caractères), texte (120 000) et schéma JSON de la réponse (32 Kio, type « object ») */
export interface DemandeIA {
  consigne: string;
  texte: string;
  schema: Record<string, unknown> & { type: 'object' };
}
