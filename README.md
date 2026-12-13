# keyhub

> **Homework assignment for the Eneba Software Engineer Internship. Not affiliated with Eneba.**

**Live: https://eneba-internship-marketplace.vercel.app**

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
| GET    | `/api/products/{slug}`  | One product with its in-stock seller offers (cheapest first), region note and activation guide |
| GET    | `/api/products/{slug}/related` | Up to 8 similar in-stock products: `{"items"}`. Score = matching type + genre + platform, plus name similarity |
| GET    | `/api/search/suggest?q=`| Top 6 matches for the header search dropdown: `{"query", "items", "total"}`. Fewer than 2 characters → no items |

`GET /api/products` query parameters (all optional):

| Param      | Example            | Notes |
|------------|--------------------|-------|
| `q`        | `eldn ring`        | search by name, up to 100 characters; tolerant of typos, partial names and accents |
| `platform` | `steam,xbox`       | comma-separated: `steam`, `xbox`, `playstation`, `nintendo`, `ea_app`, `ubisoft_connect` |
| `region`   | `europe`           | `global`, `europe`, `north_america` |
| `type`     | `game,dlc`         | `game`, `gift_card`, `dlc`, `subscription` |
| `minPrice` | `500`              | cents, compared with the cheapest in-stock offer |
| `maxPrice` | `3000`             | cents |
| `sort`     | `price_asc`        | `popular` (default), `price_asc`, `price_desc`, `newest`, `name`; with `q` also `relevance` (then the default) |
| `page`     | `2`                | 1-based |
| `pageSize` | `24`               | 1–60, default 24 |

### How search works

Names and queries are compared accent-folded and lowercased (`search_normalize()`, migration `0003`), so
`pokemon` finds "Pokémon". A product matches when its name **contains** the query, or when pg_trgm's
`word_similarity` is at least **0.5**, which catches typos (`hollw knigt` → Hollow Knight). Results are ranked
exact name → name starts with the query → a word starts with it → contains it → typo-only match, then by
closeness and popularity. The same code serves the store's `q` filter and the suggest endpoint
(`backend/internal/catalog/search.go`). The search results page is the store page with `?q=`, so filters,
facet counts, sorting and paging all work on search results too.

### Auth

| Method | Path                  | Body | Response |
|--------|-----------------------|------|----------|
| POST   | `/api/auth/register`  | `{"email", "password"}` | `201 {"user": {"id", "email"}}` + session cookie. 400 invalid email / password under 8 characters, 409 email taken |
| POST   | `/api/auth/login`     | `{"email", "password"}` | `200 {"user"}` + session cookie. 401 `Incorrect email or password` (same message for an unknown email) |
| POST   | `/api/auth/logout`    | — | `204`, cookie removed |
| GET    | `/api/auth/me`        | — | `200 {"user": {...}}` when signed in, `{"user": null}` for a guest |

How it works (`backend/internal/auth`):

- **Email is the login.** It is trimmed and lowercased; a unique index on `lower(email)` guarantees one account
  per address, even for two simultaneous registrations.
- **Passwords** are hashed with bcrypt (cost 10). 8 to 72 bytes (bcrypt ignores anything past 72). Sign-in with
  an unknown email still runs a bcrypt comparison, so response time doesn't reveal which emails exist.
- **Session** = a JWT (HS256, user id + 7-day expiry) signed with `JWT_SECRET`, stored in a cookie that is
  `HttpOnly` (JavaScript can't read it), `SameSite=Lax` (not sent with cross-site POSTs, which blocks CSRF) and
  `Secure` in production. Nothing is stored server-side; signing out deletes the cookie.
- **Protected endpoints** wrap their handler in `sessions.RequireUser(...)`, which answers 401 without a valid
  session and otherwise exposes the user id via `auth.UserID(ctx)`.
- **Frontend**: the current user is one TanStack Query entry (`useCurrentUser`). `RequireAuth` guards routes
  (currently `/orders`) and sends guests to `/login?next=<page>`; after signing in they return there. `next` only
  accepts same-site paths, so the login page can't be abused as an open redirect.

Errors are returned as `{"error": "message"}` with a matching status code (400 for bad params, 401, 404, 409, 500).

## Deployment

- **Live app: https://eneba-internship-marketplace.vercel.app**
- Backend: https://marketplace-api-en6w.onrender.com/api/health

| Part     | Host | Config |
|----------|------|--------|
| Frontend | Vercel (root directory `frontend`) | [frontend/vercel.json](frontend/vercel.json): `/api/*` is rewritten to the Render backend, everything else falls back to `index.html` |
| Backend  | Render, Docker, free tier | [render.yaml](render.yaml) + [backend/Dockerfile](backend/Dockerfile); health check `/api/health` |
| Database | Neon Postgres, free tier | `DATABASE_URL` set in the Render dashboard |
| Secrets  | Render dashboard | `JWT_SECRET` is generated by Render (`generateValue` in render.yaml), never copied anywhere |

The browser only ever talks to the Vercel domain. Vercel forwards `/api/*` to Render, so cookies are
same-origin and no CORS setup is needed. Migrations and seed data run automatically when the backend starts.

Note: Render's free tier sleeps after ~15 minutes without traffic, so the first request after a pause can
take up to a minute.

## Project layout

```
backend/    Go API — cmd/api (entry point), internal/<feature> (handler → repo/SQL), migrations/
frontend/   React app — src/api, src/components, src/features/<feature>, src/styles (design tokens)
docs/       assignment text, Go notes
```
