# Eneba-style Marketplace

A digital-goods marketplace (game keys, gift cards, DLC, subscriptions) in the style of eneba.com,
built for an internship assignment ([docs/ASSIGNMENT.md](docs/ASSIGNMENT.md)).

- **Backend**: Go (stdlib `net/http`, `pgx`), plain SQL, migrations applied on startup
- **Database**: PostgreSQL 16 with `pg_trgm`
- **Frontend**: Vite + React + TypeScript, React Router, TanStack Query, Tailwind CSS v4

The project plan, scope and conventions are in [CLAUDE.md](CLAUDE.md). Go idioms used here are explained
for C# developers in [docs/GO_NOTES.md](docs/GO_NOTES.md).

## Run locally

Prerequisites: Docker, Go 1.22+, Node 20+.

```bash
# 1. Database (Postgres 16 on host port 5433)
docker compose up -d

# 2. API on http://localhost:8080 — applies migrations + seed data on first start
cd backend
go run ./cmd/api

# 3. Frontend on http://localhost:5173 (in another terminal) — proxies /api to the Go server
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

No environment variables are needed locally: the backend falls back to the docker-compose database.
See [.env.example](.env.example) for the variables production uses.

### Reset the database

All data comes from the seed migration, so a reset is safe:

```bash
docker compose down -v   # deletes the database volume
docker compose up -d     # the next API start re-applies migrations + seed
```

## API

| Method | Path                    | Description |
|--------|-------------------------|-------------|
| GET    | `/api/health`           | `{"status":"ok"}` when the API can reach the database |
| GET    | `/api/products`         | Paged product list with filters, sort and facet counts |
| GET    | `/api/products/{slug}`  | One product with its in-stock seller offers, cheapest first |

`GET /api/products` query parameters (all optional):

| Param      | Example            | Notes |
|------------|--------------------|-------|
| `platform` | `steam,xbox`       | comma-separated: `steam`, `xbox`, `playstation`, `nintendo`, `ea_app`, `ubisoft_connect` |
| `region`   | `europe`           | `global`, `europe`, `north_america` |
| `type`     | `game,dlc`         | `game`, `gift_card`, `dlc`, `subscription` |
| `minPrice` | `500`              | cents, compared with the cheapest in-stock offer |
| `maxPrice` | `3000`             | cents |
| `sort`     | `price_asc`        | `popular` (default), `price_asc`, `price_desc`, `newest`, `name` |
| `page`     | `2`                | 1-based |
| `pageSize` | `24`               | 1–60, default 24 |

Errors are returned as `{"error": "message"}` with a matching status code (400 for bad params, 404, 500).

## Project layout

```
backend/    Go API — cmd/api (entry point), internal/<feature> (handler → repo/SQL), migrations/
frontend/   React app — src/api, src/components, src/features/<feature>, src/styles (design tokens)
docs/       assignment text, Go notes
```
