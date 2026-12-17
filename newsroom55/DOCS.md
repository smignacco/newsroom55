# Configuration de NEWSROOM55

Sur Home Assistant OS, tout se règle dans l’onglet **Configuration** de
l’application. Il n’y a pas de fichier `.env` à créer ou à éditer.

Avant le premier démarrage, Home Assistant exige le **mot de passe
administrateur** (8 caractères minimum). Il protège `/admin` et `/remote`.
Les clés API et les champs RoomOS peuvent rester vides.

L’interface principale est accessible avec **Ouvrir l’interface Web** ou à
`http://ADRESSE_HOME_ASSISTANT:3000`.

Le port sert HTTP sur le réseau local. Ne l’exposez jamais directement à
Internet. Pour un accès distant, utilisez le VPN Home Assistant ou un proxy
HTTPS correctement configuré.

## Vue télé sur Fire TV ou autre navigateur

Depuis la version 1.0.0-ha.36, aucune deuxième application n’est nécessaire.
Si l’ancienne application NEWSROOM55 TV est installée, arrêtez-la avant la
mise à jour pour libérer le port 3080. Activez au besoin **Configuration →
Réseau → 3080/tcp** en lui assignant 3080. Laissez le port 3000 inchangé.
Confirmez la réponse `OK` à
`http://ADRESSE_PRIVÉE:3080/healthz`, puis ouvrez
`http://ADRESSE_PRIVÉE:3080/chalet` sur la télé. La télécommande habituelle
`/remote` sur le port 3000 contrôle la disposition, les chaînes et le son.
La télé peut demander une première pression sur **Autoriser le son sur
cette télé**.

Le port 3080 ne donne accès qu’à la vue de lecture des chaînes publiques.
Limitez les appareils télé à ce port dans la politique du VPN. N’ouvrez
aucun port du routeur et n’activez pas Tailscale Funnel. Sur le réseau local,
les deux ports sont joignables si leurs mappages sont activés.

Dans la télécommande, **Vue des écrans → Ski Garceau** affiche le bulletin
de la station et ses webcams sur les écrans synchronisés. Choisissez Sommet,
Base 1 ou Base 2 à l’écran; un seul lecteur officiel est chargé à la fois.
Les webcams démarrent automatiquement, sans son, et tournent toutes les 30 secondes. Choisir une caméra suspend la
rotation; appuyez sur **Rotation auto** pour la reprendre.
**Newsroom** rétablit les chaînes précédentes. La vue chalet affiche aussi les
manchettes et les indices publics, sans les sections privées du Board.

## Lecture directe des chaînes

Les vues Board et Chalet utilisent la même sélection et les mêmes commandes
qu’avant. Pour les chaînes compatibles, le navigateur charge la vidéo directement
chez le diffuseur. Le port principal et le port Chalet ne font pas transiter
les segments de ces chaînes. Une source non compatible reste visible dans la
télécommande avec la mention « direct indisponible »; choisissez une autre
source. Les webcams Ski Garceau et la caméra privée à la sonnette ne changent pas.

## Activity & Sleep Pulse

Le module personnel est facultatif et désactivé par défaut.

1. Sur l’iPhone, ouvrir **Home Assistant Companion → Réglages → Companion App
   → Capteurs → Apple Santé**, puis activer les capteurs d’activité et de
   sommeil voulus. Les noms d’entités réels peuvent différer des exemples.
2. Dans le profil Home Assistant, créer un jeton d’accès longue durée dédié.
   Ne jamais le coller dans une URL, un fichier Git ou le navigateur du Board.
3. Dans la **Configuration** de NEWSROOM55, renseigner l’URL locale Home
   Assistant, le jeton, laisser l’intervalle à 15 secondes et activer
   Activity & Sleep Pulse. Enregistrer puis redémarrer l’application.
4. Ouvrir `/admin` → **Activity & Sleep**, tester la connexion, découvrir les
   capteurs, vérifier les associations et enregistrer les objectifs désirés.
   Aucun objectif n’est obligatoire.
5. Depuis le navigateur qui affiche le tableau (le Board lui-même), se
   connecter une fois à `/admin` et choisir **Autoriser cet écran**. Le jeton
   Home Assistant reste côté serveur; seul un cookie signé `HttpOnly` autorise
   la lecture de la synthèse.

Le mode confidentiel masque immédiatement toutes les mesures. L’historique
Recorder de Home Assistant améliore la reconstruction des sept dernières
nuits; si son historique est incomplet, NEWSROOM affiche le nombre réel de
nuits utilisées. Pour chaque nuit (18 h–18 h Toronto), c’est le dernier
relevé `last_changed` qui compte, pas un sondage `last_updated` ni un
échantillon plus ancien. Les phases absentes restent absentes et ne sont
jamais transformées en zéro.

## Indice synthétique Giverny Capital

Le bandeau au-dessus du fil de nouvelles estime la performance quotidienne du
livre 13F public de Giverny Capital Inc. (CIK 0001641864). Ce n’est **pas** la
valeur liquidative officielle du fonds.

Le livre de production n’est jamais saisi en dur : vous importez le XML 13F
dans `/admin` → Giverny. NEWSROOM n’interroge plus sec.gov. Il apparie ensuite
les CUSIP américains (OpenFIGI, cache SQLite) et applique les rendements de
séance sur les poids de la veille. Un cours manquant n’est pas un rendement
de 0 % et un dernier prix à 0 n’est jamais affiché.

Les cotations réutilisent la pile existante (Twelve Data sous quota, Finnhub
hors 429, Cboe différé, Yahoo en repli historique, USD/CAD Banque du Canada).
Les identifiants restent côté serveur. L’historique quotidien et les dépôts
sont dans SQLite (`/data` sur Home Assistant).

Dans `/admin` → **Giverny** : activer le module, choisir CAD ou USD, l’intervalle,
la rotation de la carte 13F (off = indice seulement), la hauteur, le bandeau
d’alerte compact, importer le XML 13F, actualiser CUSIP
et cours (avec une progression CUSIP / Yahoo / change / indice), et saisir les
rendements mensuels officiels. Un VL CAD de fin de mois (ex. NBN125, mois
AAAA-MM) ancre l’affichage sur la dernière séance NY du mois, ou sur la
première séance 13F suivante si le dépôt est postérieur ou si le mois n’est
pas terminé, via les rendements 13F ; le Board affiche alors VL CAD. Ce n’est
pas le VL officiel et aucun titre n’est inventé. Les mois
sans VL restent une comparaison de rendements seulement. Un XML
importé n’affiche un niveau qu’après appariement CUSIP et historique de cours
— jamais un MTD inventé.

## Marchés

Le fournisseur `hybrid` utilise gratuitement les données différées Cboe pour
les titres américains. Les clés Finnhub et Twelve Data sont facultatives.
Twelve Data est limité par défaut à six symboles et à une actualisation toutes
les trente minutes.

## Cisco Board / RoomOS

Les paramètres RoomOS sont facultatifs. Indiquez l’adresse locale du Board, son
utilisateur et son mot de passe seulement si la télécommande doit contrôler
l’appareil. Activez l’option de certificat autosigné uniquement pour un Board
de confiance sur votre réseau local.

## Données et sauvegardes

La base SQLite, la configuration éditoriale et le secret de session sont
conservés dans `/data`. Home Assistant arrête brièvement l’application pendant
sa sauvegarde afin de garantir une copie cohérente.

Le premier build ARM64 sur un Raspberry Pi 4 peut prendre plusieurs minutes.
Les appareils chargent le HLS directement. Dans la télécommande, ouvrez une
source pour chercher parmi les listes IPTV synchronisées par le Pi. Le Pi
vérifie les nouvelles sources publiques au moment du choix, et conserve le
résultat tant que le lien n’a pas changé. Si un lien utilisé change à la
synchronisation, le Pi le revérifie. Il lit uniquement les manifestes et
fait une requête courte sur un segment par variante.

Une chaîne peut figurer au catalogue sans être jouable. Les liens privés,
avec identifiants, non HTTPS et les formats non pris en charge ne sont pas
chargés. Pour un nouvel hébergeur, le flux doit être HLS sur des serveurs publics HTTPS vérifiables
et permettre la lecture depuis un navigateur sans authentification,
redirection ni en-têtes spéciaux. Un résultat positif ne garantit pas la
disponibilité selon la région ou le codec.

## Télécommande dans Home Assistant (Ingress)

Après la mise à jour vers ha.44, ouvrir Paramètres → Applications → NEWSROOM55 et activer **Afficher dans la barre latérale**. Le menu **Newsroom Remote** ouvre la télécommande, sur le réseau local ou via l'accès distant Home Assistant. La première ouverture requiert le compte administrateur Newsroom55; la session existante est valable jusqu'à 12 heures. Le port interne 8099 n'est pas publié. Les ports 3000 et 3080, le Board et le chalet restent inchangés. Le raccourci direct /remote ouvre l’onglet Écrans dans LiveGrid.

### LiveGrid sur iPhone

Sur une tuile, touche l’icône d’agrandissement pour regarder ce flux seul. Le bouton Fermer rétablit la mosaïque; les autres flux ne chargent pas en mode immersif. L’icône d’agrandissement dans ce mode ouvre le plein écran système lorsque le navigateur l’autorise. Les sous-titres et l’arrêt de lecture se trouvent dans Réglages de lecture.

Sur le réseau privé ou via Tailscale, ouvre `/mobile` à partir de la même adresse que le Board, puis connecte-toi avec le compte LiveGrid. Le raccourci `/remote` ouvre la même interface sur l’onglet Écrans. Dans Safari, utilise Partager → Sur l’écran d’accueil pour ouvrir directement cette vue.

- **Direct** : jusqu’à quatre chaînes avec une seule piste audio, propres à cet appareil. Les sous-titres sont automatiques sans son, forcés ou désactivés lorsqu’une piste est fournie par le diffuseur. La recherche vérifie les chaînes du catalogue sans les activer sur le Board. La vidéo se lit depuis le diffuseur, sans relais sur le Pi, et s’arrête en quittant l’onglet Direct ou en passant l’app en arrière-plan.
- **Actualités** : manchette prioritaire, fil chronologique, filtres et résumé avec lien vers le média.
- **Écrans** : la télécommande intégrée pilote les écrans synchronisés; ces commandes peuvent en changer la disposition, la source ou le volume. Les anciennes adresses du Board, du chalet et de la télécommande ne changent pas.
