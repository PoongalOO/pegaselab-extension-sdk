import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pegase, Pont, ErreurPegase, PONT } from '../dist/index.js';

/** Canal simulé : messages envoyés par l'extension, et livraison de messages « du Core » */
function canal() {
  const envoyes = [];
  let recevoir = () => {};
  return {
    envoyes,
    livrer: (message) => recevoir(message),
    envoyer: (message) => envoyes.push(message),
    ecouter: (rappel) => { recevoir = rappel; },
  };
}

const contexte = { pont: PONT, extension: { id: 'essai/hello', version: '1.0.0' }, utilisateur: { connecte: false }, permissions: [], page: 'accueil', langue: 'fr' };

test('le contexte démarre l\'interface une seule fois', async () => {
  const c = canal();
  const pont = new Pont(c);
  const promesse = pont.demarrer();
  assert.deepEqual(c.envoyes[0], { pont: PONT, type: 'signal', signal: 'pret' });
  c.livrer({ pont: PONT, type: 'notification', nom: 'contexte', donnees: contexte });
  c.livrer({ pont: PONT, type: 'notification', nom: 'contexte', donnees: { ...contexte, page: 'autre' } });
  assert.equal((await promesse).page, 'accueil');
  assert.equal((await pont.demarrer()).page, 'accueil');
});

test('requête : réponse, erreur typée, messages étrangers ignorés', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const lecture = pegase.stockage.collection('messages').lire('m');
  const requete = c.envoyes.at(-1);
  assert.deepEqual([requete.type, requete.methode, requete.parametres], ['requete', 'stockage.lire', { collection: 'messages', cle: 'm' }]);
  c.livrer({ pont: 'autre', type: 'reponse', id: requete.id, ok: true, resultat: 'piège' });
  c.livrer({ pont: PONT, type: 'reponse', id: requete.id, ok: true, resultat: { cle: 'm', valeur: 1, version: 1, modifie: '' } });
  assert.equal((await lecture).valeur, 1);

  const absent = pegase.stockage.collection('messages').lireOuNull('x');
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: false, erreur: { code: 'introuvable', message: 'Document introuvable.' } });
  assert.equal(await absent, null);

  const refus = pegase.utilisateur.profil();
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: false, erreur: { code: 'permission_refusee', message: 'Permission non accordée' } });
  await assert.rejects(refus, (e) => e instanceof ErreurPegase && e.code === 'permission_refusee');
});

test('sans réponse du Core : erreur après le délai', async () => {
  const delai = Pont.DELAI;
  Pont.DELAI = 20;
  try {
    await assert.rejects(new Pegase(canal()).parametres.lire(), (e) => e instanceof ErreurPegase && e.code === 'erreur_interne');
  } finally {
    Pont.DELAI = delai;
  }
});

test('fichier transmis avec la requête, signaux', () => {
  const c = canal();
  const pegase = new Pegase(c);
  const image = new Blob(['x'], { type: 'image/png' });
  pegase.fichiers.deposer(image).catch(() => {});
  assert.equal(c.envoyes.at(-1).fichier, image);
  pegase.naviguer('edition', '01ABC');
  assert.deepEqual(c.envoyes.at(-1), { pont: PONT, type: 'signal', signal: 'naviguer', page: 'edition', parametre: '01ABC' });
  pegase.message('succes', 'Enregistré');
  assert.deepEqual(c.envoyes.at(-1), { pont: PONT, type: 'signal', signal: 'message', niveau: 'succes', texte: 'Enregistré' });
});

test('notification de désactivation', () => {
  const c = canal();
  const pegase = new Pegase(c);
  let desactivee = false;
  pegase.surDesactivation(() => { desactivee = true; });
  c.livrer({ pont: PONT, type: 'notification', nom: 'desactivee', donnees: {} });
  assert.equal(desactivee, true);
});

test('0.2.0 : pseudo du joueur transmis, titre du parcours', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  pegase.resultats.enregistrer({ score: 2, termine: true, pseudo: 'Léa' }).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { score: 2, termine: true, pseudo: 'Léa' });
  const lecture = pegase.parcours.lire();
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { code: 'ext-a2b3c4d5', titre: 'Les volcans', version: 1, contenu: {} } });
  assert.equal((await lecture).titre, 'Les volcans');
});

test('0.3.0 : progression de l\'envoi, adresse signée et repli data:, liste, quota, points d\'entrée', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const progressions = [];
  const depot = pegase.fichiers.deposer(new Blob(['x'], { type: 'video/mp4' }), { progression: (envoye, total) => progressions.push([envoye, total]) });
  const requete = c.envoyes.at(-1);
  c.livrer({ pont: PONT, type: 'notification', nom: 'progression', donnees: { requete: requete.id, envoye: 5, total: 10 } });
  c.livrer({ pont: PONT, type: 'notification', nom: 'progression', donnees: { requete: 'autre', envoye: 1, total: 2 } });
  c.livrer({ pont: PONT, type: 'reponse', id: requete.id, ok: true, resultat: { id: 'V', type: 'video/mp4', nature: 'video', taille: 10 } });
  assert.equal((await depot).nature, 'video');
  assert.deepEqual(progressions, [[5, 10]]);

  const adresse = pegase.fichiers.adresse('V');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['fichiers.adresse', { id: 'V' }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { adresse: '/extensions/medias/V/1/s', expire: '' } });
  assert.equal(await adresse, '/extensions/medias/V/1/s');

  // Core antérieur à 1.9.0 : méthode inconnue, image relue en adresse data: (FileReader simulé sous Node)
  globalThis.FileReader ??= class {
    readAsDataURL(blob) {
      blob.arrayBuffer().then((octets) => { this.result = `data:${blob.type};base64,` + Buffer.from(octets).toString('base64'); this.onload(); });
    }
  };
  const ancienne = pegase.fichiers.adresse('I');
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: false, erreur: { code: 'invalide', message: 'Méthode inconnue.' } });
  await new Promise((fin) => setTimeout(fin, 0));
  assert.equal(c.envoyes.at(-1).methode, 'fichiers.lire');
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: new Blob(['x'], { type: 'image/png' }) });
  assert.match(await ancienne, /^data:image\/png;base64,/);

  const liste = pegase.fichiers.lister();
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { fichiers: [{ id: 'V' }] } });
  assert.deepEqual(await liste, [{ id: 'V' }]);
  const quota = pegase.quota();
  assert.equal(c.envoyes.at(-1).methode, 'quota.lire');
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { compte: { utilise: 1, quota: 2 }, partage: { utilise: 0, quota: 1 } } });
  assert.equal((await quota).compte.quota, 2);

  pegase.projets.publier('P', { acces: [{ parametre: '1', libelle: 'Œuvre 1' }] }).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { id: 'P', acces: [{ parametre: '1', libelle: 'Œuvre 1' }] });
  pegase.projets.publier('P').catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { id: 'P' });
  // 0.8.0 : vignette du parcours (image déposée), ou null pour la retirer
  pegase.projets.publier('P', { vignette: '01JD0000000000000000000001' }).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { id: 'P', vignette: '01JD0000000000000000000001' });
  pegase.projets.publier('P', { acces: [], vignette: null }).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { id: 'P', acces: [], vignette: null });
});

test('0.5.0 : dépublier, désinstaller des appareils', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const depublie = pegase.projets.depublier('P');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['projets.depublier', { id: 'P' }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { code: 'ext-a2b3c4d5', version: 2, publie: '', retrait: 'depublie' } });
  assert.equal((await depublie).retrait, 'depublie');
  const desinstalle = pegase.projets.desinstaller('P');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['projets.desinstaller', { id: 'P' }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: false, erreur: { code: 'annule_par_utilisateur', message: 'Annulé.' } });
  await assert.rejects(desinstalle, (e) => e.code === 'annule_par_utilisateur');
});

test('0.10.0 : intégration web du parcours publié, parties lancées depuis d\'autres sites', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const integre = pegase.projets.integrer('P', true);
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['projets.integrer', { id: 'P', web: true }]);
  const codes = { spip: '<pegase|code=ext-a2b3c4d5>', wordpress: '[pegase code="ext-a2b3c4d5"]', moodle: '[pegase code=ext-a2b3c4d5]', carte: 'https://pegase.example/carte/ext-a2b3c4d5', iframe: '<iframe></iframe>' };
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { code: 'ext-a2b3c4d5', version: 2, publie: '', integration_web: true, integration: codes } });
  const publication = await integre;
  assert.equal(publication.integration_web, true);
  assert.equal(publication.integration.spip, '<pegase|code=ext-a2b3c4d5>');
  pegase.projets.integrer('P', false).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { id: 'P', web: false });
  const integrations = pegase.projets.integrations('P');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['projets.integrations', { id: 'P' }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { parties: 3, sites: [{ site: 'ent.example', parties: 3, dernierePartie: '2026-12-04T10:00:00+01:00' }] } });
  assert.equal((await integrations).parties, 3);
});

test('0.18.0 : téléchargements, lancements et parties intégrées par mois', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const statistiques = pegase.projets.statistiques('P');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['projets.statistiques', { id: 'P' }]);
  const mois = [{ mois: '2026-11', telechargements: 2, lancements: 5, integrations: 0 }, { mois: '2026-12', telechargements: 1, lancements: 3, integrations: 4 }];
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { telechargements: 3, lancements: 8, integrations: 4, mois } });
  const lu = await statistiques;
  assert.deepEqual([lu.telechargements, lu.lancements, lu.integrations, lu.mois], [3, 8, 4, mois]);
});

test('0.11.0 : catalogue public, fiche et listes', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const fiche = { description: 'Une évasion', mot_cle: 'énigmes', auteur: '', categories: [3], niveaux: [2], classes: [], licence: 1, licence_personnelle: '', cgu: true, propriete_intellectuelle: true };
  const catalogue = pegase.projets.cataloguer('P', true, fiche);
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['projets.cataloguer', { id: 'P', catalogue: true, fiche }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { code: 'ext-a2b3c4d5', version: 2, publie: '', integration_web: true, au_catalogue: true, fiche_catalogue: fiche } });
  const publication = await catalogue;
  assert.equal(publication.au_catalogue, true);
  assert.equal(publication.fiche_catalogue.description, 'Une évasion');
  pegase.projets.cataloguer('P', false).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, { id: 'P', catalogue: false }, 'retrait sans fiche');
  const listes = pegase.catalogue.listes();
  assert.equal(c.envoyes.at(-1).methode, 'catalogue.listes');
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { categories: [{ valeur: 1, libelle: 'Arts' }], niveaux: [], classes: [], licences: [] } });
  assert.equal((await listes).categories[0].libelle, 'Arts');
});

test('0.12.0 : état du joueur gardé sur l\'appareil, par profil', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const lecture = pegase.joueur.etat.lire();
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['joueur.etat.lire', {}]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { valeur: null, modifie: null } });
  assert.equal((await lecture).valeur, null);
  const ecriture = pegase.joueur.etat.ecrire({ boites: { c1: 2 } }, 'Lina');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['joueur.etat.ecrire', { valeur: { boites: { c1: 2 } }, profil: 'Lina' }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { modifie: '2026-12-08T10:00:00.000Z' } });
  assert.equal((await ecriture).modifie, '2026-12-08T10:00:00.000Z');
  const effacement = pegase.joueur.etat.effacer('Lina');
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['joueur.etat.effacer', { profil: 'Lina' }]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: false, erreur: { code: 'stockage_indisponible', message: 'Stockage indisponible' } });
  await assert.rejects(effacement, (e) => e instanceof ErreurPegase && e.code === 'stockage_indisponible');
});

test('0.13.0 : barre d\'actions du joueur', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const barre = { actions: [{ id: 'accueil' }, { id: 'etapes', libelle: 'Épreuves', badge: '3/6' }], statut: '12:34' };
  const definition = pegase.joueur.barre.definir(barre);
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres], ['joueur.barre.definir', barre]);
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { affichee: true } });
  assert.equal((await definition).affichee, true);
  const recues = [];
  pegase.joueur.barre.surAction((id) => recues.push(id));
  c.livrer({ pont: PONT, type: 'notification', nom: 'action', donnees: { id: 'plan' } });
  c.livrer({ pont: PONT, type: 'notification', nom: 'action', donnees: {} });
  assert.deepEqual(recues, ['plan']);
});

test('0.14.0 : son allégé au dépôt', () => {
  const c = canal();
  const pegase = new Pegase(c);
  const son = new Blob(['x'], { type: 'audio/wav' });
  pegase.fichiers.deposer(son, { alleger: true }).catch(() => {});
  assert.deepEqual([c.envoyes.at(-1).methode, c.envoyes.at(-1).parametres, c.envoyes.at(-1).fichier], ['fichiers.deposer', { alleger: true }, son]);
  pegase.fichiers.deposer(son).catch(() => {});
  assert.deepEqual(c.envoyes.at(-1).parametres, {});
});

test('0.4.0 : point d\'entrée scanné pendant la partie', () => {
  const c = canal();
  const pegase = new Pegase(c);
  const recus = [];
  pegase.parcours.surPointDEntree((parametre) => recus.push(parametre));
  c.livrer({ pont: PONT, type: 'notification', nom: 'parametre', donnees: { parametre: '5' } });
  c.livrer({ pont: PONT, type: 'notification', nom: 'parametre', donnees: { parametre: null } });
  assert.deepEqual(recus, ['5', null]);
});

test('police déposée déclarée avec FontFace (en ligne comme hors ligne)', async () => {
  const ajoutees = [];
  const avant = { FontFace: globalThis.FontFace, document: globalThis.document };
  globalThis.FontFace = class {
    constructor(famille, source, descripteurs) { Object.assign(this, { famille, source, descripteurs, chargee: false }); }
    async load() { this.chargee = true; return this; }
  };
  globalThis.document = { fonts: { add: (police) => ajoutees.push(police) } };
  try {
    const c = canal();
    const promesse = new Pegase(c).fichiers.declarerPolice('01JCZZZZZZZZZZZZZZZZZZZZZZ', 'Titres', { weight: '700' });
    const requete = c.envoyes.at(-1);
    assert.deepEqual([requete.methode, requete.parametres], ['fichiers.lire', { id: '01JCZZZZZZZZZZZZZZZZZZZZZZ' }]);
    c.livrer({ pont: PONT, type: 'reponse', id: requete.id, ok: true, resultat: new Blob([new Uint8Array([0x77, 0x4f, 0x46, 0x32])]) });
    const police = await promesse;
    assert.equal(police.famille, 'Titres', 'nom tel quel (Chromium)');
    assert.deepEqual(new Uint8Array(police.source), new Uint8Array([0x77, 0x4f, 0x46, 0x32]));
    assert.deepEqual([police.descripteurs, police.chargee, ajoutees.length], [{ weight: '700' }, true, 1]);
  } finally {
    Object.assign(globalThis, avant);
  }
});

test('lien vers un autre site : signal « lien »', () => {
  const c = canal();
  new Pegase(c).ouvrirLien('https://www.youtube.com/watch?v=abc');
  assert.deepEqual(c.envoyes.at(-1), { pont: PONT, type: 'signal', signal: 'lien', adresse: 'https://www.youtube.com/watch?v=abc' });
});

test('police au nom refusé par le navigateur (WebKit : « Baloo 2 ») : déclarée entre guillemets', async () => {
  const avant = { FontFace: globalThis.FontFace, document: globalThis.document };
  globalThis.FontFace = class {
    constructor(famille) {
      if (/^[^"].* \d/.test(famille)) throw new SyntaxError('The string did not match the expected pattern.');
      this.famille = famille;
    }
    async load() { return this; }
  };
  globalThis.document = { fonts: { add: () => null } };
  try {
    const c = canal();
    const promesse = new Pegase(c).fichiers.declarerPolice('01JCZZZZZZZZZZZZZZZZZZZZZZ', 'Baloo 2');
    c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: new Blob([new Uint8Array([1])]) });
    assert.equal((await promesse).famille, '"Baloo 2"');
  } finally {
    Object.assign(globalThis, avant);
  }
});

test('IA : disponibilité, demande transmise telle quelle avec un délai long, résultat déballé, erreurs typées', async () => {
  const c = canal();
  const pegase = new Pegase(c);
  const dispo = pegase.ia.disponible();
  assert.equal(c.envoyes.at(-1).methode, 'ia.disponible');
  c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: true, resultat: { disponible: true, fournisseur: 'Mistral AI' } });
  assert.deepEqual(await dispo, { disponible: true, fournisseur: 'Mistral AI' });

  const delai = Pont.DELAI;
  Pont.DELAI = 20;
  try {
    const schema = { type: 'object', properties: { titre: { type: 'string' } } };
    const reponse = pegase.ia.completer({ consigne: 'Un titre.', texte: 'Une cave.', schema });
    const requete = c.envoyes.at(-1);
    assert.deepEqual([requete.methode, requete.parametres], ['ia.completer', { consigne: 'Un titre.', texte: 'Une cave.', schema }]);
    // le délai par défaut (20 ms ici) ne s'applique pas : l'IA peut répondre en quelques minutes
    await new Promise((r) => setTimeout(r, 60));
    c.livrer({ pont: PONT, type: 'reponse', id: requete.id, ok: true, resultat: { resultat: { titre: 'La cave' } } });
    assert.deepEqual(await reponse, { titre: 'La cave' });

    const refus = pegase.ia.completer({ consigne: 'x', texte: 'y', schema });
    c.livrer({ pont: PONT, type: 'reponse', id: c.envoyes.at(-1).id, ok: false, erreur: { code: 'ia_indisponible', message: 'Aucune IA.' } });
    await assert.rejects(refus, (e) => e instanceof ErreurPegase && e.code === 'ia_indisponible');
  } finally {
    Pont.DELAI = delai;
  }
});
