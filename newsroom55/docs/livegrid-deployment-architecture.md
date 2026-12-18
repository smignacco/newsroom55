# LiveGrid : veille privée et déploiement hébergé

**Statut :** décision proposée. Aucune migration ni mise en production publique. Le module Home Assistant reste une installation privée.

## Deux profils isolés, un seul dépôt

| | Privé / Home Assistant | Hébergé / bêta sur invitation |
| --- | --- | --- |
| Accès | Pi, réseau privé avec Tailscale | HTTPS, comptes et rôles distincts ; aucune route vers le Pi ou son réseau |
| Données | SQLite, secrets locaux, appareils et automations privés | Base et secrets séparés ; catalogue autorisé, préférences et écrans appariés |
| Sources | Sélection autorisée par source pour l'usage privé | Sources autorisées pour la fonction et le territoire ; aucun import du catalogue privé |
| Vidéo | Lecture directe du lecteur vers la source | Source directe ou lecteur officiel autorisé, sans relais |

Conserver l'UI commune. Isoler les contrats d'accès à la source de sous-titres, aux données de collecte et au moteur de synthèse. Un processus Web et un worker suffisent. En mode hébergé, les routes Home Assistant, caméra, Ingress, RoomOS, santé et autres intégrations privées doivent être absentes ou refusées par le serveur, pas simplement masquées dans l'interface. Ne pas répliquer la base personnelle.

Le code actuel n'est **pas** prêt à être exposé : chaque démarrage Web exécute le planificateur local, la base réunit données générales et personnelles, le contrôle Board possède un état unique, et l'authentification est celle d'un seul administrateur. Le snapshot mobile partage aussi des données privées avec l'interface de télécommande et n'est pas une API publique.

## Séquence

1. **Pilote privé de 24 h, sans IA facturée.** Établir le catalogue autorisé de deux sources à pistes texte séparées. Chaque travailleur lit le texte seulement, avec limites de volume, reprises et point de progression durable. Clé d'idempotence par source et segment, horaire UTC et provenance. Une observation de disponibilité ne vaut pas texte : mesurer séparément segments disponibles, texte exploitable, trous et confiance temporelle. Tester le redémarrage, mesurer CPU/RAM/trafic, comparer des extraits à des passages diffusés. Seuil initial : au moins 95 % de couverture par source sur 24 h, aucun trou inexpliqué de plus de 5 minutes, zéro octet audio/vidéo et extraits utilisables à différents moments de la journée. Un test synthétique valide la mécanique, pas l'éligibilité d'une chaîne.
2. **Bulletins privés de 12 h et 24 h.** Calculer une seule fois les fiches par tranche et les réutiliser pour les fenêtres qui se chevauchent. Afficher sources, heures, contradictions et périodes manquantes. Conservation courte, budget applicatif plafonné, arrêt manuel et aucune dépendance du direct au fournisseur IA. N'envoyer ni vidéo, ni URL IPTV, ni secret à l'IA. Confirmer l'admissibilité des sources pour le traitement avant tout envoi.
3. **Bêta sur invitation.** Séparer web et worker. PostgreSQL géré et file durable ou table de tâches avec bail, reprise et idempotence. Séparer API publique cacheable et API d'utilisateur et rafraîchir seulement la vue mobile active. Autoriser sur chaque accès par espace utilisateur; sécurité par ligne comme défense supplémentaire avec un rôle applicatif non propriétaire. Tester les refus entre comptes. Appairer les écrans au moyen d'un code court à usage unique et expirant; utiliser un jeton révocable limité à un écran. Ajouter limites, observabilité et tests de sauvegarde/restauration. Préserver le profil privé pendant cette évolution.
4. **Montée en charge.** Mutualiser collecte et extraction seulement pour les sources et fenêtres communes dont les droits le permettent, puis composer par sélection. Ne pas mutualiser de sources privées. Mesurer coût par source-heure et par bulletin, retard du worker et qualité avant d'ajouter des services ou des instances.

## Conditions de publication

Un lien accessible ou répertorié ne donne pas droit à une réutilisation. Documenter pour chaque source l'affichage, l'extraction et la rétention du texte, le traitement IA, la diffusion du bulletin, le territoire et l'attribution. Limiter les destinations réseau du collecteur aux sources approuvées, revalider chaque redirection et isoler le worker des réseaux privés. Aucun Kubernetes, cache séparé ou relais vidéo par défaut.

Références : [Apple HLS](https://developer.apple.com/streaming/hls-authoring-specification-for-apple-devices.html) · [PostgreSQL : sécurité par ligne](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) · [Loi canadienne sur le droit d'auteur, art. 3](https://laws-lois.justice.gc.ca/eng/acts/C-42/section-3.html).
