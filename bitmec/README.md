# BIT'mec — gestion de garage automobile

Application en cours de construction selon le guide de formation (`../docs/PLAN.md`, `../docs/schema.sql`).

## Structure

- `server/` — API Node.js (Fastify) + PostgreSQL. Migrations dans `server/migrations/`, tests dans `server/test/`.
- `web/` — interface React + Vite + Tailwind. Le proxy `/api` pointe vers le serveur sur le port 3001.

## Démarrer en développement

```bash
# 1. Base de données
docker compose up -d                       # ou un PostgreSQL local, voir .env.example

# 2. Backend
cd server
cp ../.env.example .env                    # adapter DATABASE_URL si besoin
npm install
npm run migrate                            # applique migrations/*.sql
npm run seed:test                          # données de TEST (client « Test Formation », employés E001-E003)
npm run dev                                # http://127.0.0.1:3001

# 3. Interface
cd ../web
npm install
npm run dev                                # http://127.0.0.1:5173
```

Connexion de test : `E001` / NIP `1111` (propriétaire), `E002` / `2222` (aviseur), `E003` / `3333` (technicien).

## Tests

```bash
cd server
DATABASE_URL=postgres://bitmec:bitmec@localhost:5432/bitmec_test npm test
```

La base de test doit se terminer par `_test`. Les tests réinitialisent les tables qu'ils utilisent : ne jamais pointer vers la production.

## Sécurité des données de test

- `seed:test` refuse de tourner si `NODE_ENV=production` ou si le nom de la base ne se termine pas par `_dev` ou `_test`.
- Les NIP sont hachés (scrypt). Aucune réponse de l'API ne contient de NIP ni de hachage.
- Cinq échecs de NIP verrouillent le compte pendant 15 minutes.

## État d'avancement

| Phase | Contenu | État |
|---|---|---|
| 0 | Socle : API, migrations, connexion par NIP, rôles, journal d'audit | Fait, testé |
| 1 | Paramètres (identité, taxes, rendez-vous, fidélité), employés et NIP | Partiel : modes de paiement, modèle de facture, écran clients, seuils d'anomalies et sauvegardes à venir |
| 2 | Clients, véhicules, recherche, tableau de bord | Fait (anomalies : 2 sur 6 du guide pour l'instant) |
| 3 à 12 | Rendez-vous, estimations, bons de travail, pièces, poinçons, facturation, file d'attente, portail, rapports, téléphonie | À faire |

Les modules à venir sont affichés désactivés dans le menu, sans action.
