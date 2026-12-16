import { Canal, canalNavigateur, ErreurPegase, Pont } from './pont.js';
import type {
  Acces, AdresseFichier, BarreJoueur, Contexte, DemandeIA, DisponibiliteIA, Document, EtatJoueur, Evenement, Fichier, FicheCatalogue, Integrations, ListesCatalogue, PageDocuments, Profil, Projet, Publication,
  Quota, Resultat, StatistiquesParcours, ValeurParametre,
} from './types.js';

export * from './types.js';
export { ErreurPegase, Pont, canalNavigateur } from './pont.js';
export type { Canal, OptionsRequete } from './pont.js';

/** Collection de documents JSON déclarée dans le manifeste (stockage.collections) */
export class Collection<T = unknown> {
  constructor(private pont: Pont, public readonly nom: string) {}

  lire(cle: string): Promise<Document<T>> {
    return this.pont.appeler('stockage.lire', { collection: this.nom, cle });
  }

  /** Document ou null s'il n'existe pas */
  async lireOuNull(cle: string): Promise<Document<T> | null> {
    try {
      return await this.lire(cle);
    } catch (erreur) {
      if (erreur instanceof ErreurPegase && erreur.code === 'introuvable') {
        return null;
      }
      throw erreur;
    }
  }

  lister(options: { apres?: string; limite?: number } = {}): Promise<PageDocuments<T>> {
    return this.pont.appeler('stockage.lister', { collection: this.nom, ...options });
  }

  /**
   * Écriture ; options.version : 0 pour exiger une création, n pour exiger la version n (sinon erreur « conflit »)
   */
  ecrire(cle: string, valeur: T, options: { version?: number } = {}): Promise<Document<T>> {
    return this.pont.appeler('stockage.ecrire', { collection: this.nom, cle, valeur, version: options.version });
  }

  supprimer(cle: string): Promise<null> {
    return this.pont.appeler('stockage.supprimer', { collection: this.nom, cle });
  }
}

/** Interface de programmation des extensions, au-dessus du pont */
export class Pegase {
  readonly pont: Pont;

  constructor(canal?: Canal) {
    this.pont = new Pont(canal ?? canalNavigateur());
  }

  /** Démarre l'interface : contexte de l'appel (utilisateur, permissions, page) */
  demarrer(): Promise<Contexte> {
    return this.pont.demarrer();
  }

  readonly utilisateur = {
    profil: (): Promise<Profil> => this.pont.appeler('utilisateur.profil'),
  };

  readonly permissions = {
    accordees: async (): Promise<string[]> => (await this.pont.appeler<{ accordees: string[] }>('permissions.verifier')).accordees,
    possede: async (permission: string): Promise<boolean> => {
      const reponse = await this.pont.appeler<{ verification?: Record<string, boolean> }>('permissions.verifier', { permissions: [permission] });
      return reponse.verification?.[permission] === true;
    },
  };

  readonly parametres = {
    lire: <T extends Record<string, ValeurParametre> = Record<string, ValeurParametre>>(): Promise<T> => this.pont.appeler('parametres.lire'),
  };

  readonly stockage = {
    collection: <T = unknown>(nom: string): Collection<T> => new Collection<T>(this.pont, nom),
  };

  readonly fichiers = {
    /**
     * Image (fichiers:deposer) ou son, vidéo ou police (fichiers:medias, 15 Mo au plus ; WAV et polices : Pégase
     * 1.30.0), reconnus d'après leur contenu ; progression : suivi de l'envoi (Pégase 1.9.0 et suivants) ;
     * alleger (Pégase 1.64.0) : un son passe d'abord par la fenêtre de conversion du portail (AAC ou Opus, dans le
     * navigateur), où l'utilisateur choisit le son allégé ou l'original ; abandon : erreur annule_par_utilisateur.
     * Ignoré avant Pégase 1.64.0. Délai porté à 30 minutes, le temps de convertir et d'écouter.
     */
    deposer: (fichier: Blob, options: { progression?: (envoye: number, total: number) => void; alleger?: boolean } = {}): Promise<Fichier> =>
      this.pont.appeler('fichiers.deposer', options.alleger ? { alleger: true } : {}, fichier,
        { delai: options.alleger ? 1_800_000 : 120_000, progression: options.progression }),
    lire: (id: string): Promise<Blob> => this.pont.appeler('fichiers.lire', { id }),
    /**
     * Police déposée (Pégase 1.30.0) déclarée dans la page sous le nom de famille donné, en ligne comme hors ligne :
     * contenu lu par le pont puis donné à l'API FontFace (une police ne se charge jamais par une adresse dans l'iframe
     * d'origine opaque) ; rend la police chargée et ajoutée à document.fonts
     */
    declarerPolice: async (id: string, famille: string, descripteurs: FontFaceDescriptors = {}): Promise<FontFace> => {
      const contenu = await (await this.pont.appeler<Blob>('fichiers.lire', { id })).arrayBuffer();
      // nom tel quel (Chromium garderait des guillemets dans le nom) ; entre guillemets si le navigateur le refuse :
      // WebKit lit le nom comme une liste CSS et refuse « Baloo 2 » sans guillemets (« 2 » n'est pas un identifiant)
      let police: FontFace;
      try {
        police = new FontFace(famille, contenu, descripteurs);
      } catch {
        police = new FontFace(`"${famille.replace(/["\\]/g, '')}"`, contenu, descripteurs);
      }
      await police.load();
      // FontFaceSet.add : absent des types DOM de TypeScript, présent dans tous les navigateurs
      (document.fonts as unknown as Set<FontFace>).add(police);
      return police;
    },
    /**
     * Adresse à charger dans <img>, <audio> ou <video> : adresse signée et temporaire servie par le Core (lecture par
     * plages) ; avec un Core antérieur à 1.9.0, image en adresse data: (une adresse blob: créée dans l'iframe, d'origine
     * opaque, ne se charge pas)
     */
    adresse: async (id: string): Promise<string> => {
      try {
        return (await this.pont.appeler<AdresseFichier>('fichiers.adresse', { id })).adresse;
      } catch (erreur) {
        if (erreur instanceof ErreurPegase && erreur.code === 'invalide') {
          return adresseData(await this.pont.appeler<Blob>('fichiers.lire', { id }));
        }
        throw erreur;
      }
    },
    /** Adresse signée et son échéance (au moins 4 heures) */
    adresseSignee: (id: string): Promise<AdresseFichier> => this.pont.appeler('fichiers.adresse', { id }),
    /** Images, sons et vidéos déposés par le compte connecté, du plus récent au plus ancien */
    lister: async (): Promise<Fichier[]> => (await this.pont.appeler<{ fichiers: Fichier[] }>('fichiers.lister')).fichiers,
    /** Suppression par le compte qui l'a déposé */
    supprimer: (id: string): Promise<null> => this.pont.appeler('fichiers.supprimer', { id }),
  };

  /** Place utilisée et quota du compte connecté (réglé par l'administrateur), et des données partagées */
  quota(): Promise<Quota> {
    return this.pont.appeler('quota.lire');
  }

  readonly projets = {
    lister: async <T = unknown>(): Promise<Projet<T>[]> => (await this.pont.appeler<{ projets: Projet<T>[] }>('projets.lister')).projets,
    lire: <T = unknown>(id: string): Promise<Projet<T>> => this.pont.appeler('projets.lire', { id }),
    creer: <T = unknown>(projet: { titre: string; contenu: T }): Promise<Projet<T>> => this.pont.appeler('projets.creer', projet),
    modifier: <T = unknown>(id: string, projet: { titre: string; contenu: T; version: number }): Promise<Projet<T>> =>
      this.pont.appeler('projets.modifier', { id, ...projet }),
    /** Le Core demande confirmation à l'utilisateur ; refus : erreur « annule_par_utilisateur » */
    supprimer: (id: string): Promise<null> => this.pont.appeler('projets.supprimer', { id }),
    /**
     * Le Core demande confirmation à l'utilisateur, puis affiche le lien vers la page des QR codes du parcours ;
     * acces : points d'entrée (une œuvre…), ouverts par /extensions/joueur/{code}/{parametre}, 300 au plus ;
     * vignette (Pégase 1.33.0) : identifiant d'une image déposée par l'extension (fichiers.deposer), montrée sur la carte
     * du parcours dans PégaseLab et gardée hors ligne avec lui ; null ou absente : vignette par défaut
     */
    publier: (id: string, options: { acces?: Acces[]; vignette?: string | null } = {}): Promise<Publication> =>
      this.pont.appeler('projets.publier', {
        id,
        ...(options.acces === undefined ? {} : { acces: options.acces }),
        ...(options.vignette === undefined ? {} : { vignette: options.vignette }),
      }),
    /**
     * Dépublier (Pégase 1.16.0) : le parcours ne peut plus être téléchargé ni joué en ligne ; les appareils qui l'ont
     * gardé le jouent encore. Le Core demande confirmation ; une nouvelle publication le rétablit, même code
     */
    depublier: (id: string): Promise<Publication> => this.pont.appeler('projets.depublier', { id }),
    /**
     * Désinstaller des appareils (Pégase 1.16.0) : dépublié, et effacé du lecteur web et de PégaseLab qui l'ont gardé, à
     * leur prochaine connexion. Le Core demande confirmation ; une nouvelle publication le rétablit, même code
     */
    desinstaller: (id: string): Promise<Publication> => this.pont.appeler('projets.desinstaller', { id }),
    /**
     * Intégration web (Pégase 1.55.0) : le parcours publié peut être intégré dans d'autres sites (plugins PégaseLab pour
     * SPIP, WordPress et Moodle, iframe, oEmbed), ou ne le peut plus. Le Core demande confirmation ; refusée pour un
     * parcours retiré. La publication rendue porte integration_web et, si elle est choisie, les codes à copier
     */
    integrer: (id: string, web: boolean): Promise<Publication> => this.pont.appeler('projets.integrer', { id, web }),
    /** Parties lancées depuis d'autres sites, et ces sites (Pégase 1.55.0) */
    integrations: (id: string): Promise<Integrations> => this.pont.appeler('projets.integrations', { id }),
    /**
     * Téléchargements, lancements et parties intégrées du parcours publié, au total et par mois (Pégase 1.71.0) ; tout à
     * zéro pour un projet jamais publié. Permission parcours:publier
     */
    statistiques: (id: string): Promise<StatistiquesParcours> => this.pont.appeler('projets.statistiques', { id }),
    /**
     * Catalogue public (Pégase 1.58.0) : le parcours publié est proposé au catalogue du portail et de PégaseLab, avec sa
     * fiche (obligatoire pour l'y mettre, mise à jour s'il y est déjà), ou en est retiré. Le Core demande confirmation ;
     * refusé pour un parcours non publié ou retiré. L'y mettre active l'intégration web, qui ne peut plus être arrêtée
     * tant qu'il y est ; dépublier ou désinstaller le retire du catalogue. La publication rendue porte au_catalogue et
     * fiche_catalogue
     */
    cataloguer: (id: string, catalogue: boolean, fiche?: FicheCatalogue): Promise<Publication> =>
      this.pont.appeler('projets.cataloguer', { id, catalogue, ...(fiche === undefined ? {} : { fiche }) }),
  };

  /** Catalogue public (Pégase 1.58.0) : valeurs permises dans la fiche (catégories, niveaux, classes, licences) */
  readonly catalogue = {
    listes: (): Promise<ListesCatalogue> => this.pont.appeler('catalogue.listes'),
  };

  readonly parcours = {
    lire: <T = unknown>(): Promise<{ code: string; titre: string; version: number; contenu: T; acces?: Acces[] }> => this.pont.appeler('parcours.lire'),
    /**
     * Point d'entrée choisi pendant la partie : QR code d'une œuvre scanné par le lecteur (bouton « Scanner »),
     * paramètre de /extensions/joueur/{code}/{parametre} ; null pour l'accueil du parcours
     */
    surPointDEntree: (rappel: (parametre: string | null) => void): void =>
      this.pont.surNotification('parametre', (donnees) => rappel(typeof donnees.parametre === 'string' && donnees.parametre !== '' ? donnees.parametre : null)),
  };

  readonly resultats = {
    lister: async (projet: string): Promise<Resultat[]> => (await this.pont.appeler<{ resultats: Resultat[] }>('resultats.lister', { projet })).resultats,
    /** Résultat de la session de jeu (mode joueur) : créé puis mis à jour ; pseudo facultatif, 40 caractères */
    enregistrer: (resultat: { score: number; termine?: boolean; pseudo?: string; details?: Record<string, unknown> }): Promise<{ enregistre: boolean }> =>
      this.pont.appeler('resultats.enregistrer', resultat),
  };

  readonly joueur = {
    /**
     * État du joueur gardé sur l'appareil par l'hôte (mode joueur, Pégase 1.60.0) : un document JSON de 64 Kio au plus
     * par parcours et par profil (pseudo, 40 caractères, comparé sans différence de casse ; vide par défaut), en ligne
     * comme hors ligne, jamais envoyé au portail ; 50 profils par parcours sur un appareil. Erreurs :
     * stockage_indisponible (navigateur qui refuse : continuer sans mémoire), trop_volumineux, quota_depasse,
     * permission_refusee (pages des auteurs). Le document peut avoir été écrit par une version précédente du parcours.
     */
    etat: {
      lire: <T = unknown>(profil?: string): Promise<EtatJoueur<T>> =>
        this.pont.appeler('joueur.etat.lire', profil === undefined ? {} : { profil }),
      ecrire: (valeur: unknown, profil?: string): Promise<{ modifie: string }> =>
        this.pont.appeler('joueur.etat.ecrire', profil === undefined ? { valeur } : { valeur, profil }),
      effacer: (profil?: string): Promise<{ efface: boolean }> =>
        this.pont.appeler('joueur.etat.effacer', profil === undefined ? {} : { profil }),
    },
    /**
     * Barre d'actions affichée par l'hôte au-dessus de la barre du titre (mode joueur, Pégase 1.61.0), quand
     * contexte.barre est vrai : Accueil, Étapes, Plan ou actions propres (5 au plus), statut (chronomètre, score).
     * Chaque appel remplace la barre ; une liste vide la retire. L'aide reste dans la page du parcours. Le bouton
     * « Scanner » est ajouté par le lecteur pour un parcours qui a des points d'entrée. Erreurs : invalide,
     * permission_refusee (pages des auteurs, ou hôte antérieur à Pégase 1.61.0 dans le lecteur).
     */
    barre: {
      definir: (barre: BarreJoueur): Promise<{ affichee: boolean }> =>
        this.pont.appeler('joueur.barre.definir', { ...barre }),
      /** action de la barre touchée par le joueur : ouvrir sa fenêtre (accueil, étapes, plan…) */
      surAction: (rappel: (id: string) => void): void =>
        this.pont.surNotification('action', (donnees) => {
          if (typeof donnees.id === 'string') rappel(donnees.id);
        }),
    },
  };

  readonly evenements = {
    lister: async <D = Record<string, unknown>>(limite = 50): Promise<Evenement<D>[]> =>
      (await this.pont.appeler<{ evenements: Evenement<D>[] }>('evenements.lister', { limite })).evenements,
    acquitter: (ids: string[]): Promise<null> => this.pont.appeler('evenements.acquitter', { ids }),
    publier: (type: string, donnees: Record<string, unknown> = {}): Promise<{ id: string }> => this.pont.appeler('evenements.publier', { type, donnees }),
  };

  readonly ressources = {
    /**
     * Ressource HTTPS d'un domaine accordé (ressources:<domaine>), relayée par le Core : image, JSON ou feuille de
     * style ; son (MP3, M4A, WAV) ou police (TTF, OTF, WOFF, WOFF2) reconnus d'après leur contenu. Feuilles de style,
     * sons et polices depuis Pégase 1.30.0 ; 5 Mio pour une image, une feuille de style ou une police, 16 Mio pour un
     * JSON ou un son (contenu décompressé)
     */
    lire: (url: string): Promise<Blob> => this.pont.appeler('ressources.lire', { url }),
  };

  readonly ia = {
    /**
     * IA réglée et activée par la personne connectée dans Mon compte, et libellé de son fournisseur (permission
     * ia:completer, Pégase 1.48.0) : à montrer avec la mention « votre texte est envoyé à … »
     */
    disponible: (): Promise<DisponibiliteIA> => this.pont.appeler('ia.disponible'),
    /**
     * Réponse JSON de l'IA de la personne connectée (permission ia:completer, Pégase 1.48.0). La clé reste sur le
     * serveur ; la consigne est précédée de celle du Core ; 30 demandes par heure et par compte. Erreurs :
     * ia_indisponible (aucune IA réglée), ia_echec (fournisseur, message à montrer), debit_depasse. La réponse peut ne
     * pas suivre le schéma : à vérifier comme une saisie. Délai : 5 minutes.
     */
    completer: async <T = Record<string, unknown>>(demande: DemandeIA): Promise<T> =>
      (
        await this.pont.appeler<{ resultat: T }>(
          'ia.completer',
          { consigne: demande.consigne, texte: demande.texte, schema: demande.schema },
          undefined,
          { delai: 300_000 },
        )
      ).resultat,
  };

  /** Redirige la page vers la connexion de Pégase, puis revient à cette page */
  connexion(): void {
    this.pont.signal('connexion');
  }

  /** Ouvre une autre page de l'extension (avec un paramètre d'adresse éventuel) */
  naviguer(page: string, parametre?: string): void {
    this.pont.signal('naviguer', parametre === undefined ? { page } : { page, parametre });
  }

  /** Message affiché par le Core au-dessus de l'extension (texte seul) */
  message(niveau: 'information' | 'succes' | 'alerte', texte: string): void {
    this.pont.signal('message', { niveau, texte });
  }

  titre(texte: string): void {
    this.pont.signal('titre', { texte });
  }

  /**
   * Lien vers un autre site (Pégase 1.31.0) : l'iframe isolée ne peut rien ouvrir ; le Core montre l'adresse (HTTP(S),
   * sans identifiants) et l'ouvre après confirmation de la personne, dans un nouvel onglet ou, dans PégaseLab, par le
   * navigateur du téléphone. Sans effet avec un Core plus ancien : montrez aussi l'adresse dans la page.
   */
  ouvrirLien(adresse: string): void {
    this.pont.signal('lien', { adresse });
  }

  /** Hauteur de l'iframe ajustée au contenu, puis suivie (ResizeObserver) */
  ajusterHauteur(element: HTMLElement = document.documentElement): void {
    let derniere = 0;
    const envoyer = () => {
      const hauteur = Math.ceil(element.scrollHeight) + 16;
      if (Math.abs(hauteur - derniere) > 4) {
        derniere = hauteur;
        this.pont.signal('hauteur', { hauteur });
      }
    };
    envoyer();
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(envoyer).observe(element);
    }
  }

  surDesactivation(rappel: () => void): void {
    this.pont.surNotification('desactivee', rappel);
  }
}

/** Contenu d'un Blob en adresse data: (FileReader) */
export function adresseData(blob: Blob): Promise<string> {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resoudre(String(lecteur.result));
    lecteur.onerror = () => rejeter(lecteur.error);
    lecteur.readAsDataURL(blob);
  });
}

let instance: Pegase | null = null;

/** Instance partagée de la page (iframe de l'extension) */
export function pegase(): Pegase {
  instance ??= new Pegase();
  return instance;
}
