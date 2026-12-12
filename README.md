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

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_CONNECT_URI` | Yes | MongoDB connection string (`MONGODB_URI` also works). |
| `MONGODB_DB` | No | Database name. Defaults to `Handigo`. |
| `PORT` | No | Local port. Defaults to `5000`. |
| `STRIPE_SECRET_KEY` | For payments | Stripe secret key used by the verification endpoint. |
| `CORS_ORIGIN` | No | Comma-separated browser origins. Open by default. |

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | API status message. |
| `GET` | `/health` | Lightweight health check. |
| `GET` | `/service` | List services. Supports `category`, `serviceMode`, `search`, `technicianEmail`, `approvalStatus`, `isAvailable`. |
| `GET` | `/service/:email` | List services owned by a technician email. |
| `POST` | `/service` | Create a service in `pending` approval state. |
| `PATCH` | `/service/:id` | Update a service. |
| `DELETE` | `/service/:id` | Delete a service. |
| `GET` | `/bookings` | List bookings, newest first. |
| `POST` | `/bookings` | Create a booking. |
| `POST` | `/payments/checkout-verify` | Retrieve a Stripe Checkout Session. |
| `POST` | `/payments/checkout-veryfy` | Legacy alias for the misspelled original path. |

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

- `req.user` is used when present, but this API does not include an auth
  middleware yet. Technician ownership is taken from the request body as a
  fallback. Add JWT/session verification in `src/middleware/` before exposing
  write endpoints publicly.
- The Next.js client may read MongoDB directly for customer-scoped lists; this
  API is the canonical write path for services and the fallback write path for
  bookings.
- Service writes use the canonical `technicianEmail` field. Read queries still
  accept the older `TechnicianEmail` and `email` shapes.
