# KrishiHaat — Backend API

Express 5 + TypeScript (ESM) + MongoDB Atlas backend for **KrishiHaat**, a farm-to-home harvest
pre-order platform. Farmers (verified operators) publish upcoming harvest batches with exact kg
capacity and a harvest date; buyers pre-order whole kilograms and pay through SSLCommerz. Stock is
reserved **only after a validated payment**, so the platform never oversells.

## Tech Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 20+ (tested on Node 24), TypeScript ESM (`NodeNext`) |
| Web framework | Express 5 |
| Database | MongoDB Atlas via Mongoose 9 + the native MongoDB driver used by Better Auth |
| Auth | Better Auth 1.7 (email/password + optional Google OAuth) with the JWT plugin (JWKS) |
| Validation | Zod 4 |
| Payments | SSLCommerz hosted checkout (sandbox + live) with server-side `validatorAPI` verification |
| AI | Google Gemini (`@google/genai` REST) called server-side only |
| PDF | PDFKit (owner-only invoices for paid orders) |
| Security | Helmet, CORS allowlist, `cookie-parser`, Morgan, role/verification checks with DB re-reads |

## Features

- **Auth & roles** — Better Auth email/password sign-up/sign-in, optional Google login, JWT access
  tokens verified through remote JWKS. Roles are `user | operator | admin` (default `user`); new
  users are `isVerified: false`. `role` and `isVerified` are `input: false` in Better Auth and can
  only be changed server-side. Every authenticated request re-reads the user from MongoDB so a
  stale JWT can never carry an old role or verification flag.
- **Crops master list** — Admin CRUD (create, update, soft-deactivate, delete only when unused).
  Public `GET /api/crops` hides inactive crops; `?all=true` is admin-only.
- **Harvest batches** — Verified operators only can create/edit/delete batches, using active crops
  and a future harvest date. Owners may edit open batches; `totalKg` cannot drop below already
  sold kg; `minOrderKg <= totalKg`. Batch deletion is blocked when confirmed orders exist.
- **Batch lifecycle** — Status transitions are validated (`open → dispatched | cancelled`,
  `dispatched → delivered`) and propagate to orders (`confirmed → dispatched/delivered`,
  `confirmed → cancelled + refund_pending`).
- **Public discovery** — Server-side search (title + crop name), filters (`category`, `district`,
  `available`, `maxPrice`), sorting, and pagination (max limit enforced). Detail view includes farm
  ratings, reviews (private buyer fields stripped) and viewer review flags.
- **Orders** — Buyers (`user` role) pre-order whole kg. Server validates: verified/active batch,
  future harvest date, `minOrderKg <= quantityKg <= availableKg`, and recomputes `pricePerKg`,
  `subtotal`, `deliveryCharge`, `totalAmount` on the server (client totals are never trusted).
- **SSLCommerz payments** — Creating an order returns a hosted `gatewayUrl`. Callbacks are
  idempotent: a success callback claims the order atomically, calls SSLCommerz `validatorAPI`,
  records a `VALID` (or `FAILED`) payment, decrements stock atomically with a guard against
  negative stock, and marks the order confirmed. Duplicate/concurrent success callbacks never
  double-decrement stock. If stock cannot be reserved (e.g. another order took it first), the
  order is cancelled with `paymentStatus: refund_pending` instead of overselling.
- **Ratings & reviews** — Delivered-order buyers can review once per order (1–5 stars + comment);
  public batch pages show aggregate rating and sanitized reviews.
- **PDF invoices** — Only the buyer who owns a **paid** order can download the generated PDF
  invoice (`GET /api/orders/:id/invoice`).
- **Admin & operator dashboards** — Admin analytics (users, batches, stock offered, validated
  revenue, revenue by crop category, orders per month), user listing with role filter and
  operator verification, batch/payment listings with status filters. Operator stats summarize only
  that operator's own batches and sales, plus per-batch orders and summary.
- **AI (Gemini, server-side only)** —
  - `POST /api/ai/harvest-assistant` (buyers): conversational harvest assistant that receives real
    active-batch context from the database in the system prompt.
  - `POST /api/ai/batch-description` (verified operators): drafts a batch description from crop,
    district, quality notes and keywords; the operator reviews and inserts it into the form.
  - The Gemini API key never leaves the server. If `GEMINI_API_KEY` is missing the endpoint returns
    a clean `503` with a helpful message instead of crashing.

## Project Structure

```
src/
  app.ts                 Express app assembly (helmet, cors, routes, error handler)
  server.ts              Boots DB connections, Better Auth, then listens
  config/
    constants.ts         Roles, categories, statuses, districts
    db.ts                Mongoose connection
  lib/
    auth.ts              Better Auth config + native Mongo database handle
    jwt.ts               JWT plugin / JWKS helpers
  middlewares/
    auth.middleware.ts   verifyToken, verifyUser, verifyOperator, verifyAdmin, verifyVerifiedOperator
    validate.middleware.ts
    error.middleware.ts  ApiError / Zod / Mongo error mapping + 404 handler
  modules/
    auth/                /api/account (profile me)
    crop/                /api/crops
    batch/               /api/batches (+ operator mine, status, orders, reviews)
    order/               /api/orders (create, my, stats, detail, invoice)
    payment/             /api/payments (my, success/fail/cancel callbacks)
    operator/            /api/operator/stats
    admin/               /api/admin (stats, users, verify, batches, payments)
    ai/                  /api/ai (harvest assistant, batch description)
  scripts/seed.ts        Idempotent demo seed
  types/                 Express request augmentation + shared types
  utils/                 HTTP helpers, dates, ObjectId helpers
tests/                   Node test runner integration suites (against a separate test DB)
```

All API responses share the shape:

```json
{ "success": true, "message": "…", "data": { … } }
```

Errors return `{ "success": false, "message": "…" }` with an appropriate HTTP status.

## Getting Started

### 1. Requirements

- Node.js 20+ and npm
- A MongoDB Atlas cluster (or local MongoDB) reachable from your machine
- Optional: SSLCommerz sandbox credentials, a Gemini API key, Google OAuth credentials

### 2. Install

```bash
cd krishihaat-backend
npm install
cp .env.example .env
```

Fill in `.env` (see below). At minimum `MONGODB_URI`, `MONGODB_DB_NAME`, `BETTER_AUTH_URL` and
`BETTER_AUTH_SECRET` (≥ 32 chars) are required — startup fails fast with a clear message if any are
missing.

### 3. Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | no | API port (default `5000`) |
| `NODE_ENV` | no | `development` / `production` |
| `FRONTEND_URL` | yes in prod | Primary allowed CORS origin and Better Auth trusted origin |
| `BACKEND_URL` | yes | Public URL of this API (used for SSLCommerz callback URLs and Better Auth) |
| `EXTRA_TRUSTED_ORIGINS` | no | Comma-separated additional allowed origins (preview deployments) |
| `MONGODB_URI` | yes | MongoDB connection string |
| `MONGODB_DB_NAME` | yes | Database name (e.g. `krishihaat`) |
| `BETTER_AUTH_URL` | yes | Must match the public backend URL (e.g. `http://localhost:5000`) |
| `BETTER_AUTH_SECRET` | yes | ≥ 32 characters; used to sign Better Auth tokens/cookies |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | no | Enables Google social login when both set |
| `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD` | for payments | Sandbox credentials from https://developer.sslcommerz.com |
| `SSLCOMMERZ_IS_SANDBOX` | no | `true` for sandbox, `false` for live |
| `GEMINI_API_KEY` | for AI | Server-side Gemini key (never expose to frontend) |
| `GEMINI_MODEL` | no | Defaults to `gemini-3.5-flash-lite` |
| `SEED_*` | no | Demo account emails/passwords used by `npm run seed` (defaults in `.env.example`) |

> Without SSLCommerz credentials, `POST /api/orders` returns a clear `503` explaining payments are
> not configured. Without `GEMINI_API_KEY`, AI endpoints return `503`. Without Google credentials,
> the Google button is hidden on the frontend.

### 4. Seed demo data

```bash
npm run seed
```

Seeds 20 crops, verified/pending operators, 16 harvest batches (including sold-out, dispatched,
delivered and open batches), buyers, paid/failed payments and orders with reviews. Safe to re-run
(idempotent by email/title).

Demo accounts (override via `SEED_*` env vars before seeding):

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| Admin | `admin@krishihaat.test` | `Admin123` | Full admin dashboard |
| Operator (verified) | `operator@krishihaat.test` | `Operator123` | Padma Fresh Agro, Rajshahi |
| Operator (verified) | `farmer@krishihaat.test` | `Operator123` | Sylhet Green Valley |
| Operator (unverified) | `newfarm@krishihaat.test` | `Operator123` | Pending admin verification |
| Buyer | `buyer@krishihaat.test` | `Buyer123` | Has orders/payments/reviews |
| Buyer | `buyer2@krishihaat.test` | `Buyer123` | Secondary buyer |

### 5. Run

```bash
npm run dev        # tsx watch src/server.ts (http://localhost:5000)
npm run build      # tsc -> dist/
npm run start      # node dist/server.js
npm run seed       # tsx src/scripts/seed.ts
npm test           # integration suites (sequentially, against test DB)
```

> `dotenv.config()` reads `.env` from the process working directory, so run commands from
> `krishihaat-backend/`.

## API Overview

Better Auth is mounted at `/api/auth/*` (sign-up, sign-in, token, JWKS, OAuth). Application routes:

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | public | Health check |
| `GET` | `/api/account/me` | authenticated | Current profile (fresh from DB) |
| `PATCH` | `/api/account/me` | authenticated | Update safe profile fields (name, phone, district, address, image, farmName for operators) |
| `GET` | `/api/crops` | public | Active crops (`?all=true` admin-only includes inactive) |
| `GET` | `/api/crops/:id` | public | Crop detail |
| `POST` | `/api/crops` | admin | Create crop |
| `PATCH` | `/api/crops/:id` | admin | Update crop / toggle active |
| `DELETE` | `/api/crops/:id` | admin | Delete crop (blocked when used by batches) |
| `GET` | `/api/batches` | public | Search/filter/sort/paginate open batches |
| `GET` | `/api/batches/:id` | public (optional auth) | Batch detail, reviews, farm rating, viewer flags |
| `POST` | `/api/batches` | verified operator | Create harvest batch |
| `PATCH` | `/api/batches/:id` | verified operator (owner, open) | Edit batch |
| `DELETE` | `/api/batches/:id` | verified operator (owner) | Delete batch (blocked with confirmed orders) |
| `PATCH` | `/api/batches/:id/status` | verified operator (owner) | Transition status; propagates to orders |
| `GET` | `/api/batches/operator/mine` | operator | Own batches |
| `GET` | `/api/batches/:id/orders` | operator (owner) | Orders + summary for a batch |
| `POST` | `/api/batches/:id/reviews` | buyer | Review a delivered order (one per order) |
| `POST` | `/api/orders` | buyer | Create pre-order and return SSLCommerz `gatewayUrl` |
| `GET` | `/api/orders/my` | buyer | Own orders (`?status=`) |
| `GET` | `/api/orders/my/stats` | buyer | Buyer dashboard stats |
| `GET` | `/api/orders/:id` | owner / admin | Order detail |
| `GET` | `/api/orders/:id/invoice` | owning buyer (paid only) | PDF invoice download |
| `GET` | `/api/payments/my` | buyer | Own payment records |
| `POST` | `/api/payments/success` | SSLCommerz callback | Validate + confirm idempotently |
| `POST` | `/api/payments/fail` | SSLCommerz callback | Record failed payment |
| `POST` | `/api/payments/cancel` | SSLCommerz callback | Record cancelled payment |
| `GET` | `/api/operator/stats` | operator | Own batch/sales stats |
| `GET` | `/api/admin/stats` | admin | Platform analytics |
| `GET` | `/api/admin/users` | admin | Users (`?role=user\|operator\|admin`) |
| `PATCH` | `/api/admin/users/:id/verify` | admin | Set operator `isVerified` |
| `GET` | `/api/admin/batches` | admin | All batches (`?status=`) |
| `GET` | `/api/admin/payments` | admin | Payment records (`?status=VALID\|FAILED\|CANCELLED`) + total valid revenue |
| `POST` | `/api/ai/harvest-assistant` | buyer | Gemini assistant with live batch context |
| `POST` | `/api/ai/batch-description` | verified operator | Gemini batch description writer |

### Payment flow (SSLCommerz)

1. `POST /api/orders` validates everything and creates a `pending`/`unpaid` order with a generated
   `tranId`, then initiates an SSLCommerz session and returns `gatewayUrl`.
2. Buyer is redirected to SSLCommerz; on completion SSLCommerz redirects to the frontend
   `/payment/{success,fail,cancel}` pages **and** posts to the backend callback endpoints.
3. On `/success` the backend:
   - looks up the order by `tran_id`,
   - calls SSLCommerz `validatorAPI` with `val_id` (must report `VALID`/`VALIDATED`),
   - records a `Payment` document (`VALID` or `FAILED`),
   - atomically claims the order (`pending|failed` & `unpaid` → `confirmed` & `paid`),
   - atomically decrements `availableKg` only if enough stock remains; on failure it marks the
     order `cancelled` with `paymentStatus: "refund_pending"` (no overselling),
   - marks the batch `sold_out` when stock reaches 0,
   - redirects the browser to the frontend success page with status query params.
4. Repeated or concurrent callbacks are idempotent: the atomic claim ensures only one request can
   confirm/decrement; later requests simply redirect with the current state.

## Database Collections

Five application collections are used:

- `user` — Better Auth users (+ `role`, `isVerified`, `phone`, `district`, `address`, `farmName`)
- `crops` — crop master list
- `batches` — harvest batches with stock, price, harvest date, status
- `orders` — buyer pre-orders with server-calculated totals and statuses
- `payments` — SSLCommerz payment records (`VALID`, `FAILED`, `CANCELLED`)

Better Auth also maintains its own internal session/account/verification collections.

## Tests

Integration tests run against a real MongoDB test database (default `<MONGODB_DB_NAME>_test`, or set
`TEST_MONGODB_DB_NAME`), using Node's built-in test runner with `tsx`:

```bash
npm test
```

Suites cover: auth/roles/profile guards, crop CRUD + batch creation/lifecycle rules, public
discovery (search/filter/sort/pagination/detail), orders + payment callbacks + idempotency +
overselling protection, ratings/reviews + PDF invoices, admin analytics + operator stats +
verification + AI endpoints (Gemini fetch stubbed). Tests run sequentially (`--test-concurrency=1`)
because they share and reset the test database.

> Atlas network latency means a full run can take several minutes. Tests stub outbound SSLCommerz
> and Gemini HTTP calls, so no real payment or AI credentials are needed for the test suite.

## Deployment Notes

- Deploy as a standard Node service (Render, Railway, Fly.io, a VPS, etc.) with build command
  `npm run build` and start command `npm run start`.
- Set all required environment variables in the host's dashboard. Use `SSLCOMMERZ_IS_SANDBOX=false`
  and live store credentials for production payments.
- Set `BETTER_AUTH_URL` and `BACKEND_URL` to the public HTTPS API URL, and `FRONTEND_URL` to the
  public frontend origin (plus any preview origins in `EXTRA_TRUSTED_ORIGINS`).
- In production Better Auth uses secure cookies (`SameSite=None; Secure`), so both frontend and
  backend must be served over HTTPS.
- Configure SSLCommerz IPN/ callback URLs if required by your merchant account; the API exposes
  `POST /api/payments/{success,fail,cancel}` for redirects/IPN.
- Ensure MongoDB Atlas allows connections from your hosting provider (Network Access).

Deployment URLs (to be filled after deploying):

- Backend API: `_<your-deployed-api-url>_`
- Frontend: `_<your-deployed-frontend-url>_`

## npm Packages (main)

**Runtime:** `express`, `mongoose`, `mongodb`, `better-auth`, `jose`, `zod`, `bcryptjs`,
`cookie-parser`, `cors`, `helmet`, `morgan`, `dotenv`, `pdfkit`, `jsonwebtoken`.

**Dev:** `typescript`, `tsx`, `@types/*`.

## License

ISC (assignment project).
