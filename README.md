# Pizzonic Server — REST API, Auth & Payments Backend

**pizzonic-server** is the backend API server powering the **Pizzonic** pizza ordering and multi-vendor marketplace. It exposes typed REST endpoints for menus, categories, vendor applications, orders, admin moderation, ImgBB media uploads, Stripe Checkout & webhooks, and **Better Auth** authentication (sessions, Google OAuth, and EdDSA JWT issuance/verification).

- **Live API Deployment:** `https://pizzonic-server.vercel.app`
- **Companion Frontend (`Pizzonic`):** `https://pizzonic.vercel.app`

---

## How `pizzonic-server` & `Pizzonic` Work Together

`pizzonic-server` runs independently on port `8000` locally (or its own Vercel deployment in production) and connects to MongoDB Atlas, Stripe, and ImgBB.

```text
Pizzonic (Next.js Frontend · Port 3000 / Vercel)
   │  Session Cookies + Authorization: Bearer <EdDSA JWT>
   ▼
pizzonic-server (Port 8000 / Vercel)
   ├── src/proxy.ts                  ──► CORS & preflight checks against CLIENT_ORIGINS
   ├── /api/auth/[...all]            ──► Better Auth (Email/Password, Google OAuth, Admin, Bearer, JWT/JWKS)
   ├── src/lib/auth-guard.ts         ──► requireRole / requireAdmin / requireVendorOrAdmin
   ├── src/lib/* & src/app/api/*     ──► Zod validation, Mongoose models, ownership checks
   ├── Stripe SDK + Webhook          ──► Order checkout, Vendor Premium subscriptions, Transaction ledger
   └── ImgBB Upload Proxy            ──► Multipart upload to ImgBB without exposing IMGBB_API_KEY
```

---

## Top 5 Core Functions

1. **Authentication, Password Rules, Role Security & JWT Middleware**
   - Powered by **Better Auth** (`better-auth` + `@better-auth/mongo-adapter`) with `admin`, `bearer`, and `jwt` (15-minute EdDSA JWTs + `/api/auth/jwks`) plugins plus Google OAuth.
   - `hooks.before` and `databaseHooks.user.create.before` enforce password rules (`>= 6` chars, 1 uppercase, 1 lowercase), block public `"admin"` sign-ups (`403`), allow only `"customer"` or `"vendor"` on registration, and keep `role` immutable during `/update-user` calls.
   - `requireRole()` verifies either `Authorization: Bearer <jwt>` or the Better Auth session cookie and always checks live MongoDB `banned` and `role` status (`401` / `403`).

2. **Multi-Vendor Menu Management, Moderation & Advanced Querying**
   - Vendors manage menu items in the `menuItems` collection (`pending`, `approved`, `rejected`) subject to plan limits (Free: max 3 non-rejected items; Premium: unlimited).
   - Admins review submissions, approve or reject with feedback, toggle availability, or delete items.
   - Public `GET /api/pizzas` strictly exposes only `approved` and available items, enriching results with restaurant metadata and Premium status.

3. **Order Lifecycle, Ownership Enforcement & Duplicate Prevention**
   - `prepareOrderDraft()` (`src/lib/order-draft.ts`) computes totals strictly from live database menu prices (preventing client price tampering), prevents vendors from ordering their own items (`403`), and prevents duplicate active orders (`pending`, `accepted`, `preparing`, `out_for_delivery`) for the same customer, item, and delivery day (`409`).
   - Enforces strict role state transitions (`pending` → `accepted` → `preparing` → `out_for_delivery` → `delivered`, or customer `cancel` / vendor `reject`).

4. **Stripe Checkout & Verified Webhook Billing**
   - Supports both pizza order Checkout Sessions (`POST /api/stripe/checkout/order`) and Vendor Premium recurring subscriptions (`POST /api/stripe/checkout/subscription`).
   - `POST /api/stripe/webhook` verifies `stripe-signature` against raw request payloads for `checkout.session.completed`, `checkout.session.async_payment_failed`, and `customer.subscription.deleted`.
   - Records immutable payment history in the `transactions` collection (`GET /api/admin/transactions` is read-only; admins cannot edit or forge payment statuses).

5. **ImgBB Media Upload Proxy & Vendor Onboarding**
   - `POST /api/uploads` validates authenticated Vendor/Customer/Admin requests and file size/type before uploading to ImgBB server-side, keeping `IMGBB_API_KEY` private.
   - Customers can also apply for vendor status (`POST /api/vendor-applications`), which Admins approve or reject atomically alongside `VendorProfile` provisioning.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Runtime & Framework** | Next.js `16.5.1` (App Router API + React Compiler), TypeScript `5`, Node.js `20+` |
| **Database & ODM** | MongoDB Atlas (`mongodb` `^7.10.0`), Mongoose `^9.13.4` |
| **Authentication & Security** | `better-auth` `^1.7.30`, `@better-auth/mongo-adapter`, EdDSA JWT & JWKS, Zod `^4.6.7` |
| **Payments** | `stripe` `^23.3.0` (Checkout Sessions + Webhook signature verification) |
| **Media Hosting** | ImgBB REST API (server-side proxy) |
| **Tooling** | ESLint `10` (`eslint-config-next`), `tsx` `^4.23.15` |

---

## API Endpoints Overview

| Area | Endpoints |
| :--- | :--- |
| **Auth** | `GET/POST /api/auth/[...all]` (Better Auth sign-up, sign-in, Google OAuth, `/token`, `/jwks`, session management) |
| **Catalogue** | `GET/POST /api/pizzas`, `GET/PATCH/DELETE /api/pizzas/[id]`, `GET /api/pizzas/locations`, `GET/POST /api/categories`, `PATCH/DELETE /api/categories/[id]` |
| **Orders** | `GET/POST /api/orders`, `GET/PATCH /api/orders/[id]` |
| **Stripe** | `POST /api/stripe/checkout/order`, `POST /api/stripe/checkout/subscription`, `POST /api/stripe/verify`, `POST /api/stripe/webhook` |
| **Vendor** | `GET/PATCH /api/vendor/profile`, `POST /api/vendor/subscription`, `GET/POST /api/vendor-applications`, `PATCH /api/vendor-applications/[id]` |
| **Admin** | `GET /api/admin/users`, `PATCH /api/admin/users/[id]`, `GET /api/admin/transactions` |
| **System & Media** | `POST /api/uploads`, `GET /api/health` |

---

## MongoDB Collections

- **Better Auth collections** (`user`, `session`, `account`, `verification`, `jwks`)
- **`menuItems`** (`Pizza` model — vendorId, categoryId, name, slug, price, location, images, status, isAvailable)
- **`categories`** (`Category` model — seeded categories with slug & sortOrder)
- **`orders`** (`Order` model — userId, vendorId, items snapshot, deliveryDate, status, paymentStatus, history, indexed by `{ userId, deliveryDate, status }`)
- **`vendorProfiles`** & **`vendorApplications`** (restaurant branding, subscription `free`/`premium` plan, Stripe IDs)
- **`transactions`** (`Transaction` model — immutable Stripe Checkout payment records indexed by `stripeSessionId`)

---

## Challenge Implementation Notes

### 1. Query Parameters (`GET /api/pizzas`)
Validated with `pizzaListQuerySchema` (`src/lib/validators.ts`):
- `search`: Case-insensitive regex match across `name` and `description` (with `escapeRegex()` sanitization).
- `category`: Matches category ObjectId or slug.
- `location`: Case-insensitive exact city/area filter.
- `sort`: `newest` (default `name: 1`), `price_asc` (`price: 1, name: 1`), or `price_desc` (`price: -1, name: 1`).
- `featured`: `true` restricts to `approved` & available items belonging to vendors on the `premium` plan.
- `mine` / `status` / `available`: Scoped by session role so unauthenticated and non-admin callers can only read `approved`, available items.
- `page` & `limit`: Server-side pagination returning `{ data, meta: { page, limit, total, pages } }`.

### 2. JWT & Role Middleware Flow (`src/proxy.ts` + `src/lib/auth-guard.ts`)
1. `src/proxy.ts` handles `/api/:path*` CORS headers (`Access-Control-Allow-Credentials: true`, `Authorization` header allowed) and `OPTIONS` preflights against `CLIENT_ORIGINS`.
2. Protected route handlers invoke `requireRole(request, allowedRoles)`.
3. If an `Authorization: Bearer <token>` header is present, `resolveJwtUser()` verifies the token via `auth.api.verifyJWT({ body: { token } })` against Better Auth's JWKS and loads the live user document from MongoDB; otherwise it falls back to Better Auth session cookie validation (`auth.api.getSession`).
4. Missing/invalid credentials return `401`, banned users or insufficient roles return `403`, and resource routes verify document ownership (`vendorId` / `userId`) before mutations.

---

## Local Setup

### Prerequisites
- Node.js `20+`
- MongoDB Atlas connection string

### Installation & Run
```bash
npm install
cp .env.example .env.local
# Fill MONGODB_URI and BETTER_AUTH_SECRET in .env.local
npm run seed
npm run dev
```

Server starts on [http://localhost:8000](http://localhost:8000).

### Helpful Scripts
- `npm run dev` — Start development server on port `8000`
- `npm run build` — Build production output (validates `src/lib/env.ts`)
- `npm run seed` — Seed categories and house menu items
- `npm run make-admin -- <email>` — Promote an existing user to `admin`
- `npm run lint` / `npm run typecheck` — Lint and TypeScript checks
