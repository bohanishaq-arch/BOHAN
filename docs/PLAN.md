# BIT'mec — Plan de développement

Source fonctionnelle : `Formation-BITmec.pdf` (27 pages, 11 modules + aide-mémoire) et la spécification du projet.
Interface en français (comme dans le guide), avec bascule FR/EN prévue dans l'en-tête.

## 1. Ce que dit le guide (règles métier relevées)

| Sujet | Règle relevée dans le PDF |
|---|---|
| Accès | Chaque employé a un **numéro d'employé** (ex. `E001`) et un **NIP**. Le NIP ne doit jamais être stocké ni affiché en clair. |
| Codes documents | Bon de travail `BT0001`, facture `FA0001`, estimation `ES0001`. Numérotation paramétrable. |
| Clients | Code client auto (ex. `GAGN00`), type Masculin / Féminin / Compagnie, un client peut avoir plusieurs véhicules. |
| Véhicules | VIN de 17 caractères, plaque, kilométrage, photo. |
| Estimation | 6 étapes : Préparation → Pièces → Main-d'œuvre → Révision → Client → Finaliser. Statut « Envoyée » puis Approuvée / Refusée. Une estimation approuvée devient un BT sans ressaisie. Temps saisi en `h.mm` (`1.30` = 1 h 30). |
| BT — statuts | Ouvert → Diagnostic en cours → En attente de pièces → En réparation → Contrôle qualité → Prêt à livrer → Facturé → Fermé. Codes SR : OU, DG, AP, EC, CQ, PR. Le client est notifié à chaque étape. Travail supplémentaire = approbation client avant ajout. |
| Poinçons | Un technicien n'a **qu'un** poinçon actif. Changer de BT arrête le précédent. « Travail terminé » verrouille les poinçons ; seul le chef peut déverrouiller (NIP chef). Chaque suppression ou déverrouillage est journalisé. |
| Anomalies | BT prêt non facturé, poinçon oublié, estimation sans réponse depuis plusieurs jours, pièces manquantes, rendez-vous en retard, factures impayées. Seuils paramétrables. |
| File sans rendez-vous | QR code qui change toutes les 15 s ; premier arrivé (heure du scan) premier servi ; un même téléphone ne peut inscrire deux véhicules ; appel au comptoir avec annonce vocale (3 fois si le client ne vient pas). |
| Facturation | Modes de paiement Débit / Crédit / Comptant ; paiement partiel → statut Partielle ; fermeture automatique du BT à Payée. Brouillon pour la vente sans rendez-vous. Taxes TPS 5 % et TVQ 9,975 % (paramétrables). |
| Fidélité | Préréglage 1 %, 2 % ou 5 %. Niveaux Argent → Or → Platine → Noire selon les dépenses. Code de remise à 6 chiffres qui change toutes les 5 minutes, utilisable seulement sur une facture du même client. Un remboursement retire les points gagnés. |
| Portail client | Compte avec identifiant + code garage + n° de facture ou de BT + mot de passe. Suivi en 7 étapes, prise de rendez-vous, historique d'entretien, carte de fidélité. Notification à chaque étape. |
| Paramètres | Identité, taxes et devise, numérotation, services offerts (forfaits), écran clients (messages/publicités), seuils d'anomalies, modes de paiement, modèle de facture, sauvegarde. Le rôle de l'employé détermine ce qu'il voit. |

## 2. Écarts et points à trancher

1. **Téléphonie (spec §15)** : le guide n'en parle pas. WebRTC seul ne suffit pas pour recevoir des appels sur des lignes réelles ; il faut un fournisseur (SIP / Twilio, Telnyx, etc.). Module **bloqué** tant que le fournisseur n'est pas choisi.
2. **Notifications client** : SMS et courriel demandent un fournisseur (Twilio, SendGrid, etc.). Sans clé, elles sont enregistrées dans `notifications` avec le statut `non_envoyée`, et l'intégration est signalée comme non configurée.
3. **Paiement** : la caisse enregistre les paiements (débit / crédit / comptant). Aucune passerelle de carte réelle n'est prévue sans décision explicite.
4. **Dépôt de travail** : `BOHAN` et `TIEIHOUROU` sont deux squelettes identiques (Base44, `package.json` identique, aucun `src/`). Le travail est fait dans `BOHAN`. `TIEIHOUROU` n'est pas modifié.
5. **Base44 ou backend propre** : le squelette est lié au SDK Base44 (hébergement et base de données Base44). La spécification demande une base de données, des transactions et un contrôle d'accès maîtrisés. Décision à prendre (voir §4).

## 3. Phases

Ordre imposé par les dépendances : paramètres et employés d'abord (taxes, numérotation, rôles), puis les données de base, puis les flux métier.

| Phase | Contenu | Modules guide | Dépend de |
|---|---|---|---|
| 0 | Socle : backend, base, migrations, auth employé (numéro + NIP), rôles, journal d'audit, seed de test séparé | — | — |
| 1 | Paramètres du garage, numérotation, employés | 11 | 0 |
| 2 | Clients, véhicules, recherche rapide, tableau de bord et anomalies | 1, 2 | 1 |
| 3 | Rendez-vous (jour / semaine / mois, conflits de capacité) | 3 | 2 |
| 4 | Estimations (6 étapes, PDF, courriel, approbation) | 5 | 2 |
| 5 | Bons de travail (statuts, pièces, main-d'œuvre, supplémentaires) | 6 | 4 |
| 6 | Pièces et stock (mouvements, réservations, seuils) | 3 (Pièces) | 0 |
| 7 | Station technicien et poinçons (un seul actif, verrouillage, déverrouillage) | 7, 8 | 5 |
| 8 | Facturation, paiements, remboursements, fidélité | 9 | 5, 6 |
| 9 | File sans rendez-vous (QR, écran de salle d'attente, appel, temps réel) | 4 | 2, 5 |
| 10 | Portail client (compte, suivi, rendez-vous, factures, carte) | 10 | 3, 5, 8 |
| 11 | Rapports et exports CSV / PDF | 16 (spec) | 7, 8 |
| 12 | Console téléphonique | 15 (spec) | fournisseur choisi |

Chaque phase se termine seulement quand : écrans, boutons, formulaires et navigation testés ; données persistantes après rechargement ; écriture de journal d'audit pour les actions sensibles ; test du flux complet `CLIENT → VÉHICULE → RDV → ESTIMATION → APPROBATION → BT → PIÈCES → TECHNICIEN → CONTRÔLE → FACTURE → PAIEMENT → HISTORIQUE`.

## 4. Décisions demandées avant la phase 0

1. **Stack** :
   - *Recommandation* : frontend React + Vite (déjà dans le squelette, avec Tailwind et Radix), backend Node.js (Fastify), PostgreSQL avec migrations, WebSocket pour la file et le suivi temps réel.
   - Alternative : rester sur Base44 (plus rapide au départ, mais la logique métier et la base sont chez Base44).
2. **Hébergement de la base** : PostgreSQL local (Docker) pour le développement, ou un service géré.
3. **Fournisseur téléphonique** (phase 12) et **fournisseur SMS / courriel** (phases 3, 5, 8, 10).

## 5. Schéma

Voir `docs/schema.sql` : entités de la spécification §17 (utilisateurs/rôles/permissions, employés, clients, véhicules, rendez-vous, file, estimations, BT, pièces/stock/fournisseurs, poinçons, factures/paiements/remboursements, fidélité, notifications, téléphonie, paramètres, journal d'audit).

Principes appliqués :
- Montants en `numeric(12,2)`, quantités en `numeric(10,3)`, jamais de `float`.
- Taux de taxe **copiés** sur chaque document au moment de l'émission (une modification future ne change pas les factures passées).
- Numéros uniques par type de document, générés dans une transaction (`document_sequences`).
- NIP stocké sous forme de hachage (`pin_hash`), jamais en clair.
- Un seul poinçon actif par employé, garanti par un index partiel unique.
- Journal d'audit en ajout seul (`audit_logs`).
- Données de test dans un schéma ou une base séparés de la production (`seed/test/`).
