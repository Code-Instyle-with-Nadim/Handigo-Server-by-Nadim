# HandiGo API

Express 5 + MongoDB backend for the HandiGo client. The API keeps the original
public paths (`/service`, `/bookings`, `/payments`) so existing front-end code
does not need to change.

## Project structure

```text
.
├── index.js                     # Bootstrap used by Node and Vercel
├── src/
│   ├── app.js                   # Express app, global middleware, route mounting
│   ├── server.js                # Local HTTP server + graceful shutdown
│   ├── config/
│   │   ├── env.js               # Environment variables in one place
│   │   ├── db.js                # Cached MongoDB client/database helpers
│   │   └── stripe.js            # Lazy Stripe client
│   ├── controllers/
│   │   ├── service.controller.js
│   │   ├── booking.controller.js
│   │   └── payment.controller.js
│   ├── middleware/
│   │   ├── cors.middleware.js
│   │   ├── error.middleware.js
│   │   └── request-logger.middleware.js
│   ├── routes/
│   │   ├── index.js
│   │   ├── health.routes.js
│   │   ├── booking/
│   │   │   └── booking.routes.js
│   │   ├── payment/
│   │   │   └── payment.routes.js
│   │   └── service/
│   │       └── service.routes.js
│   └── utils/
│       ├── ApiError.js
│       ├── asyncHandler.js
│       ├── objectId.js
│       ├── query.js
│       └── validation.js
└── vercel.json                  # Vercel entry (index.js)
```

## Getting started

```bash
npm install
cp .env.example .env
npm run dev
```

The API runs on `http://localhost:5000` by default. `npm start` runs it without
the watcher.

### Demo seed data

`npm run seed` creates (or refreshes) demo data tagged with
`seedSource: "handigo-seed"`:

- Admin, 3 customers and 3 technicians (password for all demo accounts:
  `SeedUser123`; emails are printed by the script and documented below).
- 20 services across all 7 categories: 17 approved and available, 2 pending
  for the admin review queue and 1 rejected.
- 15 bookings covering every status (`requested`, `accepted`, `in-progress`,
  `completed`, `rejected`, `cancelled`), including paid, unpaid and payment
  history rows spread over the last few months.

The script is safe to run repeatedly. It never deletes real data: seeded
records are removed and recreated by `seedSource`, and seeded users are
upserted by email. Only run it against development or demo databases.

Demo accounts created by the script (password for all: `SeedUser123`):

- Admin: `seed.admin@handigo.test`
- Customers: `seed.customer@handigo.test`, `seed.customer2@handigo.test`,
  `seed.customer3@handigo.test`
- Technicians: `seed.tech1@handigo.test`, `seed.tech2@handigo.test`,
  `seed.tech3@handigo.test`

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_CONNECT_URI` | Yes | MongoDB connection string (`MONGODB_URI` also works). |
| `MONGODB_DB` | No | Database name. Defaults to `Handigo`. |
| `PORT` | No | Local port. Defaults to `5000`. |
| `BETTER_AUTH_URL` | For auth | Next.js client base URL (for example `http://localhost:3000`). Used as the JWT issuer/audience and to fetch `{BETTER_AUTH_URL}/api/auth/jwks`. |
| `BETTER_AUTH_JWKS_URL` | No | Override for the JWKS URL. Defaults to `{BETTER_AUTH_URL}/api/auth/jwks`. |
| `STRIPE_SECRET_KEY` | For payments | Stripe secret key used to create Checkout Sessions. |
| `STRIPE_WEBHOOK_SECRET` | For payments | Signing secret for the `POST /api/webhooks/stripe` endpoint. |
| `CORS_ORIGIN` | No | Comma-separated browser origins. Open by default. |

## Authentication

Protected routes expect the Better Auth JWT issued by the Next.js client:

```http
Authorization: Bearer <token>
```

`src/middleware/auth.middleware.js` verifies the signature against the client's
JWKS, checks the issuer/audience (`BETTER_AUTH_URL`), and attaches
`req.user = { id, email, name, image, role }`. Ownership is always taken from
this verified user, not from request body fields.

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

## Notes

- Protected routes validate the `Authorization: Bearer <token>` Better Auth JWT
  with `requireAuth`/`requireRole` from `src/middleware/auth.middleware.js`.
  Ownership for customers and technicians is derived from the verified token.
- Public reads (`/service/approved`, `/service/public/:id`, `/users/lookup`,
  health) remain open, as does the Stripe webhook (validated by Stripe's
  signature).
- Service writes use the canonical `technicianEmail` field. Read queries still
  accept the older `TechnicianEmail` and `email` shapes.
