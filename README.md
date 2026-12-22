# HandiGo! — Server (Express API)

**HandiGo! API** is the Express 5 + MongoDB backend for the HandiGo! home and
device repair marketplace. It powers the service catalogue and admin approval
workflow, role-scoped booking management, user administration, and Stripe
Checkout + webhook-verified payment receipts. Every protected route enforces
Better Auth JWTs verified against the Next.js client's remote JWKS.

## Live links

| Service | URL |
| --- | --- |
| **Live API (backend)** | https://handigo-server-by-nadim.vercel.app |
| **API health check** | https://handigo-server-by-nadim.vercel.app/health |
| **Live client (frontend)** | https://handigo-client-by-nadim.vercel.app |
| **Server repository** | https://github.com/Code-Instyle-with-Nadim/Handigo-Server-by-Nadim |
| **Client repository** | https://github.com/Code-Instyle-with-Nadim/Handigo-by-Nadim-Client |

## Admin credentials (demo account)

The live database and `npm run seed` include these ready-to-use demo accounts.
All seeded accounts share the password `SeedUser123`.

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `seed.admin@handigo.test` | `SeedUser123` |
| Customer | `seed.customer@handigo.test` | `SeedUser123` |
| Customer | `seed.customer2@handigo.test` | `SeedUser123` |
| Customer | `seed.customer3@handigo.test` | `SeedUser123` |
| Technician | `seed.tech1@handigo.test` | `SeedUser123` |
| Technician | `seed.tech2@handigo.test` | `SeedUser123` |
| Technician | `seed.tech3@handigo.test` | `SeedUser123` |

> Sign-up only creates `customer` or `technician` accounts. Admin accounts are
> promoted directly in MongoDB (`user.role = "admin"`) or created by the seed
> script, never through the public API.

## Key features

- **JWT authentication & role-based authorization** — verifies Better Auth
  JWTs with `jose` against the client's JWKS, checks issuer/audience, and
  attaches a normalized `req.user` (`id`, `email`, `name`, `image`, `role`).
  Ownership is always derived from the verified token, not from request bodies.
- **Service catalogue & approval workflow** — public approved/available
  listings with search, category, service-mode, sorting and limits; technician
  CRUD for own listings; admin approval (`pending` / `approved` / `rejected`).
- **Booking lifecycle** — customers request bookings and cancel requested ones;
  technicians move assigned jobs through `requested → accepted → in-progress →
  completed` (or reject); admins can create bookings directly and view all.
  Role-scoped listing and detail endpoints prevent cross-account access.
- **Stripe payments** — customers start Checkout Sessions only for their own
  completed, unpaid bookings; a signature-verified webhook records the receipt
  and marks the booking paid; customers can read confirmed session receipts.
- **User administration** — admins list users with safe projections and change
  roles; a public lookup endpoint supports lightweight display lookups.
- **Seed script** — idempotent demo data (users, 20 services across 7
  categories with pending/approved/rejected states, bookings across every
  status, and payment history) tagged with `seedSource: "handigo-seed"` so real
  data is never deleted.
- **Production hardening** — CORS restricted to the live client origin,
  `x-powered-by` disabled, trust proxy for Vercel, global JSON error handling,
  request timeouts/validation, and no secrets in source control.
- **Vercel-ready** — `index.js` bootstraps both Node and Vercel serverless,
  with a `vercel.json` entry and graceful local shutdown support.

## Tech stack & npm packages

| Package | Why it is used |
| --- | --- |
| `express` (v5) | HTTP server, routing, middleware and async error propagation. |
| `mongodb` | Official MongoDB driver for users, services, bookings and payments. |
| `jose` | Fetches the client's remote JWKS and verifies RS256/ES256 Better Auth JWTs. |
| `stripe` | Creates Checkout Sessions and verifies Stripe webhook signatures/receipts. |
| `cors` | Configurable CORS allow-list from `CORS_ORIGIN`. |
| `dotenv` | Loads local `.env` variables in development. |

- **Runtime:** Node.js `>=20`, ES modules (`"type": "module"`).
- **Dev tooling:** built-in `node --watch` for `npm run dev`, `node --check` for
  syntax checks.

## Getting started

### Prerequisites

- Node.js **20+** and npm
- A MongoDB database (local MongoDB or MongoDB Atlas)
- Optional for payments: Stripe test keys and Stripe CLI for local webhooks

### Local setup

```bash
npm install
cp .env.example .env
# Fill in the values in .env (never commit this file)
npm run dev
```

The API runs on `http://localhost:5000` by default. `npm start` runs it without
the watcher.

The client should point its `MONGODB_BACKEND_URI` to `http://localhost:5000`
and share the same `BETTER_AUTH_URL` (for example `http://localhost:3000`).

## Environment variables

Copy `.env.example` to `.env` and configure:

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_CONNECT_URI` | Yes | MongoDB connection string (`MONGODB_URI` is also accepted as a fallback). |
| `MONGODB_DB` | No | Database name. Defaults to `Handigo`. |
| `PORT` | No | Local port. Defaults to `5000`. |
| `BETTER_AUTH_URL` | Yes | Public base URL of the Next.js client (e.g. `http://localhost:3000` locally, `https://handigo-client-by-nadim.vercel.app` live). Used as JWT issuer/audience and to derive `{BETTER_AUTH_URL}/api/auth/jwks`. |
| `BETTER_AUTH_JWKS_URL` | No | Override for the JWKS URL. Defaults to `{BETTER_AUTH_URL}/api/auth/jwks`. |
| `STRIPE_SECRET_KEY` | For payments | Stripe secret key used to create Checkout Sessions. |
| `STRIPE_WEBHOOK_SECRET` | For payments | Signing secret for `POST /api/webhooks/stripe`. |
| `CORS_ORIGIN` | Recommended | Comma-separated browser origins allowed to call the API. Production uses the live client origin; when empty, browser access is open. |

### Security & secret management

- `.env` is ignored by git (`.gitignore` ignores `.env*` except
  `.env.example`), and only placeholder values exist in `.env.example`.
- Production credentials live in the **Vercel project's Environment
  Variables** (`handigo-server-by-nadim`), never in the repository:
  `MONGODB_CONNECT_URI`, `MONGODB_DB`, `BETTER_AUTH_URL`, `CORS_ORIGIN`,
  `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
- CORS is locked to `https://handigo-client-by-nadim.vercel.app` in production.
- Stripe webhooks are verified with `STRIPE_WEBHOOK_SECRET` before any payment
  receipt is recorded.
- Better Auth JWTs are verified cryptographically against the client's JWKS and
  issuer/audience before any protected handler runs.

## Authentication

Protected routes expect the Better Auth JWT issued by the Next.js client:

```http
Authorization: Bearer <token>
```

`src/middleware/auth.middleware.js` verifies the signature against the client's
JWKS, checks the issuer/audience (`BETTER_AUTH_URL`), and attaches
`req.user = { id, email, name, image, role }`. Ownership is always taken from
this verified user, not from request body fields.

## Seed demo data

`npm run seed` creates (or refreshes) demo data tagged with
`seedSource: "handigo-seed"`:

- Admin, 3 customers and 3 technicians (password for all demo accounts:
  `SeedUser123`; emails documented above).
- 20 services across all 7 categories: 17 approved and available, 2 pending
  for the admin review queue and 1 rejected.
- 15 bookings covering every status (`requested`, `accepted`, `in-progress`,
  `completed`, `rejected`, `cancelled`), including paid, unpaid and payment
  history rows spread over the last few months.

The script is safe to run repeatedly. It never deletes real data: seeded
records are removed and recreated by `seedSource`, and seeded users are
upserted by email. Only run it against development or demo databases.

## Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | API status message. |
| `GET` | `/health` | Public | Lightweight health check. |
| `GET` | `/service` | Admin | List all services. Supports `category`, `serviceMode`, `search`, `technicianEmail`, `approvalStatus`, `isAvailable`. |
| `GET` | `/service/approved` | Public | List approved and available services. Supports `q`, `category`, `mode`, `sort` and `limit` (max 50). |
| `GET` | `/service/public/:id` | Public | Get one approved service. |
| `GET` | `/service/:email` | Admin / Technician (own) | List services owned by a technician email. |
| `POST` | `/service` | Technician | Create a service in `pending` approval state. |
| `PATCH` | `/service/:id` | Admin / Technician (own) | Update a service. |
| `DELETE` | `/service/:id` | Admin / Technician (own) | Delete a service. |
| `GET` | `/bookings` | Signed in (role-scoped) | List bookings: admins see all, customers see their own, technicians see their assigned jobs. |
| `GET` | `/bookings/:id` | Signed in (role-scoped) | Get one booking if it belongs to the caller (admins can read any). |
| `POST` | `/bookings/request` | Customer | Create a booking request. |
| `POST` | `/bookings/:id/cancel` | Customer (own) | Cancel a requested booking. |
| `POST` | `/bookings/:id/transition` | Technician (own) | Move a booking to its next status. |
| `POST` | `/bookings` | Admin | Create a booking document directly. |
| `GET` | `/payments` | Signed in (role-scoped) | List payment receipts: admins see all, customers/technicians see their own. |
| `GET` | `/payments/session/:sessionId` | Customer (own) | Read the confirmed receipt for a Stripe Checkout Session owned by the caller (used by the payment success page). |
| `POST` | `/payments/checkout` | Customer | Create a Stripe Checkout Session for a completed booking. |
| `GET` | `/users` | Admin | List users (safe projection). |
| `GET` | `/users/lookup` | Public | Look up one user by id/email (safe projection). |
| `PATCH` | `/users/:id/role` | Admin | Change a user's role. |
| `POST` | `/api/webhooks/stripe` | Stripe signature | Stripe webhook; verifies the signature, records the receipt and marks the booking paid. |

Every response uses JSON. Errors follow:

```json
{
  "success": false,
  "message": "Human-readable reason."
}
```

Successful create responses include the new `id` as well as MongoDB's raw
`result`, so both `result.insertedId` and `id` consumers keep working.

## Project structure

```text
.
├── index.js                       # Bootstrap used by Node and Vercel
├── vercel.json                    # Vercel entry (index.js)
├── src/
│   ├── app.js                     # Express app, global middleware, route mounting
│   ├── server.js                  # Local HTTP server + graceful shutdown
│   ├── config/
│   │   ├── env.js                 # Environment variables in one place
│   │   ├── db.js                  # Cached MongoDB client/database helpers
│   │   └── stripe.js              # Lazy Stripe client
│   ├── controllers/
│   │   ├── service.controller.js
│   │   ├── booking.controller.js
│   │   ├── payment.controller.js
│   │   └── user.controller.js
│   ├── middleware/
│   │   ├── auth.middleware.js     # JWT/JWKS verification + role guards
│   │   ├── cors.middleware.js     # CORS_ORIGIN allow-list
│   │   ├── error.middleware.js
│   │   └── request-logger.middleware.js
│   ├── routes/
│   │   ├── index.js
│   │   ├── health.routes.js
│   │   ├── booking/booking.routes.js
│   │   ├── payment/payment.routes.js
│   │   ├── service/service.routes.js
│   │   └── user/user.routes.js
│   ├── scripts/
│   │   └── seed.js                # Idempotent demo data seeder
│   └── utils/
│       ├── ApiError.js
│       ├── asyncHandler.js
│       ├── objectId.js
│       ├── query.js
│       └── validation.js
└── .env.example                   # Placeholder environment template
```

## Scripts

| Script | Description |
| --- | --- |
| `npm start` | Start the API server with Node. |
| `npm run dev` | Start with `node --watch` for local development. |
| `npm run seed` | Seed/refresh demo users, services, bookings and payments. |

## Notes

- Protected routes validate the `Authorization: Bearer <token>` Better Auth JWT
  with `requireAuth`/`requireRole` from `src/middleware/auth.middleware.js`.
  Ownership for customers and technicians is derived from the verified token.
- Public reads (`/service/approved`, `/service/public/:id`, `/users/lookup`,
  `/health`) remain open, as does the Stripe webhook (validated by Stripe's
  signature).
- Service writes use the canonical `technicianEmail` field. Read queries still
  accept the older `TechnicianEmail` and `email` shapes.

## Deployment

The API is deployed on **Vercel** at
**https://handigo-server-by-nadim.vercel.app** (project
`handigo-server-by-nadim`).

- Configure all required environment variables in the Vercel project for
  Production, pointing `BETTER_AUTH_URL` and `CORS_ORIGIN` at the live client
  origin `https://handigo-client-by-nadim.vercel.app`.
- Register the Stripe webhook endpoint as
  `https://handigo-server-by-nadim.vercel.app/api/webhooks/stripe` and store
  its signing secret in `STRIPE_WEBHOOK_SECRET`.
- Ensure the MongoDB Atlas cluster allows connections from Vercel and that the
  database name matches the client's `MONGODB_DB` (`Handigo`).

## Author

Built by **Code Instyle with Nadim**.
