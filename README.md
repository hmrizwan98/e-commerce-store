# Webriiz — Next.js 14 eCommerce Storefront + Admin Panel

This repo is a Next.js 14 (App Router) storefront that has been migrated from
a fully hardcoded demo (the "Ciseco" template) to a dynamic, Firebase-powered
eCommerce platform with a Shopify-style Admin Panel — while keeping the
original design and UX unchanged. The migration is delivered in phases;
**Phases 1 and 2 (storefront dynamism + full Admin Panel) are complete**. See
[Migration Status](#migration-status) for what's done and what's next.

## Getting Started

```bash
npm install
cp .env.example .env.local   # then fill in your Firebase credentials, see below
npm run seed                 # populates Firestore + sample data (see below)
npm run set-admin -- you@example.com   # grants admin access to a Firebase Auth user
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the storefront, or
[http://localhost:3000/admin](http://localhost:3000/admin/login) for the
Admin Panel.

Until `.env.local` is filled in with real Firebase credentials, every page
that reads from Firestore will error at request time — this is expected.
Complete the [Firebase Setup Guide](#firebase-setup-guide) below first.

## Migration Status

| Phase | Scope | Status |
|---|---|---|
| 1 | Firebase project wiring, canonical types, repository layer, security rules, seed script, home page/nav proven end-to-end on Firestore | **Done** |
| 2 | Dynamic `/product/[slug]`, real filters/search/pagination, full Admin Panel (auth, products/categories/brands/menus/homepage/reviews/orders/customers/inventory/settings) | **Done** |
| 3 | Wire the Admin's Homepage Builder sections into the storefront's actual rendering pipeline; brand slider/newsletter storefront sections | Planned |
| 4 | Real cart → checkout → order creation (Server Actions, stock decrement, guest/customer flow); discount-code UI removed (no coupon system) | Planned |
| 5 | Customer accounts/auth, real payment-proof upload flow, shipping-cost calculation at checkout, customer-submitted reviews | Planned |
| 6 | SEO metadata/sitemap, full security-rules test suite, performance pass | Planned |

There is intentionally **no coupon/discount system** anywhere in this
project (schema, admin panel, or checkout UI) — this was explicitly descoped.

Firebase Storage is currently **disabled** (see [Image Uploads](#image-uploads-storage-disabled)
below) — every image field still works, just with placeholder URLs until
you're on a Blaze-plan project and flip one environment variable.

## Architecture

- **Reads** (storefront pages) go through a **repository layer**
  (`src/lib/firebase/repositories/*.ts`) using the **Firebase Admin SDK**
  from Next.js Server Components — no client-side Firestore round-trip, no
  security-rule evaluation needed for reads.
- **Writes** (the Admin Panel) go through Next.js **Server Actions**
  (colocated per feature, e.g. `src/app/(admin)/admin/(protected)/products/actions.ts`),
  which call `requireAdmin()` first, write via the Admin SDK, then
  `revalidatePath()` so the storefront reflects the change immediately.
- **Firestore Security Rules** (`firestore.rules`) are the authoritative
  access boundary regardless of app code — every collection is explicitly
  public-read/admin-write or admin-only, with a deny-by-default catch-all.
- **Admin auth**: Firebase Auth + a custom `role: admin` claim, exchanged for
  an httpOnly session cookie (`src/app/api/admin/session/route.ts`), checked
  server-side by `src/app/(admin)/admin/(protected)/layout.tsx` on every
  request (not just client-side).
- Storefront navigation (header/footer menus) and product filters are
  fetched/updated **client-side** via the Firebase client SDK and URL search
  params respectively, since those component trees are deeply client-rendered
  already.
- **Redux Toolkit** is kept only for genuinely client-side state (cart/UI
  toggles, once Phase 4 lands). No server data flows through Redux.

### Key folders

```
src/lib/firebase/
  client.ts                 # lazy client SDK getters (getFirebaseAuth/Db/Storage)
  admin.ts                  # lazy Admin SDK getters + serverTimestamp/arrayUnion helpers
  admin-auth.ts              # session cookie create/verify + isAdminClaim
  require-admin.ts           # requireAdmin() guard called by every admin Server Action
  repositories/               # typed Admin-SDK read functions, one file per collection
  client-data/menus.ts        # client-SDK menu fetch (header/footer nav)
  adapters.ts                 # maps Firestore Category/Banner into legacy component shapes
src/lib/filters/              # URL-searchParams filter state (constants, parsing, hook)
src/lib/images/                # Storage-disabled-safe upload service (see below)
src/types/                    # canonical Product, Category, Brand, Banner, NavItem,
                               # Review, Order, Customer, HomepageSection, SiteSettings
src/app/(admin)/admin/         # Admin Panel (see below)
scripts/seed.ts                 # migrates old hardcoded demo data into Firestore
scripts/set-admin-claim.ts       # grants the admin custom claim to a Firebase Auth user
firestore.rules, storage.rules, firebase.json, .firebaserc, firestore.indexes.json
```

## Firestore Schema

- **`products/{id}`** — `name, slug, description, shortDescription, sku,
  barcode, brandId, categoryIds[], tags[], images[], videoUrl, status
  ('draft'|'active'|'archived'), badge, price, compareAtPrice, stock,
  trackInventory, lowStockThreshold, attributes[], hasVariants, rating,
  numberOfReviews, isFeatured, isNewArrival, isBestSeller, isOnSale,
  relatedProductIds[], seoTitle, seoDescription, colorFacets[], sizeFacets[],
  nameLower, isDeleted, deletedAt`.
  - `attributes: {id, name, type:'color'|'text'|'image', values}[]` — how
    admins define **unlimited custom attribute types** (Color, Size,
    Material, anything).
  - `colorFacets`/`sizeFacets`/`nameLower` are **server-computed only**
    (recomputed in the product Server Action from `attributes`/`name` on
    every save) — used for storefront filtering/search, never client-submitted.
  - **`products/{id}/variants/{variantId}`** (subcollection): `productId,
    attributeSelections: {[name]: value}, sku, price, compareAtPrice, image,
    stock, isDefault, order`.
- **`categories/{id}`** — `name, slug, description, image, icon, parentId,
  order, isActive, showInNav, showOnHomepage, isDeleted, deletedAt`.
- **`brands/{id}`** — `name, slug, logo, banner, description, isActive, order,
  isDeleted, deletedAt`.
- **`menus/{id}`** (`header` | `footer`) — `items: NavItem[]` (recursive tree:
  `{id, name, href, type?, isNew?, children?}`).
- **`banners/{id}`** — hero/promo banners: `title, subtitle, ctaText, ctaHref,
  imageDesktop, imageMobile, placement, order, startDate, endDate, isActive`.
- **`homepageSections/{id}`** — homepage builder entries: `type, title, order,
  isActive, config: {heading?, subHeading?, categoryIds?, productIds?,
  bannerIds?, limit?}`. Admin-manageable today; not yet wired into the
  storefront's actual render pipeline (Phase 3).
- **`reviews/{id}`** — `productId, userId?, userName, userAvatar?, rating,
  title?, comment, isVerifiedPurchase, status:'pending'|'approved'|'rejected'`.
  Approving/rejecting/deleting recomputes the product's denormalized
  `rating`/`numberOfReviews`.
- **`orders/{id}`** — `orderNumber, userId?, guestEmail?, items[], subtotal,
  shippingCost, total, shippingAddress, paymentMethod:'cod'|'bank_transfer'|
  'jazzcash', paymentStatus, paymentProofUrl?, trackingNumber?, orderStatus,
  statusHistory[]`. Admin-only until Phase 4 adds real checkout.
- **`users/{uid}`** — customer records: `email, displayName, phone, role:
  'customer'|'admin', totalSpend, orderCount`, + `addresses` subcollection.
- **`siteSettings/{general|shipping|payments|email}`** — singleton docs for
  store info/currency/tax, shipping rates, payment method config
  (COD/bank transfer/JazzCash), and outgoing email sender info.

## Admin Panel

Sign in at `/admin/login` (see [bootstrapping the first admin](#3-bootstrap-your-first-admin-user)
below). Everything is server-guarded (`src/app/(admin)/admin/(protected)/layout.tsx`)
— visiting any `/admin/*` URL without a valid admin session redirects to login.

| Module | Path | Capabilities |
|---|---|---|
| Dashboard | `/admin` | Live counts (products/categories/brands/customers/orders/revenue), low-stock list |
| Products | `/admin/products` | Full CRUD, draft/active/archived, variants + dynamic attributes, images, SEO, tags, related products, featured/new-arrival/best-seller/on-sale flags, soft delete + Trash/restore, search + status filter + pagination |
| Categories | `/admin/categories` | Full CRUD, parent/child, sort order, enable/disable, soft delete + Trash/restore |
| Brands | `/admin/brands` | Full CRUD, soft delete + Trash/restore |
| Inventory | `/admin/inventory` | Stock levels across all tracked products, low-stock flagging, inline stock edit |
| Menus | `/admin/menus` | Header + footer nav editor — unlimited items/levels, dropdown/mega-menu type, reorder (↑↓), only saved items appear on the storefront |
| Homepage | `/admin/homepage` | Add/reorder/toggle homepage sections (hero, featured categories/products, new arrivals, best sellers, on sale, collections, promo, testimonials, newsletter, blog) with per-section heading/sub-heading/limit config |
| Reviews | `/admin/reviews` | Approve / reject / delete, filter by status |
| Orders | `/admin/orders` | List + filter by status, detail view, order/payment status update, tracking number, print invoice |
| Customers | `/admin/customers` | List, detail view with saved addresses + order history |
| Settings | `/admin/settings` | Store info, currency, tax rate, shipping rates, payment methods (COD/bank transfer/JazzCash) + instructions, email sender info |

### Bootstrapping the first admin user

1. Create a user via the storefront's `/signup` page (or the Firebase Console → Authentication → Add user).
2. Run `npm run set-admin -- their-email@example.com` — this grants the `role: admin` custom claim via the Admin SDK.
3. Sign in at `/admin/login` with that account.

Admin write Server Actions call `requireAdmin()` (verifies the session
cookie + claim server-side) as defense-in-depth on top of the layout guard
and `firestore.rules`' `isAdmin()` check — three independent layers, not one.

### Image uploads (Storage disabled)

Firebase Storage requires the Blaze (pay-as-you-go) plan for new projects.
While `FIREBASE_STORAGE_ENABLED` is unset/`false` (the default), every
upload control in the Admin Panel (`src/components/admin/ImageUploader.tsx`)
still renders and functions — clicking "Upload image" returns a placeholder
URL instead of calling Storage, and there's also a "paste an image URL"
fallback for testing with distinct images meanwhile.

The whole upload path is centralized in `src/lib/images/`:
- `config.ts` — the `STORAGE_ENABLED` flag + placeholder URL, read from env.
- `upload-service.ts` — the one function (`uploadImageFile`) that decides
  whether to call Storage or return the placeholder.
- `actions.ts` — the Server Action every `ImageUploader` calls.

**To enable real uploads later**: set `FIREBASE_STORAGE_ENABLED=true` in
`.env.local` (once your project is on the Blaze plan). No Firestore schema
change, no Admin UI change, no component redesign — every product/category/
brand/banner doc already stores plain image URL strings; only
`upload-service.ts`'s internal behavior changes.

## Firebase Setup Guide

### 1. Create a Firebase project

1. Go to the [Firebase Console](https://console.firebase.google.com/) → **Add project** → follow the prompts (Google Analytics is optional).
2. **Build → Authentication → Get started** → enable the **Email/Password** sign-in provider (used by both `/signup` and `/admin/login`).
3. **Build → Firestore Database → Create database** → start in **production mode** (the rules in this repo already lock it down) → pick a region close to your users.
4. **Build → Storage → Get started** — optional for now; see [Image Uploads](#image-uploads-storage-disabled). Storage requires the Blaze plan to actually provision on new projects.

### 2. Get your web app config (client SDK)

1. Project settings (gear icon) → **General** → under "Your apps", click the **Web** icon (`</>`) to register a web app.
2. Copy the `firebaseConfig` values into `.env.local`'s `NEXT_PUBLIC_FIREBASE_*` variables (see `.env.example`).

### 3. Get a service account key (Admin SDK)

1. Project settings → **Service accounts** → **Generate new private key** → downloads a JSON file.
2. From that JSON, copy `project_id` → `FIREBASE_PROJECT_ID`, `client_email` → `FIREBASE_CLIENT_EMAIL`, and `private_key` → `FIREBASE_PRIVATE_KEY` in `.env.local`. Keep the `\n` sequences in the private key literal (paste it inside quotes as one line) — `src/lib/firebase/admin.ts` un-escapes them at runtime.
3. **Never commit this key or `.env.local`** — covered by `.gitignore`'s `.env*.local` rule. If a real key is ever pasted into `.env.example` or any other tracked file by mistake, treat it as compromised and rotate it immediately from the same Service accounts page.

### 4. Deploy security rules and indexes

```bash
npm install -g firebase-tools   # if you don't have it yet
firebase login
# Edit .firebaserc and replace REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID with your project id
firebase deploy --only firestore:rules,firestore:indexes,storage
```

### 5. Seed initial data

```bash
npm run seed
```

Populates `products` (+ variants + reviews), `categories`, `brands`,
`menus/header`, `menus/footer`, `banners`, and a couple of illustrative
sample `users`/`orders` records (so the Admin Panel's Orders/Customers pages
aren't empty before real checkout exists — safe to delete from the Firestore
console once real data starts flowing). Image fields use placeholder URLs
unless `FIREBASE_STORAGE_ENABLED=true`.

### 6. Bootstrap an admin user and run the app

```bash
npm run set-admin -- you@example.com   # after creating that user via /signup or the Firebase console
npm run dev
```

Load `http://localhost:3000` for the storefront and
`http://localhost:3000/admin/login` for the Admin Panel.

## Environment Variables

See `.env.example` for the full list.

| Variable | Notes |
|---|---|
| `NEXT_PUBLIC_FIREBASE_*` | Client SDK config — safe to expose to the browser by Firebase's design |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | Admin SDK service account — server-only secrets, never prefix `NEXT_PUBLIC_` |
| `FIREBASE_STORAGE_ENABLED` | `true`/`false` — see [Image Uploads](#image-uploads-storage-disabled) |
| `NEXT_PUBLIC_PLACEHOLDER_IMAGE_URL` | Shown in place of real uploads while Storage is disabled |
| `CRON_SECRET` | Server-only. Authorises Vercel cron calls to `/api/cron/*` (daily HHC sync) |
| `SECRETS_ENCRYPTION_KEY` | Server-only, 32 bytes base64. Encrypts stores' courier keys / Meta CAPI token - see [Store credentials security](#store-credentials-security-courier-keys-meta-capi-token). Set once, never change |

## Deployment

This app deploys to any Node.js host that supports Next.js 14 (e.g. Vercel)
or **Firebase App Hosting** (supports Server Components/Server Actions).
Whichever host you pick, set the same environment variables from
`.env.local` in that platform's environment/secrets configuration, and run
`firebase deploy --only firestore:rules,firestore:indexes,storage` whenever
`firestore.rules`, `storage.rules`, or `firestore.indexes.json` change.

**Note on Next.js version**: this project pins `next` to `14.2.35` (not a
caret range) — earlier 14.0.x patches have a webpack bug where any Server
Action that transitively imports `firebase-admin` fails to build
("await isn't allowed in non-async function" / a `SyntaxError` during
"Collecting page data"). Don't downgrade below `14.2.x` without re-testing
`npm run build` against the Admin Panel's Server Actions.

## Troubleshooting

- **`auth/invalid-api-key` at build or request time** — `.env.local` is
  missing or has a placeholder `NEXT_PUBLIC_FIREBASE_API_KEY`. Complete the
  setup guide above.
- **`FirebaseError: Missing or insufficient permissions`** — you're
  attempting a write that `firestore.rules`/`storage.rules` correctly
  reject because the signed-in user doesn't have the `role: admin` custom
  claim. Run `npm run set-admin -- <email>` and sign in again (custom claims
  only take effect on a fresh ID token).
- **Redirected to `/admin/login` in a loop** — the session cookie wasn't
  set or the account isn't an admin yet; check the browser's cookies for
  `admin_session` and confirm `npm run set-admin` was run for that exact email.
- **A Firestore query throws asking for a composite index** — Firestore
  gives you a console link to create it, or add it to
  `firestore.indexes.json` and redeploy with `firebase deploy --only firestore:indexes`.
- **`npm run seed` fails with "Seed image not found"** — run it from the
  repo root (it reads images relative to `src/images/`), or ignore/upload
  manually if `FIREBASE_STORAGE_ENABLED=false` (no file access needed then).
- **Next.js build fails with `await isn't allowed in non-async function` or
  a `SyntaxError` mentioning `__webpack_async_dependencies__`** — you're on
  a Next.js `14.0.x` patch below `14.2`; upgrade (`npm install next@14.2.35`)
  per the Deployment note above.

## Maintenance

- Re-run `npm run seed` any time you want to reset to a fresh demo dataset
  (it always creates new documents — it does not delete existing ones first,
  so clear the relevant collections in the Firestore console first if you
  want a clean reset).
- Rotate the Admin SDK service account key periodically from **Project
  settings → Service accounts**, and update `FIREBASE_PRIVATE_KEY` /
  `FIREBASE_CLIENT_EMAIL` wherever the app is deployed.
- Keep `firestore.rules`/`storage.rules` in sync with any new collection —
  every collection should have an explicit rule; the catch-all at the bottom
  of each rules file denies-by-default.
- When Storage is enabled (`FIREBASE_STORAGE_ENABLED=true`), consider adding
  a scheduled Cloud Function to clean up orphaned images (e.g. from products
  deleted permanently) — not built yet, since permanent delete itself isn't
  implemented (only soft delete/Trash).

## Future Extension Guide

- **Wire the Homepage Builder into the storefront** (Phase 3): `src/app/page.tsx`
  should iterate `getActiveHomepageSections()` and switch-render the matching
  section component per `type`, instead of the current fixed section order.
- **Cart/Checkout/Orders** (Phase 4): add a `cartSlice` to Redux synced to a
  `carts/{uid}` doc, remove the discount-code UI at `src/app/checkout/page.tsx`
  (already flagged — no coupon system), and build a checkout Server Action
  that re-validates price/stock server-side before creating an `orders` doc
  (the schema already exists and the Admin Orders module already consumes it).
- **Customer accounts** (Phase 5): extend the existing Firebase Auth usage
  (currently admin-only) to customers, add a real review-submission flow
  gated on verified purchase, and wire real payment-proof uploads through the
  existing (Storage-disabled-safe) `src/lib/images/` upload service.
- **Real payment gateways**: `src/types/order.ts`'s `PaymentMethod` union and
  `siteSettings/payments` are both designed so adding Stripe/PayPal/Easypaisa/
  a real JazzCash API integration later is additive, not a rewrite.


## Testing Utilities

### Reset a Store Admin Password

Resetting a Store Admin's password is a real Super Admin panel feature, not
a script. From `/superadmin`, each store row has a "Reset password" action
(`resetStoreAdminPassword()` in
`src/app/(superadmin)/superadmin/(protected)/actions.ts`) that:

- Is guarded by `requireSuperAdmin()` — only a signed-in Super Admin can call it.
- Looks up the store's admin by the store's `email` field via the Firebase
  Admin SDK (`adminAuth().getUserByEmail()`).
- Generates a new random temporary password and updates the Firebase Auth
  user's password.
- Displays the new one-time password directly in the panel — it is not
  emailed or logged anywhere, and is not shown again after you navigate away.

There is no separate script for this — use the panel action for both
development and production.

## Multi Store Architecture

This platform is a **multi-tenant** system: one deployment, one Firebase
project, and unlimited independent stores, each with its own products,
orders, customers, menus, homepage, pages, theme, settings, and Cloudinary
assets. This is **not** subdomain-only SaaS — every store also gets its own
custom domain (e.g. `abcstore.com`) in addition to a generated
`{slug}.ROOT_DOMAIN` subdomain, both resolving to the same store.

```
                           Super Admin
                     panel.yourcompany.com/superadmin

                               │
                ┌──────────────┼──────────────┐
                │              │              │
                ▼              ▼              ▼

            Store A        Store B       Store C

         abcstore.com   fashionhub.pk   gadgets.pk

            │               │              │

         /admin          /admin         /admin

            │               │              │

       Own Products    Own Products   Own Products
       Own Orders      Own Orders     Own Orders
       Own Customers   Own Customers  Own Customers
       Own Menus       Own Menus      Own Menus
       Own Homepage    Own Homepage   Own Homepage
       Own Pages       Own Pages      Own Pages
       Own Theme       Own Theme      Own Theme
       Own Settings    Own Settings   Own Settings
       Own Cloudinary  Own Cloudinary Own Cloudinary
```

Every tenant-scoped collection lives under `stores/{storeId}/{collection}`
in Firestore (see `src/lib/firebase/tenant-scope.ts`'s `tenantCollection()`/
`tenantDoc()` helpers — every repository and admin Server Action goes through
these instead of touching a flat top-level collection). The `stores/{id}`
document itself is the tenant registry, read by
`src/lib/tenant/current.ts` to resolve "which store is this request for" on
every request.

## Super Admin

The Super Admin is a single, global account — it does **not** belong to any
store (no `tenantId` claim, just `role: "superadmin"`) and customers/store
admins never see or reach it. It lives at `/superadmin` (guarded by
`src/lib/firebase/require-super-admin.ts` + the `(superadmin)/superadmin/
(protected)/layout.tsx` route guard) regardless of which domain serves it —
`src/middleware.ts` reserves the `/superadmin` path from tenant resolution
entirely.

Provision it once, after deploying, with:

```bash
npm run set-admin -- muhammad.rizwan2698@gmail.com Hello123@ --superadmin
```

This is a manual, one-time command — the credentials are never hardcoded
into `scripts/seed.ts` or any auto-run script.

**Super Admin capabilities** (`src/app/(superadmin)/superadmin/(protected)/actions.ts`):

| Action | Notes |
|---|---|
| Create store | One-click provisioning — see Store Creation Flow below |
| Edit store | Name, contact info, plan/expiry, custom domains |
| Suspend / Activate | Toggles `Store.status` — a suspended store's storefront and `/admin` both become unreachable until reactivated |
| Delete store | **Soft delete** — see Store Isolation below; reversible |
| Reset Store Admin password | Real panel action, one-time password reveal — see Testing Utilities above |
| View store details/status/domains/plan | Read-only block on the edit page |
| Search stores | By name, from the store list |

## Store Creation Flow

Clicking "Create store" (`createStore()` in the actions file above) does all
of the following in one call — no manual Firestore/Firebase Console work:

1. Generates a Firestore document ID (the Store ID) under `stores/`.
2. Validates the slug and any custom domains are not already taken
   (`isSlugTaken()`, `isDomainTaken()`).
3. Writes the `Store` doc (name, slug, contact info, generated
   `websiteUrl`/`adminUrl` under `NEXT_PUBLIC_ROOT_DOMAIN`, `cloudinaryFolder`,
   `status: "active"`).
4. Seeds a starter `siteSettings/general` doc so the storefront shows the
   new store's actual name/email from day one.
5. Seeds 5 starter `homepageSections` docs (hero, featured products,
   collections, new arrivals, newsletter) so the homepage isn't blank.
6. Creates the store's first Firebase Auth admin user with a generated
   temporary password and `{ role: "admin", tenantId: storeId }` claims.

Theme and navigation don't need seeding — `getActiveTheme()`/`useMenu()`
already fall back to safe defaults for a store with no theme/menu docs yet.

## Authentication

Two independent, parallel auth boundaries share the same session-cookie
mechanism (`admin_session`, set via `src/app/api/admin/session/route.ts`) but
check different custom claims:

- **Store Admin** — `{ role: "admin", tenantId: "<storeId>" }`. Checked by:
  the `(admin)/(protected)/layout.tsx` route guard (redirects to
  `/admin/login` if the claim is missing **or** `tenantId` doesn't match the
  store resolved for the current request's host — this is what stops a
  stale session from one store's admin from viewing another store's data),
  and `requireAdmin()` (the same cross-check, called at the top of every
  admin Server Action as defense-in-depth).
- **Super Admin** — `{ role: "superadmin" }`, no `tenantId`. Checked by
  `requireSuperAdmin()` and the `(superadmin)/.../layout.tsx` guard. Not
  tied to any store.

**Tenant resolution** (`src/lib/tenant/current.ts`) runs server-side (Node
runtime, not Edge) on every request that needs it: it checks the raw request
host against a store's custom `domains[]` first, then falls back to the
`x-tenant-slug` header `src/middleware.ts` sets from the subdomain (Edge
runtime, pure string parsing — no Firestore access there). A `DEV_TENANT_SLUG`
env var substitutes for the subdomain locally, where there's no wildcard DNS.
`requireCurrentTenant()` additionally rejects non-`"active"` stores, so a
suspended/deleted store's data becomes unreachable through every
tenant-scoped repository, `requireAdmin()`, and the image upload pipeline in
one place.

## Domain Strategy

Each store resolves on two kinds of host, in this priority order:

1. **Custom domain** — any exact hostname in the store's `domains[]` field
   (editable from `/superadmin`), e.g. `abcstore.com`, `www.abcstore.com`.
2. **Generated subdomain** — `{slug}.NEXT_PUBLIC_ROOT_DOMAIN`, always present
   from the moment a store is created, useful before a customer's own domain
   is ready.

**No code change is required to onboard a new domain** — only:

1. Add the domain to the store's `domains[]` in the Super Admin panel.
2. Point that domain's DNS at wherever this app is deployed, and add the
   domain in that hosting platform's dashboard (e.g. Vercel's Domains
   settings) — this is the same manual step any Next.js multi-domain
   deployment requires, and is outside what application code can automate.

## Store Isolation

Fully isolated under `stores/{storeId}/...` (products, orders, customers,
categories, brands, themes, homepage sections, site settings, menus, pages
+ sections, banners, testimonials, faqs, announcement bars) — every
repository function and admin Server Action for these goes through
`tenantCollection()`/`tenantDoc()` (`src/lib/firebase/tenant-scope.ts`), and
`firestore.rules` enforces the same boundary independently
(`isAdminOf(storeId)` checks the signed-in admin's own `tenantId` claim
against the store subtree being accessed).

Cloudinary assets are isolated by folder/public-ID prefix
(`src/lib/cloudinary/folders.ts`'s `buildPublicId(tenantSlug, ...)`) — all
stores share one Cloudinary account, but no store's public ID can collide
with another's.

**Known, intentional exceptions** (flat, not store-scoped):

- **`reviews`** — keyed by `productId` only. Not migrated because product
  IDs are non-enumerable Firestore auto-IDs (low practical exposure), and
  reviews weren't in the original isolation requirement. Candidate for a
  future phase.
- **legacy `users`** — superseded by the tenant-scoped `customers`
  collection; nothing in the app reads/writes it anymore. Kept locked down
  in `firestore.rules` only so no stale reference 404s.

## Folder Changes

No existing folder was renamed or moved. New folders added:

- `src/app/(superadmin)/superadmin/` — Super Admin panel (login + protected
  store CRUD), parallel to `(admin)/admin/`.
- `src/components/superadmin/` — Super Admin shell component.
- `src/lib/tenant/` — tenant resolution (`current.ts`, `constants.ts`).
- `src/middleware.ts` — Edge-runtime subdomain parsing (new file at the
  existing `src/` root, where Next.js requires middleware to live).

## Environment Variables

In addition to the existing Firebase/Cloudinary variables (see
`.env.example`):

| Variable | Notes |
|---|---|
| `DEV_TENANT_SLUG` | Local-dev fallback tenant slug (no wildcard DNS on localhost) |
| `NEXT_PUBLIC_ROOT_DOMAIN` | Root domain new stores' subdomain/admin URLs are generated under, e.g. `yourdomain.com` → `{slug}.yourdomain.com` |

## Deployment Notes

- Deploy `firestore.rules` whenever it changes:
  `firebase deploy --only firestore:rules`.
- Set `NEXT_PUBLIC_ROOT_DOMAIN` in your hosting platform's environment
  config to your real root domain before creating production stores.
- For each store's custom domain, add it in your hosting platform's domain
  settings (e.g. Vercel) and point its DNS accordingly, then add the same
  domain to the store's `domains[]` in `/superadmin` — see Domain Strategy.
- Provision the Super Admin account once per environment with
  `npm run set-admin -- <email> <password> --superadmin` (see Super Admin
  above) — never commit real Super Admin credentials to any file.

## Changed Files

Repository-layer/action files were mechanically migrated from a flat
top-level Firestore collection to `tenantCollection()`/`tenantDoc()` (see
Store Isolation above) — the pattern is identical across all of them, so
individual line-level changes aren't enumerated here. Run `git status`/
`git diff` for the full list. Notable additions and fixes from this pass:

- `src/app/(admin)/admin/(protected)/layout.tsx` — added the tenant/`tenantId`
  cross-check that closes the cross-tenant admin read gap described above.
- `src/lib/tenant/current.ts` — added custom-domain resolution and the
  active-status gate.
- `src/types/store.ts`, `src/lib/firebase/repositories/stores.ts`,
  `src/app/(superadmin)/superadmin/(protected)/actions.ts` — `domains[]`,
  soft delete, reset-password, search.
- `src/lib/firebase/repositories/menus.ts`,
  `src/app/(admin)/admin/(protected)/menus/actions.ts` — fixed the
  admin/storefront menu divergence (both now read/write the same
  tenant-scoped document).
- `scripts/set-admin-claim.ts` — fixed the `superadmin` role-string mismatch
  and added `--tenant <slug>` so manually-provisioned admins get a correct
  `tenantId` claim.
- `firestore.rules` — moved `menus`/`banners`/`pages`/`testimonials`/`faqs`/
  `announcementBars` under `stores/{storeId}/...`.

## Super Admin Foundation

Builds out the Super Admin panel from a bare store list into the
foundation for selling multiple independent stores. Everything below is
additive — no existing Store Admin, storefront, or auth behavior changed.

### Role vocabulary

`src/types/role.ts` defines the platform's full role vocabulary:
`"super_admin" | "admin" | "manager" | "staff" | "customer"`, plus
`isSuperAdminRole()`/`isAdminRole()` guard helpers that wrap the exact claim
checks already used by `require-super-admin.ts`/`admin-auth.ts`. Only
`super_admin`/`admin` are enforced today; `manager`/`staff`/`customer` are
reserved for a future phase (no permission logic yet).

### Dashboard

`/superadmin` is now a dashboard (Total/Active/Disabled Stores widgets,
a Recent Stores list, Quick Actions), computed from a single
`getStores({ includeDeleted: true })` call — no extra reads per widget. The
full searchable store table + row actions (suspend/activate/delete/reset
password) moved to `/superadmin/stores`, otherwise unchanged.

### Store Creation Wizard

`/superadmin/new` now uses `StoreCreationWizard.tsx`, a 3-step, client-side
validated flow (Store Details → Owner Account → Review & Create) that calls
the same `createStore()` action as before. `StoreForm.tsx` still handles
editing an existing store, unchanged.

### Expanded automatic provisioning

`createStore()` now also seeds, inside the same rollback-guarded write path:
- `themeId` metadata on the Store doc (no new theme document — `getActiveTheme()`
  already falls back to `DEFAULT_THEME` when none is set).
- Default header/footer navigation (`stores/{id}/menus/header`, `/footer`).
- Two default draft CMS pages (`stores/{id}/pages`: Privacy Policy, Terms &
  Conditions).
- An optional `brandName` on the Store doc, used as `siteSettings/general`'s
  `storeName` when set (falls back to the store's legal `name`).

### Welcome email service (interface only, no SMTP)

`src/lib/email/` defines a `WelcomeEmailService` interface
(`sendWelcomeEmail({ storeName, storeUrl, adminUrl, email, temporaryPassword })`)
and a console-logging implementation, matching the existing
`src/lib/images/upload-service.ts` "service interface now, real integration
later" pattern. `createStore()` calls it once, best-effort, after the store
is fully committed — a failure here never blocks or rolls back store
creation. Swap `getWelcomeEmailService()`'s return value for a real provider
when ready; no other call site needs to change.

## Store Lifecycle Management

Full lifecycle management for an existing store, built entirely on the
Super Admin foundation above — no Firestore hierarchy change, no Store
Admin/CMS/Homepage Builder/Theme Builder/Products/Orders/Checkout changes.

### Archive / Restore (renamed from "delete")

`StoreStatus` is now `"active" | "suspended" | "archived"` — the previous
`"deleted"` value and `deleteStore()` action have been renamed to
`"archived"`/`archiveStore()` throughout (`types/store.ts`, `current.ts`,
`repositories/stores.ts`, `actions.ts`, list/detail UI), since archiving
already *was* the soft-delete behavior this task calls for ("never remove
tenant data"). New `restoreStore(id, status)` reverses it, restoring a store
to `"active"` or `"suspended"`.

### Store Details page

`/superadmin/{id}/edit` is now tabbed (`StoreDetailsTabs.tsx`):

| Tab | Contents |
|---|---|
| General | The existing store-info form, unchanged |
| Owner | Owner name/email/phone + Reset Password, Resend Welcome Email, Transfer Ownership |
| Theme | Read-only current theme metadata (still a single Default Theme — no picker) |
| Status | Status badge, Created/Last Updated, Activate/Suspend/Archive/Restore, Login As Store Owner, Clone Store, and the last 10 activity log entries |

### Ownership

- **Reset Store Owner Password** — unchanged, existing feature.
- **Resend Welcome Email** (`resendWelcomeEmail()`) — issues a fresh temp
  password (the original was never persisted, by design) and re-sends
  through the same `WelcomeEmailService` used at creation.
- **Transfer Ownership** (`transferOwnership()`) — strips the previous
  owner's admin claim and revokes their sessions immediately, then
  finds-or-creates a Firebase Auth user for the new owner with a fresh temp
  password and `{role:"admin", tenantId}` claim.

### Login As Store Owner (secure impersonation)

`POST /api/admin/impersonate/start` mints a Firebase custom token for the
target store's admin user (Super-Admin-only, verified server-side), and
stashes the Super Admin's own session cookie in a short-lived
`superadmin_return_session` cookie. The browser signs in with the custom
token exactly like a normal login (`signInWithCustomToken` → fresh ID token
→ the **existing, unchanged** `/api/admin/session` route) and lands on
`/admin`. A small banner (`ImpersonationBanner.tsx`, shown in the Store
Admin layout only when that stash cookie is present) offers **Return to
Super Admin**, which calls `POST /api/admin/impersonate/return` to restore
the original session — no re-authentication needed either direction.

### Store Clone

`cloneStore(sourceStoreId, { name, slug, ownerName, email })` provisions a
brand-new tenant (its own Auth user, its own Store doc — via the same
`provisionStoreShell()` helper `createStore()` now uses) and copies only:
`siteSettings/general`, all `homepageSections`, `menus/header` + `/footer`,
all `pages`, and the `themeId` field. It never reads or writes `products`,
`categories`, `brands`, `orders`, `customers`, or `reviews`.

### Activity Logs

New top-level `storeActivityLogs` collection (Admin-SDK-only, same posture
as `rateLimits`) records: `created`, `updated`, `suspended`, `activated`,
`archived`, `restored`, `ownership_changed`, `theme_changed`,
`password_reset`, `welcome_email_resent`, `cloned`, `impersonated` — one
write alongside each action's existing write, surfaced on the Store Details
page's Status tab via `getRecentActivity()`.

### Store List improvements

`/superadmin/stores` now supports a status filter (`active`/`suspended`/
`archived`/all) and simple in-memory pagination, alongside the existing
search — all still backed by the single existing `getStores()`/
`searchStores()` call, no added queries. The table also shows a Theme badge
and Created/Last Activity columns (`createdAt`/`updatedAt`, already present
on every fetched `Store`).

## Deployment Foundation

Architecture-only groundwork so every store is "production-ready" on paper
— no real deploy provider (Vercel/AWS/Firebase Hosting), no real DNS/SSL
checking, and no file uploads are wired up here. Everything below is
additive to the existing Super Admin/store-creation system; nothing in
Store Admin, CMS, Theme Builder, Homepage Builder, Products, Orders,
Checkout, or already-built Super Admin features was touched.

### Deployment Metadata

Every store gets a `stores/{id}/deployment/status` doc (same singleton-doc
shape as `siteSettings/general`) recording `deploymentStatus`,
`buildStatus`, `environmentStatus`, `productionUrl`, `previewUrl`,
`buildVersion`, and `lastDeployTime` — `src/types/deployment.ts` for the
shape, `src/lib/firebase/services/deployment-provisioner.ts` for the
initial values every store gets at creation (`not_deployed`/`idle`/
`development`, `productionUrl` = the store's own subdomain URL,
`previewUrl` a placeholder `preview-{slug}.{ROOT_DOMAIN}` string). Viewable
read-only on the Store Details page's new **Deployment** tab — there's no
"Deploy" button, since there's no real provider to trigger yet.

### Domain Management

`Store.domains` (the plain `string[]` `src/lib/tenant/current.ts` already
queries with `array-contains` for custom-domain resolution) is **unchanged
in shape** — DNS verification status, SSL status, primary-domain, and
redirect-target metadata instead live in a new, additive
`Store.domainSettings` map keyed by hostname (`src/types/domain-settings.ts`).
`src/lib/superadmin/domain-settings.ts`'s `syncDomainSettings()` keeps that
map reconciled with `domains[]` every time `createStore()`/`updateStore()`
writes it (new hostnames default to pending DNS/SSL, non-primary unless
they're the store's first custom domain; removed hostnames drop out of the
map) — one write, no extra round trip. A new `setPrimaryDomain()` action
and the Store Details page's new **Domains** tab let a Super Admin flag
which domain is primary. No real DNS lookup or certificate issuance happens
anywhere.

### Cloudinary Provisioning (metadata only)

`src/lib/firebase/services/cloudinary-provisioner.ts` writes
`stores/{id}/cloudinaryProvisioning/status` at creation — a record of the 7
asset-category folder paths (products, categories, cms, banners, brands,
logos, gallery) this store is provisioned for, reusing
`CLOUDINARY_FOLDERS` (`src/lib/cloudinary/folders.ts`) wherever a category
already maps to an existing admin image field. No Cloudinary API call, no
file upload — Cloudinary folders are created implicitly on first real
upload regardless, so this is purely a provisioning record.

### Theme Installer

The menus/CMS-pages/homepage-sections seeding that used to live inline in
`createStore()` is now `src/lib/firebase/services/theme-installer.ts`'s
`installDefaultTheme()` — same seed data, same behavior for the default
"Empty Store" template, just relocated into its own service (this is the
one internal refactor in this change, with no behavior difference for
existing stores).

### Store Templates

`StoreFormInput`/the creation wizard's Step 1 gain a **Template** choice:
**Empty Store** (today's existing default seeding, unchanged) or **Demo
Store**, which additionally seeds a handful of clearly-placeholder
`testimonials`/`faqs` docs and one extra homepage section — metadata only,
in normal tenant-scoped collections. Demo Store **never** inserts sample
`products`, `orders`, or `customers` — those collections stay completely
empty for both templates, per spec. `cloneStore()` doesn't take a
template — it keeps copying the source store's actual content as before,
but now also provisions fresh Cloudinary/Deployment metadata for the new
store (per-store infra, not content, so it's generated rather than copied).

## Store Settings Center

`/admin/settings` is now a tabbed Settings Center (14 tabs) instead of 5
stacked cards — the same `stores/{id}/siteSettings/{docId}` singleton-doc
pattern extended, not restructured. The 5 pre-existing tabs (General,
Shipping, Payments, Email, WhatsApp) keep their exact original fields and
`update*Settings()` actions; everything else is new.

**Deliberate reuse over duplication** (three places this overlapped with
existing settings):
- **SEO/Social**: `GeneralSettings.seoTitle`/`seoDescription` (existing,
  previously unused in the UI) now render on the new **SEO** tab;
  `socialLinks` (existing) gained `tiktok`/`linkedin` and now renders on the
  new **Social** tab (`twitter` field kept for compatibility, labeled "X").
  The **SEO** tab's Open Graph/Twitter Card/robots/canonical/sitemap fields
  are new (`SeoSettings`, `siteSettings/seo`).
- **Integrations**: Google Analytics/GTM/Meta Pixel are already owned by
  the existing `/admin/analytics/settings` page/doc (`AnalyticsSettings`) —
  the new **Integrations** tab only shows a read-only Configured/Not
  configured status for those (reusing the existing `getAnalyticsSettings()`)
  with a link over to edit them, plus read-only Cloudinary/Firebase status.
  It owns new, editable-but-not-connected fields itself: SMTP and reCAPTCHA
  (`IntegrationsSettings`, `siteSettings/integrations`).
- **Notifications**: the existing, detailed `WhatsAppSettings` (chat-button
  phone/message config) is untouched on its own **WhatsApp** tab. The new
  **Notifications** tab is a separate, simpler set of 4 channel-preference
  toggles (Email/Push/SMS/WhatsApp) for a future notification-dispatch
  system (`NotificationsSettings`, `siteSettings/notifications`).

**New tabs and their storage:**

| Tab | Type | Doc |
|---|---|---|
| Branding | `BrandingSettings` | `siteSettings/branding` |
| Localization | `LocalizationSettings` | `siteSettings/localization` |
| SEO | `SeoSettings` (+ existing General fields) | `siteSettings/seo` |
| Social | (existing `GeneralSettings.socialLinks`, extended) | `siteSettings/general` |
| Email Templates | `EmailTemplatesSettings` | `siteSettings/emailTemplates` |
| Integrations | `IntegrationsSettings` | `siteSettings/integrations` |
| Notifications | `NotificationsSettings` | `siteSettings/notifications` |
| Advanced | `AdvancedSettings` | `siteSettings/advanced` |

**Branding** is deliberately independent of the Theme Builder's `themes`
collection — it's basic brand-identity metadata (logo/favicon/loading-logo
URLs, primary/secondary color, font, border radius) for things like emails
and social previews, not the full visual theming system at `/admin/theme`.

**Email Templates** are subject-line + on/off metadata only — no HTML body
editor, no real sending (SMTP isn't connected).

**Backup** (new `src/types/backup-record.ts`, `stores/{id}/backupHistory/`
subcollection, `src/lib/firebase/services/backup-service.ts`) is
architecture only: "Request export"/"Request import" each queue a
`BackupRecord` with `status: "queued"` and nothing else — there is no real
export/import engine yet, matching the same "provisioner service, no real
integration" pattern already established by the Deployment Foundation work.

**Advanced** (maintenance mode, cache version, debug flag, theme rebuild
flag) is metadata only — none of these flags are wired to real behavior
(no storefront maintenance gate, no real cache-busting) in this pass.

## HHC Dropshipping integration (connect, import, sync, orders, tracking, returns)

[HHC Dropshipping](https://hhcdropshipping.com) is a Pakistani dropshipping platform: suppliers list
products, dropshippers (our store owners) sell them, HHC packs and couriers each order under the
store's business name and pays the profit 3x a month. Each store uses **its own** HHC dropshipper
account; Webriiz is not a dropshipper itself. Admin: **Catalog → HHC Dropshipping** (`/admin/dropshipping`).

| Piece | Where |
|---|---|
| API client (server-only; `app-key` + `User-Agent` headers, 15 s timeout, GET retried once on 5xx/network, never a POST) | `src/lib/integrations/hhc/hhc-client.ts` |
| Parsing untrusted HHC data, supplier-HTML sanitiser, pricing, product mapping (pure, unit-tested) | `src/lib/integrations/hhc/hhc-data.ts` |
| Connection: app key AES-256-GCM encrypted in `stores/{id}/privateSettings/hhc` | `src/lib/integrations/hhc/hhc-connection.ts` |
| Import claims + supplier links in `stores/{id}/supplierLinks/hhc-{hhcId}` | `src/lib/integrations/hhc/hhc-import.ts` |
| Admin page + server actions (rate limits `hhc-connect` 10, `hhc-api` 150, `hhc-import` 60 per 15 min per store+admin) | `src/app/(admin)/admin/(protected)/dropshipping/` |

- **Connect:** HHC's `verify_app_key` marks a key as *used* after the first success and then returns 403,
  so on 403 the key is accepted only if an authenticated call (`businessProfiles`) works. The browser only
  ever sees a hint (`••••1234`).
- **Browse:** search, HHC category and **supplier** filters (`/stores`, active suppliers, up to 100 biggest
  in the list; the product list's `store_id` filter) and sort (newest / price / name). Category and supplier
  are searchable dropdowns (`FilterCombobox.tsx`, Headless UI). HHC's category list is paginated and its
  sub-categories come as camelCase `subCategories`; disabled categories are hidden. Import opens a window with
  markup presets, the customer price and a breakdown: customer price − HHC wholesale − HHC delivery + packing
  estimate (`HHC_ESTIMATED_ORDER_COST` Rs.250: courier ~Rs.150 + packing ~Rs.100) = estimated profit per order
  (red when negative; the exact figure is **Check HHC cost** on the order page), a store category and draft/publish (rendered inside the admin
  layout, not portalled, so it keeps the admin theme colours). HHC validates booleans the Laravel way: send `1`/`0`,
  never the string `"true"` (that returns 422 "The variation status field must be true or false").
- **Import:** the product is re-fetched from HHC on the server by id (the list endpoint filtered on `id`,
  then the detail endpoint for the full gallery), priced with the store's markup (% or Rs., rounded up to
  Rs.10; variable products priced per variation), and created through the normal `createProduct()` -
  as draft or live. Description HTML is reduced to plain formatting tags (no attributes, scripts, links,
  iframes); non-breaking spaces (`&nbsp;`) become normal spaces so the text wraps. The storefront
  description panel (`AccordionInfo`) also force-wraps long lines, so no description can widen the page. **Images stay on HHC's CDN** (no Cloudinary storage), and `deleteImagesByUrls()` never deletes them.
  The admin picks a store **category** at import (validated server-side; the last choice is remembered for the
  next import) so the product also appears on category pages and menus - without one it still shows in the
  shop and search.
- **Private data stays off the product doc** (product docs are publicly readable): HHC wholesale prices,
  variation ids (`selectionKey` "Color=Red|Size=M" → HHC variation id) and the supplier name live in the
  server-only `supplierLinks` collection. Its deterministic id + a transaction stop double imports; a link
  whose product was trashed can be imported again.
- **Stock & cost sync** (`hhc-sync.ts`): **Sync now** on the HHC page, and daily via `/api/cron/hhc-sync`
  (`vercel.json` cron 04:00 UTC = 9 AM PKT, before HHC's 10 AM cut-off; needs `CRON_SECRET`). Product and
  variant stock follow HHC (a product gone from HHC goes to 0, never deleted). **Prices never change by
  themselves**: when HHC's cost differs from the cost the price was based on, the product is listed under
  "cost changes" and **Apply my markup** re-prices it. Only equality queries (no composite index needed).
- **Sending orders** (`hhc-orders.ts`, card on **Orders → order**): appears only for orders containing HHC
  products. Blocked until the order is confirmed (COD: approved in Order Verification) - HHC charges for
  returns. The server resolves each item's HHC variation (variant options → SKU → admin picks from the
  offered options only); items not from HHC are listed to ship yourself. City from HHC's courier list
  (filtered by what the customer typed), business profile, regular/bulky, COD/advance, amount to collect;
  **Check HHC cost** shows HHC's charges and estimated profit (`/checkout` preview). **Send to HHC** runs
  under a transaction lock - one send per order. HHC refusal (4xx) → "failed", fix and retry. Timeout /
  network / 5xx → **"unknown", never retried automatically**: the admin checks "My Orders" at HHC, then
  links the HHC order number or marks it not sent (prevents duplicate parcels). An interrupted send counts
  as unknown too.
- **Tracking & order status:** **Refresh HHC status** (and the daily cron) reads HHC's order list (only it carries
  tracking numbers) and copies the courier + tracking number onto the order **only if the store hasn't entered one**.
  The order status then moves **forward only** (confirmed → processing → packed → shipped → delivered, one history
  entry per step noted "HHC: ...") via `advanceOrderFromHhc()` - it never moves back, never touches pending/cancelled
  orders and never books a courier (unlike the admin "Shipped" action's auto-book). A delivered COD order is
  recorded as paid with the same commission ledger entry the admin action makes. HHC returns / cancellations /
  "on hold" are **not** applied automatically: the order card shows a warning for the admin to act on.
- **Mixed orders** (HHC products + the store's own products in one order): only the HHC items go to HHC (HHC
  ships them in its own parcel; the amount to collect defaults to the HHC items' share). The store ships its own
  items separately and collects the rest. HHC's status and tracking then describe only the HHC parcel, so they
  are kept on the HHC card (`hhcOrders.mixed = true`) and **never** applied to the order: no automatic status
  change, no COD "paid", no tracking number copied - the admin updates the order when both parcels arrive.
- **Failed deliveries (RCP):** listed on the HHC page, matched to our orders; **Re-attempt** (needs a note for
  the courier) or **Return** → HHC `rcp_status_update` (17 / 20); the decision is recorded.
- **Private data:** HHC order numbers, HHC charges/profit and RCP decisions live in server-only
  `stores/{id}/hhcOrders/{orderId}` - not on the order doc.
- `firestore.rules`: `supplierLinks`, `hhcOrders` (and `productPrivate`) are server-only.

### Product cost price is private
`costPrice` used to sit on the publicly readable product doc. It now lives in server-only
`stores/{id}/productPrivate/{productId}` (`src/lib/products/private-cost.ts`): create/update/duplicate write
it there and delete any public copy; the edit page reads it there (legacy value as fallback). Move old values
with `npx tsx --require ./scripts/stub-server-only.cjs scripts/migrate-product-costs.ts` (dry run by default,
`--apply --project <id>` to write; never overwrites a newer private value).

Tests: `scripts/test-hhc.ts` (unit, mocked fetch), `scripts/test-hhc-emulator.ts` (connect/import),
`scripts/test-hhc-flows-emulator.ts` (sync, reprice, send/failed/unknown, tracking, RCP),
`scripts/test-product-cost-emulator.ts`; rules in `scripts/test-private-settings-rules-emulator.ts`.

## Import products from a link (any website)

Admin **Catalog → Products → Import from Link** (`/admin/products/import-url`): paste one or more product
page links (max 30), or one Shopify collection / WooCommerce category link (up to 50 products). Each link
shows as a preview card (picture, name, website price, options). **Review & import** opens a window to
choose pictures (first = main), name, your price + optional "was" price, stock, category and Draft/Publish.
**Import several at once** imports the ticked products with one rule (website price + % or Rs., stock,
category, status). Free - no paid API, no new packages.

- **Where the data comes from** (`src/lib/url-import/extract.ts`, pure): Shopify `/products/<handle>.js`
  (asked in parallel with the page) → WooCommerce Store API `/wp-json/wc/store/v1/products` (only when the
  page looks like WordPress) → schema.org JSON-LD (Product / ProductGroup variants) → OpenGraph / meta.
  Last resort for shops with none of that (e.g. custom Laravel shops like dzdropshipping.com): the page
  itself - name from `<h1>`, price = first Rs./PKR amount after it (a crossed-out one = "was" price),
  pictures = gallery images whose alt text is the product name, description = the "description" block.
  Category links use Shopify `/collections/<handle>/products.json` / Woo Store API, so 50 products cost
  ONE request to the shop (shops rate-limit repeated product-page requests). Descriptions go through
  `sanitizeSupplierHtml` (allow-list, no attributes, `&nbsp;` → space); text/price/option sizes are capped.
- **Pricing** (`src/lib/url-import/build-product.ts`, pure): "set" = the admin's price, and each option keeps
  the website's price gap (Rs.1000/1200 at source, my price 900 → 900/1100); "markup" = website price + % or
  Rs. on every option. Options sold out at the source are created with 0 stock. Non-PKR prices are warned.
- **Pictures** are copied into the store's Cloudinary folder through the normal upload pipeline (sharp
  checks it is a real image, resizes, re-encodes to WebP). A download that isn't a picture is dropped; one
  that can't be copied keeps its original link and the admin is told.
- **SSRF guard** (`src/lib/url-import/safe-fetch.ts` + `net-guard.ts`): http/https on default ports only,
  no `user:pass@`; localhost / `*.local` / `*.internal` / metadata / numeric-IP tricks refused; the DNS
  answer is checked inside the socket's own lookup (no DNS-rebinding gap) and private, link-local
  (169.254.169.254), CGNAT, multicast and IPv4-in-IPv6 addresses are refused; every redirect is re-checked
  (max 5); 3 MB page / 12 MB picture caps and hard timeouts. Honest user agent - blocks are reported, never
  bypassed.
- **Trust & duplicates:** the server saves its own preview in server-only `stores/{id}/urlImports/{hash}`
  (30-minute TTL). **Import** uses that saved preview; the browser only sends choices (picture indexes,
  price, stock...). The same doc is a transaction claim, so a double click or a second admin can't create
  the product twice, and it keeps the source link + product id (the public product doc has no source link).
  Same page again (query/`www`/trailing slash ignored) shows **In your store**.
- **Limits:** admin-only, store = server-resolved tenant, rate limits `url-import-preview` 150 and
  `url-import` 60 per 15 min per store + admin. The page sets `maxDuration = 60` for picture copying.
- `firestore.rules`: `urlImports` is server-only (deploy the rules).
- Local QA only: `URL_IMPORT_ALLOW_LOCAL=1` lets the importer read a fixture site on 127.0.0.1; ignored when
  `NODE_ENV=production` or on Vercel.

Tests: `npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-url-import.ts` (SSRF guard,
Shopify/Woo/JSON-LD/OG parsing, XSS, pricing).

## Fonts are self-hosted (build never calls Google Fonts)

The 10 theme fonts (Poppins, Inter, Montserrat, Roboto, Open Sans, Lato, Nunito, Playfair Display,
Raleway, Work Sans) load with `next/font/local` from `src/assets/fonts/` (latin WOFF2, ~400 KB,
SIL Open Font License - see the README there) in `src/lib/theme/fonts.ts` / `default-font.ts`.
Before, `next/font/google` downloaded them on every build; Google now serves Roboto from a URL
without a `.woff2` extension, which crashes Next 14's Google font loader
(`TypeError: Cannot read properties of null (reading '1')`) and failed the Vercel build.
Same font files, same CSS variables (`--font-inter` ...), so the storefront looks the same.
To add a font: download its latin WOFF2 into `src/assets/fonts/` and add a `localFont()` entry.

## Store credentials security (courier keys, Meta CAPI token)

`stores/{id}/siteSettings/*` is **readable by anyone** (the storefront reads it from the
browser), so it must never hold a secret. Credentials live in
`stores/{id}/privateSettings/*` instead:

| Doc | Holds | Code |
|---|---|---|
| `privateSettings/courier` | PostEx API token, Leopards API key + password (encrypted), pickup address, origin cities | `src/lib/courier/courier-credentials.ts`, rules in `courier-settings.ts` |
| `privateSettings/analytics` | Meta Conversion API token (encrypted) | `src/lib/analytics/meta-capi-token.ts` |

- **Rules:** `privateSettings` is in `isServerOnlyTenantPath` and the store catch-all denies reads, so
  no browser (not even the store's own admin) can read or write it - only server actions (Admin SDK).
- **Encryption:** AES-256-GCM via `src/lib/secrets/secret-box.ts` with `SECRETS_ENCRYPTION_KEY`
  (server-only env, see `.env.example`). Tampered/wrong-key values fail instead of returning garbage.
- **Public part:** `siteSettings/shipping.courier` keeps only `{ provider, autoBookOnShip, autoTrackEnabled }`.
  `getShippingSettings()` / `getAnalyticsSettings()` strip any credential before returning, and
  `updateShippingSettings` ignores `courier` (courier has its own action).
- **Admin UI:** Settings → Courier and Analytics → Settings never receive a saved secret, only a hint
  ("Saved ••••1234"). A blank field keeps the saved value; Courier "Self-managed" / the Meta
  "Remove the saved token" box deletes it. Notices show when a value can't be decrypted, when it is
  still in the old public place, or when `SECRETS_ENCRYPTION_KEY` is missing.
- **Legacy stores:** credentials saved before this change sit in plaintext in the public docs. They keep
  working (read as a fallback) and move on the next Save, or all at once with the migration script
  (dry run by default, writes only with `--apply --project <id>`):
  `npx tsx --require ./scripts/stub-server-only.cjs scripts/migrate-private-settings.ts`.
  Because they were publicly readable, stores should also generate **new** keys in their courier/Meta portal.

### Image delete scope
The Cloudinary account is shared by every store. `deleteImagesByUrls()` (used by every product,
category, brand, banner, page, theme ... update/delete) and the uploader's `deleteUploadedImageAction`
now delete **only** files inside the current store's own folder (`isPublicIdInFolder` in
`src/lib/cloudinary/validation.ts`, whole-segment match). Before, an admin could delete another store's
image by putting its URL in a field (or a cloned store could delete its source's images). Non-Cloudinary
URLs (e.g. supplier CDN images) are never deleted.

Tests:
```
npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-private-settings.ts
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=democloud npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-image-delete-scope.ts
FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-private-settings-emulator.ts
FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 GCLOUD_PROJECT=demo-p0 npx tsx --test scripts/test-private-settings-rules-emulator.ts   # emulator must load this repo's firestore.rules
```

## Default Theme Pack

Four installable default themes, selectable during Store Creation. Per the
existing architecture, **a theme is a curated bundle of seed data across
already-existing collections — no new rendering code, no new section
types, no new theme engine.** Every required section (announcement bar,
header/footer, mega navigation, hero banner, featured categories, featured
products, special offers, promo banner sections, brand slider,
testimonials, newsletter, Instagram gallery) maps onto a real,
already-wired `HomepageSectionType`/collection; FAQ maps onto the existing
CMS page-builder's `PageSectionType:"faq"`. Nothing about *how* any of
these render was touched — only what data gets seeded per theme.

### The four themes (`src/lib/themes/theme-presets.ts`)

| Theme | Suitable for |
|---|---|
| **Modern Commerce** | Electronics, Mobile, Computer, Accessories, Minimal, Premium |
| **Fashion Pro** | Clothing, Shoes, Beauty, Jewelry, Luxury |
| **Food Express** | Restaurant, Pizza, Burger, Bakery, Grocery |
| **Universal Premium** | Any ecommerce business (the safe default/fallback) |

Each preset supplies: a `Theme` override (colors/typography/buttons/header,
merged over the existing `DEFAULT_THEME`), an announcement bar, header +
footer navigation (including a real `megaMenu`-type item), the full
homepage section list (`hero`, `collections`, `featuredProducts`, `onSale`,
`promo` ×2, `brands`, `testimonials`, `socialGallery`, `newsletter`), a hero
banner + promo banners, starter testimonials/FAQs, and theme-flavored
Privacy/Terms/Refund copy.

### Installation (`src/lib/firebase/services/theme-installer.ts`)

`installDefaultTheme()` (previously seeding one hardcoded default) now
takes a `themeKey` alongside the existing `template` (Empty/Demo), looks up
the preset, and:
- Writes a **real, active** `stores/{id}/themes/{presetKey}` doc — previously
  `createStore()` only ever set the `DEFAULT_THEME.id` sentinel and never
  wrote an actual theme document; this is the one behavioral change, and
  it's exactly what the existing Theme Builder/`getActiveTheme()` already
  expect to read, so nothing there changes.
- Seeds `homepageSections`, `menus/header`+`footer`, `announcementBars`,
  `banners` (hero + promo), `testimonials`, and `faqs` from the preset,
  instead of the previous hardcoded 5-section/nav list.
- Seeds CMS pages `privacy`, `terms`, `refund` (content, published) and
  `faq` (one page + one `PageSectionType:"faq"` section) — reusing the
  existing CMS page-builder rendering path unchanged.

`createStore()` gained a `themeKey` input (default `"universal-premium"`);
the Store Creation Wizard's previously-disabled "Default Theme" dropdown
now offers the real 4 choices. `cloneStore()` is unaffected — it already
copies the *source* store's actual theme/content instead of installing a
preset.

### Fixed while wiring this up

The CMS pages theme installation seeds were previously created with slugs
`privacy-policy`/`terms-conditions`, but `src/app/privacy/page.tsx`/`terms/page.tsx`
query slugs `"privacy"`/`"terms"` — a pre-existing mismatch that meant
seeded legal-page content was never actually reachable at those routes.
Fixed as part of this change (now seeds `privacy`/`terms`/`refund` to match).

### New route

`src/app/refund/page.tsx` — added following the exact existing
Privacy/Terms pattern (`getPageBySlug("refund")`, render, "not published
yet" fallback). Neither existing Privacy nor Terms page was modified.

### Explicitly unchanged

About and Contact (Contact's real submission form stays as-is), the 404
page (`not-found.tsx` — already renders inside the root layout, so it
already inherits each store's active theme's CSS variables for free, with
no changes needed), the Theme Builder, Homepage Builder/CMS admin UIs,
Store Settings, Deployment Foundation, and Firestore hierarchy (every new
doc lands in an existing collection at its existing path).

## Enterprise Product & Inventory Management

Upgrades the Product module. A full read of the existing `Product` type/
repository/actions confirmed most of this list was **already fully
implemented, end-to-end**, before this pass: SKU, Barcode, Brand, Categories,
Product Labels (Featured/New/Sale/Best Seller + `badge`), Inventory
Tracking, Stock, Low Stock Threshold, Draft/Active/Archived, Product SEO,
Related Products, and — already fully wired — **Cross-Sell and Upsell**
(`crossSellProductIds`/`upsellProductIds` were already on `Product`, already
fetched on the product page, already editable in the form). Everything
below is what was genuinely missing, and every new piece mirrors an
existing pattern already in this codebase rather than inventing one.

### New fields (`src/types/product.ts`, additive only)

`costPrice`, `supplierId`, `collectionIds`, `reservedStock`,
`outOfStockBehavior` (`"hide" | "show_disabled" | "allow_backorder"`),
`scheduledPublishAt`, `frequentlyBoughtWithProductIds`. Profit margin and
available stock are **computed, not stored** (`src/lib/products/inventory-math.ts`),
so they can never go stale relative to price/stock. Per the "Do NOT modify
Orders/Checkout" constraint, `reservedStock`/`outOfStockBehavior`/
`scheduledPublishAt` are schema + admin UI only — not enforced by any
checkout/order flow yet.

### Suppliers & Collections (new entities, mirror `brands` exactly)

Two new tenant-scoped CRUD entities under `/admin/suppliers` and
`/admin/collections`, same repository/actions/form/soft-delete shape as
`brands`. Suppliers are **admin-only** (procurement contact info, never
storefront-facing). Collections are public-read like brands/categories,
with a storefront-ready `getProductsByCollectionId()` query — not yet wired
into a new browsing route (out of scope for the Product module).

### Auto SKU generator

`src/lib/firebase/services/sku-generator.ts` — a "Generate" button next to
the SKU field in the product form suggests a slug-derived, collision-checked
SKU; admins can still type their own.

### Product Duplication

`duplicateProduct()`, same field-by-field-copy shape as the existing
`duplicateBanner()`/`duplicateTestimonial()` — copies the product (and its
variants) as a new draft with a fresh slug and cleared SKU/barcode. A
"Duplicate" button was added to the products list row actions.

### Product Activity Log

Mirrors `storeActivityLogs` exactly, but **tenant-scoped**
(`stores/{id}/productActivityLogs`, not Super-Admin-global): records
created/updated/trashed/restored/permanently_deleted/stock_adjusted/duplicated,
one write alongside each existing action's write. Shown as a read-only
panel on the product edit page.

### Bulk Import / Export (architecture only, no engine)

Mirrors the Deployment Foundation's `BackupRecord`/`backup-service.ts`
pattern exactly: a new `/admin/products/bulk` page queues an
import/export request (`productBulkOperations`, status `"queued"`) and
shows history — no CSV parsing or real file I/O happens yet.

### Verified unchanged

Existing product create/edit/soft-delete/restore/permanently-delete/
stock-adjust all keep their original writes untouched (new fields/activity-
log writes are additive, alongside them, not replacing them). Storefront
product page, search, category pages, and homepage sections render
unchanged. Orders, Checkout, Super Admin, Store Settings, Deployment
Foundation, Theme Builder, Homepage Builder, and CMS were not touched.

## Enterprise Orders Management

Upgrades the Orders module. A full read of the existing `Order` type/
repository/actions confirmed `statusHistory` (with per-entry notes) and a
bare `trackingNumber` field were **already implemented** before this pass.
Everything below is what was genuinely missing, and every new piece mirrors
an existing pattern already in this codebase (most from the Enterprise
Product & Inventory Management pass above) rather than inventing one.

### New fields (`src/types/order.ts`, additive only)

`paymentStatusHistory` (Payment Timeline — a parallel array to the existing
`statusHistory`, same shape, appended alongside `updatePaymentStatus`'s
existing write, not a new collection), `internalNotes`/`customerNotes`
(append-only note arrays), `courierName`/`dispatchDate`/`deliveryDate`
(Shipment Information — `courierName` is a new field, never repurposing the
existing `trackingNumber`), `cancellationReason`/`cancelledAt`/`cancelledBy`
(Cancellation Workflow), `refundReason`/`refundAmount`/`refundedAt`/
`refundedBy` (Refund Workflow), `returnStatus`/`returnReason`/
`returnStatusHistory`/`returnRequestedAt`/`returnResolvedAt`/
`returnResolvedBy` (Return Workflow).

### Order Timeline & Order Analytics metadata (computed, not stored)

`src/lib/orders/order-timeline.ts` merges `statusHistory` +
`paymentStatusHistory` + `returnStatusHistory` + the new Order Activity Log
into one sorted view, rendered only. `src/lib/orders/order-analytics.ts`
computes order age, fulfillment duration, delivery duration, and a "stale"
flag from existing/new fields — mirrors `inventory-math.ts`'s "pure calc
kept out of Firestore" style. Nothing new is written for either.

### Cancellation / Refund / Return Workflows

`cancelOrder()`, `initiateRefund()`, and `updateReturnStatus()` in
`orders/actions.ts` are real, enforced order-lifecycle actions — they
guard against invalid transitions (e.g. cancelling an already-delivered
order, refunding more than the order total) and update order state. **They
never touch stock.** The stock decrement happens inside Checkout's
`createGuestOrder` transaction; symmetrically restoring it here would mean
the Orders module writing to `products`/`variants` docs, taking on
Inventory's write-responsibility rather than just avoiding its files — the
same precedent the previous pass set for `reservedStock`/
`outOfStockBehavior`. The admin UI carries an explicit note that stock
isn't auto-restored and should be adjusted manually on the Inventory page.

### Order Activity Log

Mirrors `productActivityLogs` exactly, tenant-scoped
(`stores/{id}/orderActivityLogs`): records status/payment/shipment/note/
cancellation/refund/return/document-queue actions, one write alongside each
existing action's write. Feeds the computed Order Timeline on the order
detail page.

### Invoice / Packing Slip / Shipping Label (architecture only, no engine)

Mirrors the Product module's Bulk Import/Export pattern: `requestOrderDocument()`
queues an `orderDocuments` record (`status: "queued"`) for one of
`"invoice" | "packing_slip" | "shipping_label"` — no PDF rendering engine
exists yet. The existing "Print invoice" `window.print()` button is
untouched; this is purely additive alongside it.

### Order Export (architecture only, no engine)

A new `/admin/orders/export` page queues an export request
(`orderBulkOperations`, status `"queued"`) and shows history — no CSV
generation happens yet. Store-wide rather than per-order, so (like the
Product module's bulk export) it isn't written to the per-order activity
log.

### Advanced Filters

`searchAdminOrders()` additively supports `paymentStatus`/`returnStatus`
equality filters, a `createdAt` date range (`dateFrom`/`dateTo`), and an
order-number prefix search — each paired with a new composite index (or, for
the order-number search, no new index at all, since its range field and
`orderBy` field are the same). Filters stay mutually exclusive rather than
combining, to avoid an index-combinatorics blowup. The existing
`orderStatus` filter and its index are untouched.

### Verified unchanged

Existing `updateOrderStatus`/`updatePaymentStatus`/`setTrackingNumber` keep
their original writes untouched (new fields/activity-log writes are
additive, alongside them, not replacing them); `OrderActions.tsx` (status/
payment selects, tracking save, print invoice) is byte-identical. Existing
checkout (`placeGuestOrder` → `createGuestOrder`) still creates orders
unchanged. No new code path writes to `products`/`variants`. Products,
Checkout, Theme Builder, CMS, Homepage Builder, Super Admin, Store
Creation, Inventory, and Deployment Foundation were not touched.

## Enterprise Payments & Finance Foundation

This is greenfield: before this pass there was no commission, ledger,
payout, or finance concept anywhere in the codebase - only order-scoped
scalar fields (`refundAmount`/`refundedAt`/`refundedBy`, a single
overwritable value with no history of multiple partial refunds), flat
manual/instructions-based `PaymentSettings` (no provider abstraction), and
revenue dashboards (`getOrderStats`/`getRevenueTrend`/`getSalesOverview`)
that summed `order.total` rather than netting out actual refund amounts.
Every new piece below mirrors one of two patterns already proven
elsewhere: tenant-scoped audit-log collections (`orderActivityLogs`) for
per-store data, or the genuinely global `storeActivityLogs` shape (root
collection, `storeId` field, Admin-SDK-only) for platform-wide data.

### Transaction Ledger

A new tenant-scoped `transactions` collection (`stores/{id}/transactions`)
is the source of truth for payment/refund history - append-only, so unlike
the existing single-scalar `refundAmount` field, multiple events over an
order's life are all individually recorded. It hooks into the *existing*
`updatePaymentStatus`/`initiateRefund` Server Actions (one additive
`logTransaction` call each, alongside their original unchanged writes) -
this was the only way to capture a "payment received" event without
touching Checkout's `createGuestOrder`. A `payment` transaction's
`commissionAmount` is computed once via the Commission Engine's settings
and stored at write time - a deliberate exception to "compute, don't
store": a ledger entry is a historical fact that must not change if the
store's commission rate is edited later.

### Commission Engine

> **Superseded** - see [Commission & Platform Finance](#commission--platform-finance).
> Commission is now set by the Super Admin; the store's old `siteSettings/commission`
> doc is only a legacy fallback and the Store Admin can no longer edit it.

### Store Financial Summary

A new `/admin/finance` page shows Gross Sales, Net Sales, Refunds,
Commission, Pending Balance, and Available Balance - all computed on read
from the Transaction Ledger + Payout records + Commission settings
(`getStoreFinancialSummary()`), nothing new stored. "Pending balance" is
payouts already requested and still processing; "available balance" is net
earnings not yet paid out or requested. The page also hosts the
Transaction Ledger table and a Finance Report request panel.

### Super Admin Financial Dashboard

A new `/superadmin/finance` page shows Total Platform Revenue, Total
Commission, Active Stores, Pending Payouts, Monthly Revenue, and a Top
Stores list. Now built on `getPlatformAnalytics()` (see
[Commission & Platform Finance](#commission--platform-finance)): net of
reversals/refunds, one row per currency, and "Monthly Revenue" fixed (it used to
compare the Timestamp `createdAt` with a number and always showed 0).

### Payout Architecture (architecture only, no payment transfer integration)

A new root-level `payouts` collection (mirrors `storeActivityLogs` exactly
- `storeId` field, Admin-SDK-only, denied to any client SDK in
`firestore.rules`) tracks `pending → processing → paid`/`failed` status.
Only a Super Admin action ever advances a payout's status (manual button
click); nothing here calls a real payment rail.

### Finance Reports (architecture only)

Mirrors the Order/Product bulk-export pattern exactly: requesting a report
from the `/admin/finance` page queues a `financeReports` record
(`status: "queued"`) with an optional period range - no report is actually
generated yet.

### Tax Metadata (architecture only)

A new "Tax" Settings tab (`taxId`, `taxJurisdiction`, `taxRegistered`) is
purely registration/jurisdiction metadata for a future invoicing phase.
`GeneralSettings.taxRatePercent`/`taxInclusive` remain the only fields
Checkout's real tax math reads - unchanged, and not duplicated here.

### Multi-payment Provider Architecture (architecture only, no live integrations)

`src/lib/payments/provider.ts` defines a `PaymentProvider` interface
(`initiatePayment`/`verifyPayment`/`refundPayment`); six stub
implementations (Stripe, PayPal, JazzCash, EasyPaisa, Bank Transfer, COD)
share one factory (`createStubProvider`) to avoid six near-identical
classes, each returning a clearly-labeled not-yet-implemented result. A
`PAYMENT_PROVIDERS` registry maps provider id → instance. This is
deliberately isolated scaffolding - never imported by Checkout or the
existing `PaymentMethod`/`PaymentSettings` types (verified by grep).

### Verified unchanged

`updateOrderStatus`/`setTrackingNumber`/etc. are untouched;
`updatePaymentStatus`/`initiateRefund` keep their exact original writes
and error behavior, with one additive `logTransaction` call each. Existing
checkout (`placeGuestOrder` → `createGuestOrder`) and `computeOrderTotals`
were not edited at all. No new code path writes to `products`/`variants`.
Products, Inventory, CMS, Theme Builder, Homepage Builder, Deployment
Foundation, Store Creation, and Checkout were not touched.

## Enterprise Platform Hardening

No new features, no Firestore hierarchy changes, no UI redesign. Three
audits (security, performance, code-quality/reliability) surveyed the
codebase; every fix below is additive/surgical and preserves existing
behavior for legitimate input.

### Files changed

`src/middleware.ts`; `src/lib/cloudinary/folders.ts`;
`src/lib/firebase/repositories/orders.ts`; `src/app/(admin)/admin/(protected)/products/actions.ts`;
`src/types/blog-post.ts`, `src/lib/firebase/repositories/blog-posts.ts`,
`src/app/(admin)/admin/(protected)/blog-posts/actions.ts`;
`src/types/analytics-event.ts`, `src/lib/firebase/repositories/analytics.ts`,
`src/app/api/analytics/track/route.ts`, `src/app/api/analytics/heartbeat/route.ts`;
`src/app/contact/actions.ts`; `src/lib/newsletter/actions.ts`;
`firestore.indexes.json`; `src/app/(superadmin)/superadmin/(protected)/actions.ts`;
`src/app/(admin)/admin/(protected)/customers/[id]/page.tsx`;
`src/lib/utils/slugify.ts` (new, replacing `src/lib/superadmin/slugify.ts`)
and its 9 consumers (`ProductForm`/`BrandForm`/`BlogPostForm`/`CategoryForm`/
`CollectionForm`/`PageForm`/`StoreForm`/`StoreCreationWizard`/`CloneStoreDialog`);
`src/app/product-detail-2/page.tsx`; `src/components/ModalDelete.tsx`;
`src/app/(admin)/admin/(protected)/error.tsx` (new),
`src/app/(superadmin)/superadmin/(protected)/error.tsx` (new).

### Security improvements

- **Tenant-slug header spoofing (critical):** `middleware.ts` forwarded a
  client-supplied `x-tenant-slug` header untouched whenever the request host
  wasn't recognized as one of the app's own subdomains (e.g. any custom
  domain) - letting an anonymous request, including guest checkout, hijack
  tenant resolution to a different store just by setting a header. Fixed by
  unconditionally clearing the header before any trusted value is set.
- **Upload path traversal:** the image-upload API's `subfolder` field flowed
  client-controlled and unsanitized into the Cloudinary storage path.
  `buildPublicId()` now strips anything outside `[a-zA-Z0-9-]`.
- **Unvalidated negative input:** `createGuestOrder` now rejects
  non-positive/non-integer cart quantities (previously a negative quantity
  reduced the order total and *increased* stock instead of decrementing
  it); `createProduct`/`updateProduct`/`adjustProductStock` now reject
  negative price/stock/threshold values server-side.
- **Cross-tenant data leaks (undisclosed - fixed):** blog posts, analytics
  events/sessions/visitors, contact-form submissions, and newsletter
  subscribers were all root-level Firestore collections with no tenant
  field - every store admin could see and, for blog posts, edit/delete
  every other store's data. Fixed by adding a `storeId` field at write time
  and filtering every read by it (collection paths unchanged - no
  hierarchy migration). `updateBlogPost`/`deleteBlogPost` also gained an
  explicit not-found guard so a foreign-tenant post id can no longer be
  mutated. (The separate, already-documented `reviews` cross-tenant
  trade-off was left as-is, per the accepted scope for this pass.)

### Performance improvements

- Added 8 missing composite indexes for `searchProducts`'s
  default/newest/rating/price sort branches (with and without a category
  filter) - these were live queries with no matching index, meaning an
  ordinary `/category/[slug]` or `/search` page visit would throw in
  production. Added `customers (role, createdAt)` (the existing index was
  declared for a dead `users` collection nothing reads/writes) for the
  admin Customers list, which had the same gap. Added indexes for the new
  `storeId`-filtered queries above.
- `normalizeAndValidateDomains` (Super Admin store domain validation): N+1
  sequential `isDomainTaken` calls in a loop → batched `Promise.all`.
- Customer detail page: folded a 3rd independent read into the existing
  `Promise.all` instead of awaiting it first.
- **Flagged, not changed:** `getStores()`/`getInventoryProducts()` do
  unbounded full-collection reads with no `.limit()`. A real fix needs
  either new pagination UI (out of scope - no redesign) or a silent cap
  (would undercount the Super Admin dashboard/hide inventory rows - a
  correctness regression). Left as a documented scalability risk for a
  dedicated follow-up.

### Code quality

- Consolidated 6 byte-identical inline `slugify()` implementations (product/
  brand/blog-post/category/collection/page forms) plus a 7th duplicate in
  `src/lib/superadmin/slugify.ts` into one shared `src/lib/utils/slugify.ts`,
  imported by all 9 call sites.
- Removed the dead `users` Firestore index (nothing reads/writes that
  collection) and two stray debug `console.log`s.

### Reliability

- Added `error.tsx` to both `(admin)/admin/(protected)` and
  `(superadmin)/superadmin/(protected)` - previously any thrown error in
  either app fell through to the root error page, replacing the entire
  screen including the nav shell. The new segment-level boundaries render
  inside the existing `AdminShell`/`SuperAdminShell` layout, so navigation
  stays usable after a page-level error.

### Verification completed

`npx tsc --noEmit` and `npm run build` both pass cleanly (94 routes
generated, no new warnings). Confirmed via grep that every write to the
four newly-scoped collections now stamps `storeId` and every read filters
by it; confirmed no `tenantCollection()`/`adminDb().collection()` call
changed its collection path (additive fields/filters only, no hierarchy
change). Checkout, product CRUD, order actions, settings, finance, theme,
homepage, CMS, deployment, and store creation all keep their exact existing
behavior for legitimate input - only invalid input is newly rejected.

## Enterprise Customer CRM

Before this pass, `Customer` was minimal (`{uid, email, displayName?, phone?,
role, totalSpend?, orderCount?, createdAt?}`, 3 read functions, no
`actions.ts`) - and two things were true of the actual running app that
shaped every decision below: **there is no working customer authentication
anywhere** (the storefront's login/signup pages are static UI templates with
zero Firebase Auth wiring), and **the `customers` collection has zero
writers today** - it's always empty in production. Wishlist is 100%
anonymous browser localStorage, never linked to a customer account. Per an
explicit scope decision, `lastLoginAt` and Wishlist Count are schema/display
only - no fake data, no new authentication system, no new always-empty
wishlist collection invented just to backfill a number. Everything else
below is built for real, operating on whatever customer records exist.

### Guest customers are computed, not stored

Because real registered accounts don't exist in practice yet, but guest
checkout does, and the task requires a "Guest" status, guest customers are
**virtual rows computed from Orders at read time** (grouped by `guestEmail`,
via `getGuestCustomers()`) - never written preemptively. A guest only gets a
real `customers/{email}` Firestore doc the first time an admin actually acts
on them (tags/notes/status/GDPR), via `getOrCreateCustomerDoc()`; merely
viewing a guest's profile (`resolveCustomerForDisplay()`) never writes
anything. The admin route id convention (`guest-<encoded email>`) stays
stable across that transition. This satisfies "compute on read where
possible" and "do not duplicate data" without any Checkout change.

### Customer Profile

Additive `Customer` fields: `status` (`active|blocked|deleted|guest`,
undefined treated as `active` for pre-existing docs), `tags: string[]`,
`internalNotes` (mirrors `Order.internalNotes`' append-only shape),
`lastLoginAt` (schema only, see above). Multiple addresses (existing
`customers/{uid}/addresses` subcollection) and registration date (existing
`createdAt`) already satisfied this requirement untouched.

### Customer Analytics (computed on read, `src/lib/customers/analytics.ts`)

Total Orders, Total Spend, Avg Order Value, Lifetime Value, and Last
Purchase are all derived from the customer's own orders in memory (spend
nets out each order's existing `refundAmount` - no Transaction Ledger query
needed). Total Reviews comes from a new read-only `getReviewsByUserId()`
in `reviews.ts`. Wishlist Count is `null` ("not trackable") rather than a
fake zero.

### Customer Timeline (`src/lib/customers/timeline.ts`)

Merges registration, one entry per order, payments/refunds (flattened
from each order's existing `paymentStatusHistory` - no new query), reviews,
and the new Customer Activity Log - mirrors `order-timeline.ts`'s exact
computed-not-stored style.

### Customer Segments (computed on read, `src/lib/customers/segments.ts`)

New, Returning, VIP, High Spender, Inactive, and Newsletter (checked
against the tenant-scoped `newsletterSubscribers` collection from the
Finance/Hardening passes) are all real, computed from analytics + a cheap
single-doc lookup. Abandoned Cart is **architecture only** per the task -
the type exists, detection always returns false (no server-side cart-
abandonment tracking exists yet).

### Customer Tags, Internal Notes, Customer Status

New `customers/actions.ts` (didn't exist before): `updateCustomerTags()`
(comma-separated input, mirrors `ProductForm`'s tag UI), `addCustomerNote()`
(mirrors `Order`'s `addInternalNote`), `updateCustomerStatus()`. All three
work identically for real and guest-derived customers (the same doc-id
string, whether a uid or an email) and log to the new Customer Activity Log.

### Customer Activity Log (mirrors `orderActivityLogs` exactly)

New tenant-scoped `customerActivityLogs` collection
(`{id, customerId, action, actorUid, meta?, createdAt?}`), feeds the
Timeline above.

### Export Architecture (CSV/Excel, architecture only)

New `/admin/customers/export` page mirrors `orders/export` exactly: a
`customerExportOperations` collection, `queueCustomerExport()` writes a
`"queued"` record only - no real file-generation engine.

### GDPR Foundation (architecture only)

New `gdprRequests` collection + `gdpr-service.ts`: `requestCustomerDataExport()`
queues a record only (no data package generated yet); `requestCustomerDeletion()`
queues a record **and** soft-deletes the customer's own profile
(`status: "deleted"`) - the customer's Orders/Reviews are legal/business
records and are explicitly not touched; `deactivateCustomer()` sets
`status: "blocked"`. All three log to the Activity Log and appear in a
GDPR history panel on the customer detail page.

### Verified unchanged

`getCustomers`/`getCustomerById`/`getCustomerAddresses`/`getCustomerCount`
keep their exact original signatures/behavior (only their internal
timestamp-handling was made consistent with every other repository via a
small `customerDocData()` helper - Customer uses `uid` not `id`, so
`docData()` couldn't be used directly). Only new, read-only functions were
added to `orders.ts`/`reviews.ts` - no Order/Review workflow logic changed.
Products, Checkout, Finance, Theme Builder, Homepage Builder, CMS, Super
Admin, and the Firestore hierarchy were not touched.

## Public SaaS Website

A new public marketing site for the platform itself (not any tenant's
store), living at `/platform/*` - reachable on any host, the same mechanism
already used by `/superadmin` (per `middleware.ts`'s own comment: "The Super
Admin app is reachable at /superadmin regardless of host").

### Why `/platform` and not the bare domain root

The task's page list (Home, About, Privacy, Terms, Contact, FAQ) collides
directly with existing *tenant storefront* routes at those same paths
(`src/app/about/page.tsx`, `/privacy`, `/terms`, `/contact`, `/faq`, and `/`
itself is the tenant homepage). Reusing them would silently replace every
store's own pages. `src/app/layout.tsx` is also the app's one and only root
layout - Next.js always wraps every route in it, so a marketing page can
never be technically separated from the storefront's chrome by nesting
alone. Both constraints are solved without touching tenant resolution or
store rendering at all: a new `/platform` route segment (§1), and a
precedented one-line suppression of the storefront chrome on that path (§2)
- the exact same pattern this codebase already used to hide `AnnouncementBar`/
`WhatsAppButton` on `/admin` routes.

### 1. New route group: `src/app/(marketing)/platform/`

Own nested `layout.tsx` renders a new, self-contained `MarketingHeader`/
`MarketingFooter` (`src/components/marketing/`) - no tenant/theme/menu
dependency. Pages: Home (`page.tsx`), Features, Themes (renders the real
`THEME_PRESETS` from `src/lib/themes/theme-presets.ts` - the actual 4
production themes, not duplicated data), Pricing (content only, no
billing), How It Works, FAQ, About, Privacy, Terms, Contact, Book a Demo,
and a Login Gateway (`/platform/login` - two links, `/admin/login` and
`/superadmin/login`, no auth logic of its own). Each page exports its own
`metadata` so it overrides the root layout's `{title:"Admin"}` no-tenant
default.

### 2. Storefront-chrome suppression (the only edits to shared files)

`AnnouncementBar.tsx`/`WhatsAppButton.tsx`: their existing `isAdminRoute`
check now also matches `/platform`. `SiteHeader.tsx`: one added line
(`if (pathname?.startsWith("/platform")) return null;`) next to its
existing `/home-2` check. `Footer.tsx`: one added `usePathname()` call +
the same early return. `layout.tsx`, `ClientProviders.tsx`, `middleware.ts`,
and `tenant/current.ts` were not touched at all.

### 3. Book a Demo → tenant-independent, CRM-ready architecture

New root-level `bookDemoRequests` collection (`src/types/book-demo-request.ts`,
`src/lib/firebase/repositories/book-demo-requests.ts`) - genuinely
tenant-independent (no `tenantCollection()`/`getCurrentTenant()` call
anywhere in the path, since this is about prospective platform customers,
not any existing store). `status` (`new|contacted|converted|archived`) and
`crmSynced: boolean` exist purely so a *future* CRM integration has fields
to update - nothing reads or syncs them yet, and no Super Admin UI was
added to view these (that would start the CRM integration this task
explicitly says not to build). `firestore.rules`: admin-SDK-only, same
posture as `storeActivityLogs`/`payouts`.

### Files changed

New: `src/app/(marketing)/platform/**` (12 pages + layout + Book Demo
actions/form), `src/components/marketing/MarketingHeader.tsx` +
`MarketingFooter.tsx`, `src/types/book-demo-request.ts`,
`src/lib/firebase/repositories/book-demo-requests.ts`. Modified (additive
one-liners only): `src/components/AnnouncementBar.tsx`,
`src/components/WhatsAppButton.tsx`, `src/app/SiteHeader.tsx`,
`src/shared/Footer/Footer.tsx`, `firestore.rules`.

### Verification

`npx tsc --noEmit` and `npm run build` both pass cleanly - all 12
`/platform/*` routes present in the build output alongside every existing
route unchanged (`/`, `/about`, `/contact`, `/faq`, `/privacy`, `/terms`,
`/admin/*`, `/superadmin/*`). Confirmed via `git diff` that `layout.tsx`,
`ClientProviders.tsx`, `middleware.ts`, and `tenant/current.ts` have zero
changes from this task, and that the 4 chrome-guard files each received
only a 1-4 line additive diff.

### Future integration points

A future CRM module would: read `bookDemoRequests` (add a Super Admin view/
repository getters), set `crmSynced`/`status` as leads are processed, and
optionally sync to an external CRM via a queued-job pattern (mirroring the
"architecture only" queue services already used elsewhere - `order-bulk-service.ts`,
`customer-export-service.ts`, `finance-report-service.ts`). None of that is
implemented here, per the task.

## Public SaaS Website — Routing Integration

Follow-up to the Public SaaS Website task above: the marketing site now
renders at `/` (the true root domain / localhost with no tenant resolved)
instead of only at `/platform`. Pure routing integration - no `/platform`
page, layout, or component was rebuilt or duplicated; `src/app/page.tsx`
now imports and reuses them directly.

### What changed

- **`src/app/page.tsx`**: the existing `PageHome` Server Component now
  calls `getCurrentTenant()` (the same non-throwing getter already used by
  `layout.tsx`) as its first step. If no tenant resolves, it returns
  `<PlatformLayout><PlatformHomePage /></PlatformLayout>` - both imported
  directly from `(marketing)/platform/layout.tsx` and `(marketing)/platform/page.tsx`,
  which are otherwise completely unmodified. If a tenant resolves, every
  existing line of the tenant storefront homepage runs exactly as before,
  now inside that branch - zero behavior change for tenant domains. A new
  `generateMetadata()` reuses the `/platform` page's own `metadata` export
  when there's no tenant (preserving real SEO title/description instead of
  the root layout's `{title:"Admin"}` no-tenant fallback), and defers to
  the existing tenant-based metadata logic otherwise.
- **`AnnouncementBar.tsx`, `WhatsAppButton.tsx`, `SiteHeader.tsx`,
  `Footer.tsx`**: each already suppressed itself on `/admin` and
  `/platform` routes (from the previous task). One more condition was
  added to each - `pathname === "/" && !tenantId` (tenant id read via the
  existing `useTenantId()` context hook) - so the storefront's cart/nav/
  WhatsApp/announcement-bar chrome doesn't wrap the marketing content when
  it renders at the bare root. This only changes behavior for "/" with no
  tenant; every tenant domain's "/" keeps its exact existing chrome
  (non-empty tenant id), and `/admin`/`/superadmin` are unaffected (neither
  condition changed for them).
- **`MarketingHeader.tsx`**: its "Home" nav link and logo link changed from
  `/platform` to `/` - the one piece of "routing indirection that only
  existed because pages were under /platform." Every other nav link
  (Features/Themes/Pricing/etc.) is unchanged, since those pages still
  live at their existing `/platform/...` paths.

### Not touched

`middleware.ts`, `src/lib/tenant/current.ts`, `ClientProviders.tsx`, every
`/platform/*` page and layout file, Store Admin, Super Admin, Firestore
rules/indexes, provisioning, deployment, theme installer. No new files
were created.

### Verification

`npx tsc --noEmit` and `npm run build` both pass cleanly - `/` and every
`/platform/*` route (still independently reachable) appear in the build
output unchanged in count, alongside `/admin/login` and `/superadmin/login`.
Confirmed via `git diff` that `middleware.ts`, `tenant/current.ts`, and both
`/platform` page/layout files have zero changes from this task. Live
browser verification of the no-tenant "/" branch wasn't performed in this
environment (no live Firestore data to resolve "no tenant" against
locally, since the dev fallback in `tenant/current.ts` resolves to the
first available store when `DEV_TENANT_SLUG` is unset) - this should be
smoke-tested against a real deployment before relying on it in production.

## Platform Domain vs. Tenant Domain Routing

Follow-up to the two Public SaaS Website tasks above: the platform/tenant
distinction now lives in `middleware.ts` itself (previously it lived only
in `src/app/page.tsx` checking tenant at render time), and every marketing
page is reachable at its bare path (`/features`, `/pricing`, `/themes`,
`/how-it-works`, `/faq`, `/about`, `/privacy`, `/terms`, `/contact`,
`/book-demo`, `/login`) instead of under a `/platform` prefix. No page,
layout, or component under `(marketing)/platform/` was moved, rebuilt, or
duplicated - middleware rewrites the bare path to the existing file.

### Platform domain flow

A request's host is now classified as the **platform domain** when it's
`NEXT_PUBLIC_ROOT_DOMAIN` itself, `www.` + that domain, or `localhost`/
`127.0.0.1` with no `DEV_TENANT_SLUG` configured - all pure string
comparison, no Firestore lookup (same Edge-safe constraint the existing
subdomain check already had). For those hosts, `middleware.ts` rewrites
`/` → `/platform` and `/{slug}` → `/platform/{slug}` for the known
marketing slugs above, entirely server-internally - the browser's address
bar and `usePathname()` still show the bare path. `/superadmin/*` is
unaffected (its existing host-independent bypass, untouched, still runs
first).

### Tenant domain flow

A request's host is the **tenant domain** case whenever the existing
subdomain check (`{slug}.ROOT_DOMAIN`) resolves a `slug` - completely
unchanged logic. That branch now returns immediately after setting the
tenant header, before any platform-domain check runs, so a tenant's `/`,
`/admin`, `/about`, `/privacy`, `/terms`, and `/contact` all keep resolving
to their existing tenant storefront/Store Admin pages exactly as before -
these routes were never touched. As an explicit safety net, a tenant domain
visiting `/platform/*` directly now redirects to `/` instead of rendering
the marketing site. A tenant's *custom* domain (e.g. a store's own
`glamix.com`) is unaffected by any of this new logic - middleware still
can't (and doesn't try to) look up `domains[]` at the Edge, so that
resolution continues exactly as before, server-side in `tenant/current.ts`.

### Chrome-suppression simplified

The 4 shared components that hide storefront chrome on the marketing site
(`AnnouncementBar`, `WhatsAppButton`, `SiteHeader`, `Footer`) previously
checked `pathname.startsWith("/platform")`, which stopped working once
URLs went bare (a middleware rewrite is invisible to the client's
`usePathname()`). They now check `!tenantId` (via the existing
`useTenantId()` context hook) instead - correct in every case, since no
tenant ever resolves on the platform domain regardless of which marketing
path was requested or whether it was rewritten. `/admin`'s pre-existing
check (only on `AnnouncementBar`/`WhatsAppButton`, which already had it) is
kept as-is; `/superadmin` was added defensively to all 4, since that path
is reachable on any host including a tenant's own domain.

### Files changed

`src/middleware.ts` (platform-domain detection + rewrite + tenant-domain
`/platform` redirect guard); `src/components/AnnouncementBar.tsx`,
`src/components/WhatsAppButton.tsx`, `src/app/SiteHeader.tsx`,
`src/shared/Footer/Footer.tsx` (guard condition simplified to `!tenantId`);
`src/components/marketing/MarketingHeader.tsx`,
`src/components/marketing/MarketingFooter.tsx`, and the 3 internal CTA
links in `(marketing)/platform/page.tsx`/`pricing/page.tsx`/`contact/page.tsx`
(hrefs updated from `/platform/...` to the new bare canonical paths - no
content/copy/structure changes).

### Not touched

`src/app/page.tsx`, `tenant/current.ts`, every `(marketing)/platform/*`
page/layout file's content, Store Admin, Super Admin, Firestore rules/
indexes, provisioning, and the theme installer.

### Verification

`npx tsc --noEmit` and `npm run build` both pass cleanly. `/features`,
`/pricing`, `/themes`, etc. correctly do **not** appear as new routes in
the build output (they're rewrites, not files) - only the existing
`/platform/*` routes remain, unchanged, alongside every tenant storefront
route (`/`, `/about`, `/contact`, `/faq`, `/privacy`, `/terms`), `/admin/*`,
and `/superadmin/*`. Confirmed via `git diff` that `tenant/current.ts`,
`src/app/page.tsx`, Store Admin/Super Admin files, Firestore rules/indexes,
and every `(marketing)/platform/*` page/layout file have zero content
changes from this task - only `middleware.ts`, the 4 chrome guards, and a
handful of `href` values changed. As with the prior two routing tasks, a
full live-domain smoke test (verifying the actual `NEXT_PUBLIC_ROOT_DOMAIN`
comparison and a real tenant subdomain/custom domain side by side) wasn't
possible in this sandboxed environment - recommend verifying against a
real deployment before relying on it in production.

## Enterprise Firestore Index Management & Graceful Query Recovery

Every Firestore query across the repository layer was audited against the
existing `firestore.indexes.json`. Most "enterprise module" collections
(Order/Product/Customer Activity Logs, Transactions, Payouts, Order
Documents, GDPR Requests, Blog Posts, Analytics, Store Activity Logs)
already had their composite index declared - the real gaps were in older
catalog/CMS repository functions. No business logic, filter behavior, or
UI changed anywhere in this pass - only two things were added: missing
index declarations, and a query wrapper that stops a missing/still-building
index from ever crashing a page.

### Generated indexes

New entries added to `firestore.indexes.json` (nothing existing was
changed or removed):

- `categories`, `brands`, `collections`: `isDeleted ASC, order ASC` - fixes
  `getAllXForAdmin(includeDeleted=false)`, which Firestore's leftmost-prefix
  rule blocked from using the existing `isActive+isDeleted+order` index
  (that query never filters on `isActive`).
- `products`: `isDeleted ASC, trackInventory ASC` (`getInventoryProducts`),
  `status ASC, isDeleted ASC, nameLower ASC` (`searchProductsByName`),
  `isDeleted ASC, status ASC, nameLower ASC` (admin search with both a
  status filter and a text search), `isDeleted ASC, categoryIds CONTAINS,
  updatedAt DESC` and `isDeleted ASC, brandId ASC, updatedAt DESC` (admin
  search filtered by category/brand).
- `products`: 8 new entries covering the storefront's `brandId`/`badge==sale`
  filters crossed with each of the 4 existing sort modes (default/newest/
  rating/price) - the realistic single-facet combinations. The `inStock`
  filter's interaction with sort was left alone: Firestore requires an
  inequality filter's field to be the first `orderBy`, and the current code
  combines `stock > 0` with sorts that orderBy a different field first -
  that's an invalid-query shape no index can fix (a pre-existing query
  construction issue, not a missing-index one, and out of scope as
  "business logic" for this pass).

Every other collection named in the task (Store/Order/Product Activity
Logs, Finance, Transactions, Analytics, Customers, Blog, Orders, Deployment,
Domains, Backup) already had a correct index declared. Notifications has no
query at all (`getNotificationsSettings()` is a single fixed-doc read) and
needs no index.

### Recovery strategy

New `src/lib/firebase/repositories/safe-query.ts` exports `safeQuery(label,
fallback, fn)` - runs `fn()`, and if it throws Firestore's
`FAILED_PRECONDITION` (missing or still-building composite index, detected
by gRPC code `9` or a `"requires an index"` message match), logs the error
and returns `fallback` instead of throwing. Any other error (permission-
denied, network, a genuinely malformed query) is rethrown untouched - only
the specific "missing index" failure mode is treated as recoverable.

Applied to every function across 22 repository files that runs a composite
query (2+ `where()` clauses, or `where()` + `orderBy()` on a different
field, or an `array-contains`/`array-contains-any` combined with anything)
- both already-indexed and previously-missing ones, since a newly deployed
index also needs real time to finish building before it's usable. Each
wrap is the same shape: the query-building logic (conditional `.where()`
branches) is untouched outside the wrapper; only the final `.get()`/
`.count().get()` + result-shaping is moved inside a `safeQuery(...)` call,
returning the function's own natural empty value (`[]`, `{items: [], total:
0, totalPages: 1}`, `null`, etc.). Simple single-field queries and plain
`.doc(id).get()` reads (the majority of every repository) are untouched -
Firestore auto-indexes those, so they can't throw this error.

### Error boundaries (resolved by construction)

Since a missing index can no longer throw past the repository layer, it
never reaches any page-level `error.tsx` (added in an earlier hardening
pass for `(admin)/(protected)` and `(superadmin)/(protected)`) in the first
place - the calling Server Component just receives an empty result and
renders its existing empty-state JSX (e.g. "No activity yet"). No page,
action, or component file needed to change for this requirement - it falls
out directly from the recovery strategy above.

### Affected files

New: `src/lib/firebase/repositories/safe-query.ts`. Modified (additive
`safeQuery` wrapping only, no logic changes): `store-activity-logs.ts`,
`order-activity-logs.ts`, `product-activity-logs.ts`,
`customer-activity-logs.ts`, `transactions.ts`, `payouts.ts`,
`order-documents.ts`, `gdpr-requests.ts`, `analytics.ts`, `blog-posts.ts`,
`homepage-sections.ts`, `banners.ts`, `testimonials.ts`, `faqs.ts`,
`page-sections.ts`, `orders.ts`, `products.ts`, `customers.ts`,
`reviews.ts`, `categories.ts`, `brands.ts`, `suppliers.ts`,
`collections.ts` (all under `src/lib/firebase/repositories/`), plus
`firestore.indexes.json`. No page, Server Action, or component file changed.

### Deployment instructions

Index declarations only take effect once deployed and built:

```bash
firebase deploy --only firestore:indexes
```

Newly created indexes take real time to finish building (visible as
"Building" in the Firebase console) before Firestore will actually serve
queries through them - until then, `safeQuery` is what keeps the affected
pages rendering with an empty state instead of erroring. Re-run the same
deploy command any time a new composite query is added elsewhere in the
app, and add the matching wrapped-query pattern from this pass for it.

## Platform UI & Architecture Polish

Production-quality pass over the Platform marketing website (`/` and its
public sub-pages, served on the root domain) plus a small set of
architecture-hardening fixes to the storefront-chrome suppression pattern.
No tenant resolution, authentication, Firestore hierarchy, Store Admin,
Super Admin, Products, Orders, Finance, CMS, Themes, or Deployment business
logic was touched.

### Architecture cleanup

- **`TopBar` suppression gap closed.** Every other chrome component
  (`AnnouncementBar`, `WhatsAppButton`, `SiteHeader`, `Footer`) already
  self-suppressed via a `usePathname()`/`useTenantId()` guard; `TopBar` was
  the one exception, suppressing only via its own `topBar?.enabled` data
  flag. That happened to be `false` in `DEFAULT_THEME` (so it was already
  inert on the platform domain), but gave no protection on a real tenant's
  `/superadmin` view. `TopBar` now also checks the same guard, restricted
  to `/superadmin` only (no new `/admin` behavior introduced, matching the
  precedent already set by `SiteHeader`/`Footer`).
- **De-duplicated the repeated guard condition.** `AnnouncementBar`,
  `WhatsAppButton`, `SiteHeader`, `Footer`, and now `TopBar` each rebuilt a
  near-identical `pathname?.startsWith(...) || !tenantId` expression. A new
  shared hook, `src/lib/tenant/useChromeSuppressed.ts`, centralizes this
  logic (`includeAdmin` opt-in per component, preserving each component's
  own pre-existing `/admin` behavior exactly).
- **`ClientProviders.tsx`'s render tree shape was deliberately left
  unchanged.** `src/app/layout.tsx` documents that conditionally omitting
  the Redux `Provider`/theme injection based on runtime state previously
  caused a real React/RSC reconciliation crash under a Server Action. The
  Platform site's own Book Demo form uses a Server Action, so this class of
  bug is directly reachable there too - `ClientProviders` renders the
  identical component tree for every request, tenant or not, and chrome
  suppression stays purely leaf-level (each component returning `null`),
  exactly as before.
- Verified no cross-layout rendering exists: the platform's own
  `(marketing)/platform/layout.tsx` only ever renders `MarketingHeader`/
  `MarketingFooter`; no platform page imports any storefront/admin
  component; `/admin` and `/superadmin` are unaffected by any change here.

### Marketing site redesign

The Platform home page (`src/app/(marketing)/platform/page.tsx`) is now a
composition of focused, reusable section components under
`src/components/marketing/`: `HeroSection`, `FeatureGrid`, `StatsBand`,
`DashboardPreview`, `ThemesTeaser`, `VideoPlaceholder`,
`TestimonialsSection`, `FaqTeaser`, `PricingTeaser`, `CallSchedulingSection`.
Notable content decisions, made to avoid fabricating data that doesn't
exist yet:

- **Statistics** are capability facts ("Multi-tenant", theme count pulled
  live from `THEME_PRESETS`, "2 dedicated admin panels", "Commission-based")
  rather than invented customer-count/SLA numbers.
- **The dashboard preview** is an abstract, `aria-hidden` CSS/div mockup
  (browser-chrome bar, sidebar skeleton, stat tiles, chart placeholder) -
  never a fabricated screenshot of the real product.
- **The video section** is an explicit, always-visible "coming soon"
  placeholder that links through to Book a Demo, not a dead end.
- **Testimonials** are explicitly labeled "Illustrative examples of what
  stores can expect on the platform," attributed to a role/persona icon
  rather than a fabricated named customer.
- `themes/page.tsx` now surfaces previously-unused `ThemePreset` fields
  (typography label row, ordered `homepageSections` chip list, one seed
  testimonial/FAQ per preset) instead of just color swatches.
- `pricing/page.tsx` restructured into a proper card layout with a
  highlighted "Commission-based" callout (still no invented number) and a
  no-fee checklist.
- `faq/page.tsx` (and a new homepage FAQ teaser) now use the existing,
  reusable `src/components/AccordionInfo.tsx` instead of an always-expanded
  static list; the shared question/answer data now lives in
  `src/lib/marketing/faq-data.ts` so the full page and the teaser can't
  drift apart.

### UX / SEO

- `src/app/(marketing)/platform/error.tsx` - platform-scoped error boundary
  (renders inside the platform layout, so header/footer stay visible).
- Every platform page's `metadata` export now includes `openGraph`,
  `twitter`, and `alternates.canonical`; `/privacy` and `/terms` are also
  marked `robots: { index: false }`.
- `src/app/layout.tsx` now sets `metadataBase` (scoped to the `!tenantId`
  branch only, via `src/lib/marketing/site-url.ts`) so relative canonical/
  OG URLs resolve correctly - no change to tenant-store metadata.
- `src/app/(marketing)/platform/opengraph-image.tsx` - one dynamic
  `ImageResponse`-based OG image shared across all platform pages.
- `src/app/sitemap.ts` / `src/app/robots.ts` (new, app-root Next.js
  conventions) - scoped strictly to the platform's own canonical URLs;
  tenant storefronts are a separate, unrelated SEO surface and are not
  enumerated here.
- JSON-LD: `Organization` schema in the platform layout (site-wide),
  `FAQPage` schema on `faq/page.tsx`.
- No `loading.tsx` was added: confirmed no platform page performs async
  data fetching that would benefit from one (documented as a
  considered-but-unnecessary item rather than added as dead code).

### Performance

- New marketing components that take array/list props (`FeatureGrid`,
  `ThemesTeaser`, `TestimonialsSection`) are wrapped in `React.memo`.
- `framer-motion` (already a project dependency, previously only used for
  the product-image lightbox) is reused for scroll-reveal/stagger
  animations - no new bundle weight added.
- No large images were introduced - the dashboard preview and video
  placeholder are pure CSS/`div` constructions; the one real image
  surface (`opengraph-image.tsx`) is server-rendered via `next/og`, never
  shipped to the client bundle.
- `ClientProviders`' tree shape is unchanged (see Architecture cleanup) -
  the one bundle-size lever this pass deliberately does not pull, for the
  documented RSC-reconciliation-safety reason.

### Firestore composite-index re-audit

This pass adds zero new Firestore reads (confirmed via `grep` across every
new/modified file) - the marketing site's only Firestore write,
`submitBookDemoRequest`, is untouched. The exhaustive composite-index audit
from the immediately preceding task already covers every repository query;
no new `firestore.indexes.json` entry was needed here.

### Verification steps

1. `npx tsc --noEmit` - clean.
2. `npm run build` - clean (109 routes generated, including new
   `/sitemap.xml`, `/robots.txt`, and `/platform/opengraph-image`).
3. Confirmed via `grep` that no leftover `pathname`/`tenantId` references
   remain in the components refactored to use `useChromeSuppressed`.
4. Confirmed via `git status` that this pass touched zero
   `src/lib/firebase/repositories/*` files.

### Remaining future enhancements

- Replace the illustrative testimonials and abstract dashboard mockup with
  real customer quotes and product screenshots once available.
- Replace the video placeholder with a real recorded walkthrough.
- Consider per-page dynamic OG images (currently one shared image across
  all platform pages) if per-page social preview differentiation becomes
  a priority.

## Store Launch Experience (First-Time Onboarding)

A first-run onboarding wizard for new Store Admins, built entirely as a new,
additive layer - no existing settings data model, business logic, or
admin/tenant architecture was changed. A Store Admin previously landed on
`/admin` right after login with no guidance; there is now a dedicated setup
wizard plus a dashboard prompt pointing to it until the store is launched.

### What it does

- **Welcome screen** → **Business Setup Wizard** (Brand Information, Logo/
  Favicon, Store Contact Information, Currency & Timezone, Shipping
  Configuration, Payment Configuration, Social Links, SEO Basics) →
  **Launch Checklist** with a computed **Store Health Status** panel and a
  **Launch Store** action. A **Dashboard Welcome Card** links into the
  wizard until launched, then disappears.
- Every step **reuses an existing repository/action - none of the settings
  logic is duplicated**: Brand/Contact/Currency/Social/SEO all call the
  existing `updateGeneralSettings` (`(admin)/settings/actions.ts`); Shipping
  calls the existing `updateShippingSettings`; Payment calls the existing
  `updatePaymentSettings`; Logo/Favicon calls the existing `updateTheme`
  (`(admin)/theme/actions.ts`) and reuses the existing `ImageUploader`
  component + Cloudinary upload pipeline unchanged.
- **Progress persistence & resume later**: a new tenant-scoped subcollection,
  `stores/{id}/onboarding/state` (one doc), mirrors the exact access pattern
  already used by `siteSettings` (`tenantCollection()` + `docData()` +
  `stripUndefined()` + a `DEFAULT_*` fallback constant). It records
  `completedSteps` and `currentStep`; reopening `/admin/onboarding` resumes
  exactly where the admin left off, and any completed step can be revisited
  from the step list.
- **Launch Store** sets `onboarding.launchedAt` only - it does not touch
  `Store.status` (already `"active"` from creation) or any tenant/business
  state, since there is no "unlaunched" state to transition out of.
- Steps are not sequentially gated - any completed step can be revisited,
  and "Launch Store" is always clickable regardless of checklist
  completion, matching common real-world SaaS onboarding UX.

### Files changed

New: `src/types/onboarding.ts`,
`src/lib/firebase/repositories/onboarding.ts`,
`src/app/(admin)/admin/(protected)/onboarding/page.tsx`,
`.../onboarding/OnboardingWizard.tsx`, `.../onboarding/actions.ts`
(`saveOnboardingStep`, `launchStore` - the only two new mutating
functions), `.../onboarding/health.ts` (`computeStoreHealth`, a pure,
storage-free completeness check), `.../onboarding/steps/*.tsx` (10 step
components + a shared `WizardStepShell`), `src/components/admin/OnboardingWelcomeCard.tsx`.

Modified (additive only): `src/app/(admin)/admin/(protected)/page.tsx` -
one new fetch (`getOnboardingProgress()`) added to the existing
`Promise.all`, and one new conditional card rendered above the existing
stat grid. No other line in that file changed.

Not touched: `Store` type/schema, tenant resolution, authentication,
`middleware.ts`, Products/Orders/Finance/CMS business logic, the Super
Admin provisioning flow, or any existing settings/theme repository or
action (only called, never modified).

### Verification

1. `npx tsc --noEmit` - clean.
2. `npm run build` - clean; `/admin/onboarding` generated alongside every
   existing route with no new errors.
3. Confirmed via diff that `(admin)/(protected)/page.tsx`'s only changes
   are the one new fetch and one new card - the stat grid, low-stock panel,
   revenue chart, and top-sellers list are byte-identical to before.
4. Confirmed no existing settings/theme action or repository file was
   modified - only imported and called from the new wizard steps.

## Enterprise Deployment & Domain Management Module

Rounds out the Super Admin's domain/deployment surface. Everything here
was previously "architecture only" per the codebase's own comments
(`Store.domains`/`domainSettings`, the single-snapshot `DeploymentMetadata`
doc, `setPrimaryDomain`) - this adds the missing capabilities without
touching tenant resolution, authentication, provisioning, URL generation,
or any Store Admin/Products/Orders/Finance/CMS/Themes business logic.

### Deployment Architecture

`src/lib/deployment/` mirrors the existing payments provider-registry
pattern (`src/lib/payments/provider.ts`/`provider-registry.ts`/
`stub-provider.ts`): a `DeploymentProvider` interface
(`verifyDomain(hostname)`, `triggerDeployment(storeId)`), a shared
`createStubDeploymentProvider(id, displayName)` factory, one-line concrete
stubs (`providers/vercel.ts`, `providers/cloudflare.ts`), a `DEPLOYMENT_PROVIDERS`
registry map, and `getActiveDeploymentProvider()` - a single swap point
(mirroring `getWelcomeEmailService()`) currently returning the Vercel stub.
Unlike the payments registry (zero consumers), this one is genuinely
exercised: the new `reverifyDomain`/`triggerDeployment` Super Admin actions
call through it and write the (clearly-labeled, not-yet-implemented) result
into Firestore - swapping in a real Vercel/Cloudflare integration later is
a change to `provider-registry.ts` alone, no caller changes.

Deployment logs are a new, minimal-read architecture:
`src/types/deployment-log.ts` + `src/lib/firebase/repositories/
deployment-logs.ts` (`logDeploymentEvent`/`getDeploymentLogs`), a
`stores/{id}/deploymentLogs` subcollection mirroring `deployment-
metadata.ts`'s direct-by-id access pattern - single `orderBy("createdAt",
"desc").limit(n)` query, no composite index needed. Deployment *status
history* reuses the existing root-level `storeActivityLogs` audit trail
instead of a second collection - `StoreActivityAction` gained four
additive members (`domain_removed`, `domain_reverified`,
`primary_domain_changed`, `deployment_status_changed`).

Deployment and domain health are pure, zero-read computed functions
(`src/lib/deployment/health.ts`) derived from data already fetched for the
page - no new stored field.

### Domain Management

- **Wildcard subdomain support** - unchanged, reuses the existing
  `getPlatformBaseUrl()`/`buildTenantUrl()` platform-URL architecture as-is;
  `src/lib/deployment/dns-instructions.ts` documents the wildcard DNS
  record a platform operator needs (`getWildcardDnsInstructions`).
- **Custom domain DNS guidance** - `getCustomDomainDnsInstructions(hostname,
  platformBaseUrl)`, a pure CNAME-record suggestion, shown in a new
  expandable "DNS setup" block per domain.
- **Domain verification/SSL status, primary switching** - unchanged fields
  (`DomainSetting.dnsStatus`/`sslStatus`/`isPrimary`), still architecture-
  only for the actual check; `setPrimaryDomain` (existing, behavior
  unchanged) now also writes a `primary_domain_changed` activity entry.
- **Domain removal** (new) - `removeDomain(storeId, hostname)` reuses
  `syncDomainSettings` (already drops entries for hostnames no longer
  present) rather than duplicating that reconciliation, and auto-promotes
  the first remaining domain to primary if the removed one was primary.
- **Domain re-verification** (new) - `reverifyDomain(storeId, hostname)`
  calls the active deployment provider's `verifyDomain()` and persists the
  result.
- **Domain health** (new) - `computeDomainHealth()` badge
  (healthy/degraded/unhealthy/unknown) per domain.

### Files Changed

New: `src/lib/deployment/provider.ts`, `stub-provider.ts`,
`provider-registry.ts`, `providers/vercel.ts`, `providers/cloudflare.ts`,
`dns-instructions.ts`, `health.ts`; `src/types/deployment-log.ts`;
`src/lib/firebase/repositories/deployment-logs.ts`;
`src/lib/superadmin/activity-labels.ts`; `(superadmin)/(protected)/
DomainManagementPanel.tsx`, `DeploymentPanel.tsx`.

Modified (additive only): `src/types/store-activity-log.ts` (4 new union
members), `(superadmin)/(protected)/actions.ts` (3 new exports -
`removeDomain`, `reverifyDomain`, `triggerDeployment` - plus one added line
in the existing `setPrimaryDomain`), `StoreDetailsTabs.tsx` (inline
Domains/Deployment tab JSX replaced with the two new panel components,
`ACTIVITY_LABELS` moved to the new shared file to avoid a circular import),
`[id]/edit/page.tsx` (one new `getDeploymentLogs` fetch, `getRecentActivity`
limit bumped from 10 to 20).

Not touched: `middleware.ts`, tenant resolution, authentication,
`deployment-provisioner.ts` (initial-snapshot provisioning, unrelated to
ongoing management), `base-url.ts`/`tenant-url.ts` (consumed, not
modified), Store Admin, onboarding, Products/Orders/Finance/CMS/Themes,
Firestore rules/hierarchy.

### Verification

1. `npx tsc --noEmit` - clean.
2. `npm run build` - clean; `/superadmin/[id]/edit` builds with the two new
   panels, no new composite index required (confirmed the `deploymentLogs`
   query is a single-field `orderBy`, same shape as already-indexed
   patterns).
3. Confirmed `DEPLOYMENT_PROVIDERS`/`getActiveDeploymentProvider()` are
   actually called (by `reverifyDomain`/`triggerDeployment`), unlike the
   payments registry's zero consumers.
4. Confirmed `removeDomain`/`reverifyDomain`/`triggerDeployment`/
   `setPrimaryDomain` all start with `requireSuperAdmin()` and call
   `revalidateStoreList()`, matching every existing action in the file.

### Future Integration Points

- Swap `getActiveDeploymentProvider()` to a real Vercel or Cloudflare
  implementation (`src/lib/deployment/providers/*.ts`) - no caller changes
  needed anywhere else.
- Wire a real DNS/SSL check into `DeploymentProvider.verifyDomain()` and a
  real deploy trigger into `triggerDeployment()` - both already flow their
  results into `domainSettings`/`deploymentLogs`/`storeActivityLogs`.
- A future webhook from a real provider can call `logDeploymentEvent()`
  directly to stream real build/deploy log lines into the same
  architecture already rendered by `DeploymentPanel.tsx`.

## Super Admin Store Deletion Lifecycle

Adds a real, permanent hard-delete for a store, alongside the existing
Active ⇄ Suspended ⇄ Archived lifecycle (which was always reversible and
never removed data). Gated behind a type-the-exact-slug confirmation - the
first such gate in this codebase, since every prior destructive action
used only `window.confirm`.

### Audit

Tenant-scoped data lives two ways: 31 collections (+3 nested) physically
under `stores/{id}/...` (`products`+`variants`, `categories`, `brands`,
`collections`, `suppliers`, `themes`, `homepageSections`, `siteSettings`,
`orders`, `customers`+`addresses`, `customerActivityLogs`,
`customerExportOperations`, `gdprRequests`, `menus`, `banners`,
`pages`+`sections`, `testimonials`, `faqs`, `announcementBars`,
`productActivityLogs`, `productBulkOperations`, `orderActivityLogs`,
`orderDocuments`, `orderBulkOperations`, `transactions`, `financeReports`,
`backupHistory`, `onboarding`, `deployment`, `deploymentLogs`,
`cloudinaryProvisioning`); and 8 root-level collections keyed by a
`storeId` field (`storeActivityLogs`, `payouts`, `blogPosts`,
`newsletterSubscribers`, `contactSubmissions`, `analyticsEvents`,
`activeSessions`, `visitors`). `reviews` is a special case: root-level with
no `storeId` field at all, only `productId` - cleaned up by capturing this
store's product IDs before deletion, then querying `reviews` by
`productId in [...]`. Domains/deployment metadata are fields on the Store
doc itself, removed automatically with it - no real external deploy
provider exists to call (`DeploymentProvider` has no teardown method).
Never touched: `rateLimits`, `bookDemoRequests`, legacy `users`.

### Files Changed

New: `DeleteStoreDialog.tsx`. Modified (additive): `actions.ts` (new
`deleteStore` export + `deleteWhereStoreId`/`deleteReviewsForProducts`
private helpers), `StoreDetailsTabs.tsx` (new "Danger zone" card),
`src/lib/cloudinary/delete.ts` (new `deleteAllByPrefix`),
`src/lib/firebase/repositories/products.ts` (new `getProductIdsForStore`),
`src/types/store-activity-log.ts` (`"deleted"` union member),
`src/lib/errors/action-error.ts` (`"DELETION_FAILED"` error code),
`src/lib/superadmin/activity-labels.ts` (label for `"deleted"`).

### Delete Flow

Fully synchronous (not a `waitUntil()` background split like
`createStore()`) - a delete's outcome must be knowable in the same
response for "never report success if critical cleanup failed" to be
honest. Order matters for retry-safety: (1) not-found is treated as
already-deleted success; (2) `confirmSlug` re-validated server-side; (3)
product IDs captured before anything is touched; (4) **critical, first**:
the Auth owner is deleted (any other failure aborts here, before anything
else is touched); (5) **best-effort, parallel** (`Promise.allSettled`):
the 8 root-level collections, `reviews`, and the Cloudinary prefix delete -
failures become `warnings`, never abort; (6) **critical, last**:
`recursiveDelete()` on the store's own doc, which removes it and all 31+
tenant-scoped subcollections in one call; (7) activity log + revalidation.
Every step tolerates "already gone," so a retry after a partial failure -
or after full success - both just report success.

### Cleanup Coverage

| Layer | Mechanism |
|---|---|
| Firebase Auth owner | `getUserByEmail` + `deleteUser`, `auth/user-not-found` tolerated |
| `stores/{id}` + all subcollections | `adminDb().recursiveDelete(ref)` |
| 8 root-level `storeId`-keyed collections | `deleteWhereStoreId()`, batched ≤500/commit |
| `reviews` | joined via captured product IDs, chunked ≤30 per Firestore's `in` limit |
| Cloudinary assets | `deleteAllByPrefix("{cloudinaryFolder}/")` (new Admin API call) |
| Domains/deployment metadata | Store-doc fields, removed with the doc |

### Test Result

Verified against a disposable store (`delete-lifecycle-test-store`)
created through the real `createStore()` action, seeded with one product,
one review, one Cloudinary asset, and one doc in each of the 8 root-level
collections, then deleted through the real `deleteStore()` action (both
exercised via a temporary local-only test route under a genuine session
cookie for a temporary Super Admin test account - both removed after the
test). Result: `{success:true, warnings:[]}`. Confirmed after deletion:
Auth user gone (`auth/user-not-found`), `stores/{id}` doc gone, all 20
sampled subcollections empty, all 7 seeded root-level collections empty,
`reviews` for the deleted product gone, exactly one `storeActivityLogs`
entry remains (the `"deleted"` audit record itself), the Cloudinary prefix
has 0 remaining assets, and the slug now resolves to "Store unavailable"
instead of the old storefront. Re-running the identical delete call
returned `{success:true, alreadyDeleted:true, warnings:[]}` - confirmed
idempotent. No real/existing store was touched.

### Remaining Limitations

- `deleteWhereStoreId()`'s retry loop assumes no concurrent writes into a
  being-deleted store; a store actively receiving writes mid-delete could
  race (pre-existing risk, same as `recursiveDelete()` itself).
- Cloudinary's `delete_resources_by_prefix` only covers the `image`
  resource type (Admin API default) - non-image uploads under the same
  prefix, if any are ever added, would need an explicit `resource_type`
  loop.
- No confirmation email or cooling-off period before the Auth user is
  deleted - the type-the-slug gate is the only safeguard, matching the
  bar set by every other destructive action in this panel.
## Custom Domains (Store Admin Self-Service)

Store owners connect their own domain from **Store Admin → Settings → Domain**. Once
connected, the storefront opens at `mystore.com`, the Store Admin at `admin.mystore.com`,
`www.mystore.com` redirects to `mystore.com`, HTTPS is automatic, and the default
`{slug}.webriiz.com` / `admin-{slug}.webriiz.com` addresses redirect to the new domain.

### Flow
1. **Add domain** – the owner enters `mystore.com`. It's validated (no platform
   subdomains, IPs, `admin.` hosts; already-connected domains are rejected) and saved as
   `store.customDomainRequest` with a random ownership token. **Nothing is attached or
   routed yet.**
2. **DNS records** – the page lists exactly what to add at their registrar:
   `TXT _webriiz-verify → webriiz-verify=<token>` (ownership), `A @ → 76.76.21.21`
   (apex; a CNAME for a subdomain domain), `CNAME www` and `CNAME admin → cname.vercel-dns.com`
   (values come from Vercel's API when available).
3. **Check status** runs every step and stores the result (`lastCheck`):
   1. ownership – the TXT record, looked up via public DNS (1.1.1.1 / 8.8.8.8);
   2. hosting – `mystore.com`, `admin.mystore.com` and a `www` 308 redirect are added to the
      Vercel project (`POST /v10/projects/{id}/domains`, idempotent);
   3. DNS – Vercel's `verified` flag + `GET /v6/domains/{domain}/config` `misconfigured`;
      extra Vercel TXT challenges (domain used on another Vercel account) are shown to the
      owner as additional records;
   4. SSL – a real HTTPS request to both hosts must succeed and be served by Vercel.
4. **Active** – the domain joins `store.domains` (tenant routing), becomes primary with
   `dnsStatus: verified` / `sslStatus: active`, and `websiteUrl` / `adminUrl` switch over.
   Re-checking later and failing drops the status back to pending, which stops the
   redirects and links until it passes again.
5. **Disconnect** – detaches all three hosts from Vercel and puts the store back on its
   default addresses.

### Code map
| Piece | File |
|---|---|
| Rules: validation, DNS records, apex detection, live-domain check | `src/lib/domains/custom-domain.ts` (pure) |
| Ownership TXT lookup, HTTPS probe | `src/lib/domains/dns-check.ts` |
| Request / check / activate / remove | `src/lib/domains/custom-domain-service.ts` |
| Vercel REST integration | `src/lib/deployment/providers/vercel.ts` (+ `provider-registry.ts`) |
| Default-address → custom-domain redirect | `src/lib/domains/redirect.ts`, called from `src/app/layout.tsx`; path forwarded by `middleware.ts` (`x-webriiz-original-path`) |
| Store Admin UI / actions | `settings/CustomDomainPanel.tsx`, `settings/domain-actions.ts` |
| Super Admin | adding/removing a domain on a store also attaches/detaches it on Vercel; **Re-verify** uses the real check |

### Setup (one time, platform owner)
1. Set `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID` (and `VERCEL_TEAM_ID` if the project is in a
   team) in Vercel → Project → Settings → Environment Variables (Production), then redeploy.
   Without them the Domain page still verifies ownership but says custom domains aren't
   switched on yet.
2. If the Firebase **browser API key** has HTTP-referrer restrictions (Google Cloud →
   Credentials), allow store domains (or remove the restriction) - otherwise Store Admin
   sign-in fails on `admin.<custom domain>`.
3. Vercel plans limit how many domains a project can hold - check your plan before
   onboarding many stores.

### Security notes
- A domain only starts routing to a store after its owner proves control with the
  per-request TXT token, so no store can claim someone else's domain.
- Store Admin actions run as the signed-in admin of the store on that host (`requireAdmin`)
  and are rate-limited (`custom-domain` bucket). Errors shown to owners never include raw
  provider responses.
- Admin sessions are per-host cookies: after connecting, the admin signs in once on
  `admin.<domain>`.

## COD Order Verification

Every new **cash-on-delivery** order is checked by a small local rules engine and gets an
**Order Verification** card on the Store Admin order page. It is **advisory only** - the
engine never confirms or rejects an order; the admin decides.

- **Risk level** LOW / MEDIUM / HIGH with a recommendation (`RECOMMEND_CONFIRM`,
  `CALL_CUSTOMER`, `MANUAL_REVIEW`) and plain-language reasons: first order from the phone,
  incomplete/short address, invalid phone, previous cancellations or RTOs (cancelled after
  "shipped"), several orders in 24 h, unusual quantity or value vs. the customer's history.
- History comes from **one indexed query** on `shippingAddress.phone` (a few spellings of
  the same number, capped at 50 orders, 5 fields) - never a scan of all orders. Tenant-scoped.
- **Confirm Order** (preset note or "Other" text) moves a pending order to `confirmed`;
  **Reject Order** requires a preset reason (or "Other" + text) and cancels it. Order status
  and the decision (`decisionBy`, `decisionAt`, reason) are written in **one transaction**;
  two admins deciding at once -> first one wins.
- **Call / WhatsApp Customer** - `tel:` and free `wa.me` click-to-chat links (pre-filled
  Roman-Urdu message, number normalised to `+92`). Replies are not received by the platform.
- Until a COD order is approved, the server blocks fulfillment: status beyond `pending`
  (except cancel), tracking/shipment details, packing slip and shipping label. Cancelling a
  verification-pending order requires a reason. Prepaid orders are never verified.
- Data: `stores/{storeId}/orderVerifications/{orderId}` (admin-only, deleted with the store).
  Runs after checkout in the background (`waitUntil`); if that fails, the order page creates it.

| Piece | File |
|---|---|
| Rules engine, rejection/confirmation presets | `src/lib/orders/verification/engine.ts` |
| Phone normalisation, wa.me link | `src/lib/orders/verification/phone.ts` |
| Persistence, transaction, fulfillment gate | `src/lib/firebase/repositories/order-verifications.ts` |
| Admin actions / card | `orders/verification-actions.ts`, `orders/OrderVerificationCard.tsx` |
| Gated actions | `orders/actions.ts` (`assertCodFulfillmentAllowed`) |

## Store Currency

All money is formatted with the store's own **Settings → General → Currency / Currency
Symbol** (e.g. `PKR` / `Rs.`) - never a hardcoded `$`.

- `src/lib/currency/format.ts` - `formatMoney(amount, settings)` (pure; used by server pages,
  emails and WhatsApp text). Whole amounts drop decimals; word-like symbols get a space (`Rs. 145`).
- `src/lib/currency/CurrencyContext.tsx` - `CurrencyProvider` (fed by the root layout) and the
  `useFormatMoney()` hook for client components. `src/components/Prices.tsx` uses it.
- Server pages (admin orders, dashboard, customers, products, finance, analytics, order
  tracking) call `getGeneralSettings()` and `formatMoney(...)`.
- Not converted on purpose: Super Admin finance (platform-level) and the template demo routes
  `/product-detail`, `/product-detail-2`, `/subscription`.

## Checkout: Address, Location & Map

- **Suggestions** while typing and **reverse lookup** use OpenStreetMap Nominatim (free, no
  key; light, user-triggered requests only), filtered to the shopper's country.
- Searching runs **only on text the shopper typed** - choosing a suggestion or a GPS result
  no longer re-opens the list (the old "select again and again" bug).
- **Use my location** - one shared geolocation request per page session (no repeat
  prompts). The page never asks for permission on load; if permission was already granted
  it auto-fills once per session.
- The fill is limited by GPS accuracy (`locationConfidence`): precise -> street + city;
  approximate -> area + city; coarse -> city only. A street or house number is never invented.
- Pakistani results often return `city: "Karachi Division"`; `cleanAdministrativeName`
  turns that into "Karachi" (repeated area names are also de-duplicated).
- **Set on map / Adjust pin** - Leaflet + OpenStreetMap tiles, loaded only when opened
  (`next/dynamic`). The shopper moves the map under a fixed pin, then confirms.
- Failures (permission blocked, timeout, not https) show an inline message; manual typing
  always works. Geolocation only works on https (or localhost).
- Delivery preference (Home / Office 9-5) is saved as `shippingAddress.addressType` and shown
  on the admin order page and tracking page.
- "Confirm Payment Option" closes the payment step and scrolls to the order summary.

| Piece | File |
|---|---|
| Nominatim -> address fields, confidence rules (pure) | `src/lib/location/address-mapping.ts` |
| Geolocation + cached lookups (browser) | `src/lib/location/geocode.ts` |
| Address input | `src/components/SmartAddressInput.tsx` |
| Map picker | `src/components/location/MapPinPicker.tsx` |

### Checkout reliability
- The order request must stay well under Vercel's function time limit (a cut-off response
  made the page crash right after "Thank you"). So: `vercel.json` pins functions to `bom1`
  (Mumbai, next to the `asia-south1` Firestore); `checkout/page.tsx` sets `maxDuration = 60`;
  `placeGuestOrder` no longer calls `revalidatePath` (it forced a full page re-render); and
  verification, confirmation email and WhatsApp run **after** the response (`waitUntil`).

## Order Confirmation Email

`src/lib/notifications/email-service.ts` sends the customer's order email (only when they
gave an email at checkout) **branded as the store**: store name as the sender name, store
logo and theme colour, real items and totals in the store currency. The sending address is
`orders@<root domain>` (must be on the Resend-verified domain; override with
`ORDER_EMAIL_FROM_ADDRESS`) and **Reply-To** is the store's Settings → Email support email
(then from-email, then store email). Customer text is HTML-escaped; totals use a table
(Gmail ignores flexbox). Store-owner emails (welcome / set password) still come from Webriiz.

## Order Tracking (customers)

`/order-tracking` finds an order by **order number + email or phone** (phones compared after
normalisation; at least 7 digits). The older `?email=` link format still works; new links use
`?contact=`. Rate-limited (`tracking` bucket, 15 per 15 min per IP).

- Animated stepper in the store's theme colour; cancelled/refunded orders get a clear notice
  instead; status badge colour by state; total labelled "Total Paid" / "Total (Cash on
  Delivery)" / "Order Total"; empty-state tips, not-found guidance and a loading skeleton.
- WhatsApp "Dispatched" messages link to the store's real storefront
  (`getReliableStorefrontUrl` - custom domain only once live) via
  `src/lib/orders/tracking-url.ts`.
- Note: `tailwind.config.js` adds a `600` alias for the `primary`/`secondary` scales - many
  components used `primary-600`, which previously rendered no colour.

## Storefront Cart & Add-to-Cart

- One add path for everything: `src/hooks/useAddToCart.ts` (cartSlice `addItem` + analytics +
  animation). Used by the product page, theme product pages and both Quick View modals.
- Quick View loads the product's variants (`src/app/product/actions.ts`) so variant products
  are added with the right variant.
- Product cards (`useCardAddToBag` in `src/components/AddToBagToast.tsx`): simple products
  are really added (they previously only showed a toast); products with variants open the
  product page to choose options; out-of-stock shows a message.
- **Fly to cart**: `src/lib/cart/flyToCart.ts` animates the product image from the clicked
  button to the header cart icon (`[data-cart-icon]` in `CartDropdown.tsx`), then bumps it.
  Respects `prefers-reduced-motion`, one flight per button at a time, never blocks the add.

## UI Components: Dropdowns & Buttons

- **Dropdowns** - the standard control is `src/components/admin/CustomSelect.tsx` (Headless
  UI Listbox: keyboard, type-ahead, options in a portal so they are never clipped, flips
  upward when needed, sizes `sm` / `md` / `lg`, optional `name` for forms).
  `src/components/ui/NativeSelect.tsx` is a drop-in for a native `<select>` (same `<option>`
  children, `value`/`defaultValue`, `onChange(e)` with `e.target.value`, `name`), and
  `src/shared/Select/Select.tsx` is built on it. Use these - don't add native `<select>`s.
- **Buttons** - `src/shared/Button/*`: disabled/loading states are visible (`aria-busy`,
  spinner); `ButtonSecondary` is always outlined. For navigation use the `href` prop
  (`<ButtonPrimary href="/collection">`), never a button inside a `<Link>`.

## Admin Notifications

`src/components/admin/AdminShell.tsx` polls `/api/admin/pending-orders` every ~20 s while the
tab is visible (admin-only). One response carries both the pending order ids (Orders badge +
new-order toast/chime) and the store's unread notifications (bell + sidebar badge + soft
chime). Polling uses `src/lib/notifications/poller.ts`: paused while the tab is hidden, an
immediate refresh when it becomes visible, never two requests at once, and everything is
removed on unmount. The first poll after a page load only records a baseline, so reloading a
page never chimes. See [Notifications & real-time updates](#notifications--real-time-updates).

## Store Assistant

The Store Admin assistant is **deterministic and free** (no AI API): it matches questions to
a hand-written help registry built from the real admin code.

- `src/lib/assistant/knowledge-registry.ts` - how-to entries (navigation path, route,
  Roman-Urdu + English steps). Features that don't exist (coupons, staff accounts, payment
  gateways, courier booking...) and request-only buttons (exports, backups) are stated honestly.
- `src/lib/assistant/troubleshooting-registry.ts` - "X is not working" entries.
- `src/lib/assistant/intent-matcher.ts` - keyword scoring, typo map (English + Roman Urdu),
  language detection, live-stat questions ("kitne orders pending hain").
- **When you add or rename an admin feature, button or label, update the matching entry and
  run `scripts/test-store-assistant.ts`** - it checks that every route exists, ids are unique,
  and every entry's example questions still resolve to it. All 206 tests pass (2026-12-02); the
  suite must stay fully green. Note: a troubleshooting example must read as a problem
  ("…nahi mili", "…kaam nahi kar raha") - troubleshooting is only matched for problem-framed
  questions, so a plain how-to ("…kahan hai") goes to the knowledge entry instead.

## Commission & Platform Finance

### Definitions (used everywhere: Store Finance, Super Admin dashboard & Finance page)

| Term | Meaning |
|---|---|
| **Payment** | Ledger entry written when an order's payment status becomes **Paid**. Revenue is recognised here, not when the order is placed. |
| **Reversal** | Written when a paid order is moved back to unpaid/failed. Cancels the payment and its commission. |
| **Refund** | Written when a paid order is refunded (full or partial). Capped at what was paid minus earlier refunds. |
| **Gross revenue** | payments − reversals |
| **Net revenue** | gross revenue − refunds |
| **Commission earned** | commission charged on payments − commission returned on reversals/refunds (refunds return commission proportionally) |
| **Outstanding commission** | *Estimate*: commission the current policy would charge on unpaid open/delivered orders in the range |

Money is always shown in each store's own currency (`formatMoney`); totals are grouped per
currency and never added across currencies.

### Who sets the rate

- `stores/{id}.commissionPolicy` (Super Admin, versioned): `none | percentage | fixed |
  percentage_plus_fixed`, with `version`, `setBy`, `setAt`, `reason`. Set from
  **Super Admin → store → Commission** tab (reason required).
- Fallback for stores without a platform policy: legacy `stores/{id}/siteSettings/commission`
  (old store-set rate, unchanged), else no commission. Firestore rules now block Store Admins
  from writing that doc.
- Store Admin **Settings → Commission** is read-only + "Request a change". A request
  (`commissionChangeRequests`) never changes the rate; the Super Admin approves or rejects it
  (one pending request per store). Every set/request/approve/reject is written to
  `commissionAuditLogs` in the same Firestore transaction as the change.
- Item/category-specific commission is **not** supported (order items don't store a category).

### Ledger rules (`src/lib/finance/commission-service.ts`, server-only)

- `recordPaymentRecognized` / `recordPaymentReversed` / `recordRefund` run in Firestore
  transactions and read the order's existing ledger entries first, so paid → unpaid → paid
  never double counts and repeated clicks are no-ops.
- Each payment stores a `commissionPolicy` snapshot; later rate changes never alter history.
- Pure math lives in `src/lib/finance/commission.ts` and `src/lib/finance/ledger-math.ts`.
- **Reconciliation** (Super Admin store Commission tab) lists paid orders without a payment
  entry, orders with duplicate payments (from before this change), orphan entries and amount
  mismatches. It is read-only - nothing is auto-corrected.

### Super Admin dashboard analytics

`src/lib/finance/platform-analytics-service.ts` + `PlatformAnalyticsClient.tsx`: per-store
revenue, commission, outstanding commission, orders delivered/pending/cancelled, revenue and
order trends, range (this month / 7d / 30d / 90d / 12m / all) and store filters. Data is read
server-side with the Admin SDK via a Super-Admin-only server action and **polled every 30 s
while the tab is visible** (near real-time, no client Firestore listeners). A 15 s
per-instance cache prevents repeated full reads. "All time" reads every store's ledger and
orders - fine at current scale, revisit with pre-aggregated counters if stores grow a lot.

### Super Admin notifications

`superAdminNotifications` (Admin SDK only; rules deny clients). Created for backup requests and
commission change requests with a deterministic id (`type__refId`) so the same request can't
notify twice. **Super Admin → Notifications** has filters (unread/pending/approved/rejected/
completed), read/unread, and approve/reject/mark-completed for backups. Backups are still
produced manually - "Completed" is only set by the Super Admin, never automatically. Store
Admins see the status in **Settings → Backup**; a second open request of the same type is
refused.

### Migration / deploy notes

- Deploy rules: `firebase deploy --only firestore:rules` (commission doc lock + new collections).
- No data migration needed: stores without `commissionPolicy` keep their legacy rate.
- Old ledger entries have no `commissionPolicy` snapshot (shown as "Legacy entry"); past
  duplicate payments, if any, show in Reconciliation.

## Invoice Printing

The order page's **Print Invoice** output contains only the invoice: the admin sidebar,
header, Store Assistant button/drawer, impersonation banner and toasts are `print:hidden`, and
the order page sets `@page { size: A4; margin: 0 }` so the browser doesn't add its own
date/URL header and footer (the invoice keeps its own 14 mm padding). Rows and the totals
block avoid splitting across pages. On-screen layout is unchanged.

## Notifications & real-time updates

### Store notifications (platform decisions)

- `stores/{storeId}/notifications/{id}` (`src/types/store-notification.ts`,
  `src/lib/firebase/repositories/store-notifications.ts`). Written **only by the server, inside
  the same Firestore transaction as the Super Admin's decision**:
  `resolveCommissionChangeRequest` (approve/reject) and `resolveBackupRequestAction`
  (approve/reject/complete).
- The store is taken from the request/backup document read in that transaction, never from
  browser input. The id is `kind__refId__decision` and written with `create`, so a replayed or
  racing decision can't notify twice (the request status check already rejects a second
  decision).
- Store Admin: header 🔔 bell + sidebar **Notifications** item with unread badges, and
  `/admin/notifications` (All/Unread, mark read/unread, mark all read, links to
  Settings → Commission / Backup via `?tab=`). Read/unread actions use the tenant from
  `requireAdmin()`.

### Super Admin

`useSuperAdminUnread` (one poll every 60 s while visible, paused after 10 minutes idle) feeds both the header bell and a new
unread badge on the sidebar **Notifications** item; new items show a toast + soft chime.

### Sound

`src/lib/notifications/chime.ts` - Web Audio tones (no sound files, no paid service).
Browsers keep audio suspended until a user gesture, so the context is resumed on the first
click/keypress; before that, sound is skipped and the toast/badge still appear. **Sound on/off**
and **Test sound** (reports played / muted / blocked / unsupported) are on both Notifications
pages. The preference is per browser (`localStorage`), like a device ringer.

### Real-time strategy and Firestore reads

Firestore `onSnapshot` listeners were **not** used. The admin panels authenticate with a
server session cookie, and the browser's Firebase Auth state isn't guaranteed to match it.
The platform/notification collections are deliberately client-denied, and aggregation queries
can't be listened to. Live listeners on orders would bill a read for every changed order.
Instead:

| Poll | When | Reads per poll (approx.) |
|---|---|---|
| Store Admin shell | 20 s, visible tab only (no idle pause - new-order chime must work) | 1 per pending order (as before) + ≤20 unread notifications (1 if none) |
| Super Admin bell | 60 s, visible tab only, paused after 10 min idle | 1 count aggregation + ≤20 unread docs |
| Super Admin analytics | 60 s, dashboard page on screen only, paused after 10 min idle | N (stores list) + **2 per store** (fingerprint) when nothing changed |

Analytics fingerprint (`platform-analytics-service.ts`): newest order `updatedAt` (every order
write sets it) + newest ledger entry + store status/name/policy + range start. A store's
orders/ledger for the range are re-read only when that changes (10-minute safety expiry, e.g.
for deleted orders or currency/legacy-rate edits).

**Free-tier mode.** Nothing polls unless the page is actually on screen: a hidden or minimised
tab, another browser tab, or another admin page (the analytics poll lives only on the
dashboard page) uses 0 reads. On the Super Admin dashboard and bell, automatic refresh also
stops after 10 minutes without mouse/keyboard/scroll/touch activity (the dashboard shows
"auto-refresh paused"). The first activity, returning to the tab, or **Refresh** loads fresh
data once. Example with 20 stores (~300 orders + ~100 ledger entries each in 30 days):

- **Before:** about 8,000 reads per refresh.
- **Now:** about 60 reads per refresh (~3,600/hour while someone is actively on the
  dashboard, ~0 when it's left idle or in the background), plus a re-read of any store that
  changed.

Firestore's free quota is 50,000 reads/day. Caches are per server instance, so a cold Vercel
instance recomputes once.

## Theme Catalog & brand colours

- `appearance/themes/ThemesSelectorClient.tsx`:
  - Previews render the real storefront at a 1280 px "desktop" width, scaled to fit the card
    (ResizeObserver), so they fill the box at any screen size.
  - Badges no longer sit under the fake browser bar.
  - Plain-language names, descriptions and "Best for".
  - **Activate theme** and **Reset to original** ask for confirmation, because they replace
    customizations. Their behaviour is unchanged: save the preset as a draft, then publish.
  - The live theme's **Customize** button now just opens the customizer. Before, it silently
    overwrote the customizer draft with the preset defaults.
- `AdminThemeSelector.tsx`: same six presets/ids, now with a miniature of the real admin layout,
  accent-coloured selection and keyboard radio-group navigation.
- `BrandColorPresets.tsx` (Settings → Branding): suggested primary/secondary pairs plus a live
  sample. Clicking a pair only fills the fields; **Save Changes** still saves.

## Returning customers (saved checkout details)

Storefront checkout is guest-only: the storefront `/login` page is a non-functional template
and there are no customer accounts. Looking addresses up on the server by phone/email would
let anyone who knows a number see a stranger's address. Saved details therefore live **only
on the shopper's own device** (`src/lib/checkout/saved-profile.ts`, `localStorage`, one key per
store):

- After a successful order the thank-you screen asks **Save on this device / No thanks**
  (nothing is stored without that click). Shoppers who opted in get their saved details
  updated automatically on later orders.
- Next checkout: contact prefilled, a **Your saved addresses** list (pick, edit the fields,
  remove, or **Use a new address**), and **Forget my details**.
- Addresses are de-duplicated (case/spacing-insensitive). Editing a picked address updates
  that entry. At most 5 are kept, they expire after 180 days unused, and malformed or foreign
  storage data is ignored.
- Nothing new is stored on the server. The order is placed and validated exactly as before
  (same `placeGuestOrder`, payment methods and stock checks).

## Firestore rules note

Rules are OR'ed: the per-store catch-all `match /{document=**}` (admin write) also matched
`siteSettings/commission`, so the earlier Super-Admin-only lock on that document had no effect.
The catch-all now excludes server-only paths (`isServerOnlyTenantPath`:
`siteSettings/commission`, `notifications/*`). Verified in the Firestore emulator: a store admin
can't write either path for their own store, and can't read or write another store's. Their
general settings, products and other subcollections still work. **Deploy with
`firebase deploy --only firestore:rules`.** (The emulator needs Java 21 for current
firebase-tools; firebase-tools 13.x works with Java 17.)

## Theme Customizer: Global Settings (audit & wiring)

### How a setting reaches the storefront

- **Data flow:** Customizer tab → draft (`stores/{id}/themeSettings/draft`) → **Publish Live** →
  `themeSettings/active`. The resolver merges the saved values over the preset
  (`theme-repository.ts`).
- **CSS-backed settings:** compiled to CSS variables by `theme-compiler.ts`. The root layout
  injects them, and so does the editor preview through `ThemePreviewStyleSync`.
- **Component settings:** read as props by the storefront components.
- **Editor preview:**
  - Colours, fonts, spacing, buttons, cards and dark mode update instantly via postMessage.
  - Every other change saves the draft about 1.2 s after the last edit and reloads the
    preview (`lib/theme/preview-reload.ts`). The live store is unchanged until Publish.
- **Same components as the storefront:** the preview now renders the real `AnnouncementBar`,
  `SiteHeader` (store name/logo) and `Footer` and the real collection page
  (`components/collection/CollectionPageView.tsx`), fed with the draft.
- **Precedence:** Global Settings are the defaults. Page-level settings (homepage section
  `cardVariant`, collection/product built-in sections) override only their own property.

### Fixes in this pass (root causes)

- **Fonts:** `var(${font.variable})` used next/font's generated class name as if it were a
  CSS variable, so heading fonts never applied. Fixed by adding `cssVar` names to `FONT_PRESETS`
  and a `body { font-family: var(--font-body) }` rule. The preview also loads every font class.
- **Base font size / line height:** the `text-base` class on `<body>` overrode them. It is
  removed, and line height is now ratio × base size, so inherited line heights stay exactly
  as before.
- **Buttons:**
  - Padding, height and weight use marker classes (`nc-btn-theme-size`/`-weight`). The
    compiler emits override rules for them only when values differ from the defaults
    (24×14 px, 44 px, weight 500); the border rule is emitted only when the border is on. An
    untouched theme is pixel-identical.
  - Buttons with a custom `sizeClass`/`fontSize` keep their own sizes.
- **Layout:**
  - Container width applies at 1280 px and wider.
  - Section padding/margin apply to the homepage (phones get ⅔).
  - Grid gap applies to collection, category, search, brand and collection-2 listings
    (`lib/theme/grid.ts`). The default reproduces the old gaps exactly.
- **Cards:** new opt-in toggle `cards.applyToProductCards`, default off. Each product card
  design keeps its own look. When on, radius, shadow, border and spacing are applied through
  `.theme-card-slot` (a `display: contents` wrapper, so no layout change).
- **Dark mode (admin-controlled):** see "Storefront dark mode" below.
- **Collection & Grid:**
  - "Show filters", "Show sorting" and "Products per page" now work.
  - Desktop/mobile columns also apply to category/search/brand once set explicitly.
  - The tab's default columns now match the store (3).
- **Product cards:**
  - "Sleek Pill" is listed.
  - Options a design doesn't render are disabled ("Not part of this card design").
  - Sleek Pill respects wishlist and badge position.
- **Product detail:**
  - The wishlist toggle works on Minimal, Bold and Luxury.
  - Purchase panel: Standard = scrolls, Sticky = sticky, Compact = not sticky and tighter.
    Defaults per design are unchanged.
- **Cart:** "Item layout" works on the Minimal and Luxury cart pages too.
- **Popup:** "Style" now changes the layout (centre / bottom slide / full overlay). Exit-intent
  uses `mouseout`, with a scroll-up fallback on touch devices. The preview keeps its own
  "seen" state.
- **Menus:** a deliberately emptied menu stays empty (`getMenuOrNull`/`fetchMenu` → `null`
  only when the menu was never saved). The Navigation tab says it saves live.
- **Page sections:** the collection/product built-in sections stay in sync with
  `showBottomPromo`/`showFeaturedSection`/`showRelatedProducts`. Extra added sections and
  their order are not rendered yet (noted in the editor).
- **Theme repository:**
  - The legacy Branding fallback is shared by the draft and live resolvers.
  - Presets are no longer mutated (they were shared across tenants per server instance).
  - A Branding font is applied only if it is a loadable font.

### Data change made to keep today's look (one-off)

These settings were saved but not applied before. Glamix and Hafiz Traderz (active + draft)
and the presets were set to the values that reproduce the current look:

- line height 1.5
- heading font = body font (Work Sans)
- button min-height 44, padding-x 24, border off
- dark primary = primary, dark background `#171717`

A field was changed only if it still held the old preset default. A computed-style comparison
of Glamix (home, collection, product and cart pages at 1440/1600/390 px; old build vs new
build) showed no differences other than build-hash class names.

### Not used by the current designs

- Secondary and Accent colours, and Layout → Animation speed (labelled in the editor).
- Heading weight is overridden where a component sets its own `font-*` class.

## Theme Customizer: editor stability, preview links & announcement bar

### Preview model (no reload loops, unsaved changes never overwritten)

- `theme-customizer-preview/PreviewRuntime.tsx` (client, inside the iframe):
  - holds the theme being edited, sent by `CustomizeShell` via postMessage;
  - renders the CSS variables and the storefront chrome (announcement bars, `SiteHeader`,
    `Footer`, popup) from it, so colours, fonts, spacing, header (incl. height), footer,
    announcement and popup changes show instantly - no save, no reload.
- Settings rendered on the server (homepage sections, card / collection / product / cart
  settings) are staged ~0.9 s after the last change to `themeSettings/preview`
  (`stagePreviewThemeAction`). The iframe then does a soft `router.refresh()`: no remount,
  scroll kept, editor selection untouched.
  - **The draft is never written by the editor on its own.** "Save Draft" writes the draft and
    "Publish Live" publishes it.
  - The preview uses the staged config only while it is newer than the draft
    (`getPreviewThemeConfig`).
- `updateDraft` ignores patches that don't change anything (`draftPatchChanges`), so a
  component re-sending identical values can't cause an update → render → update loop.
- Removed the previous behaviour (auto-save the draft + full iframe remount after every
  non-colour change), which made the preview reload repeatedly while editing.
- The homepage preview now renders the **draft's** `homepageSections` (it used to read the
  published sections collection, so section edits never showed in the preview).

### Links inside the preview

The iframe runs on the Store Admin host, where `/` is the admin dashboard and storefront
routes don't exist. That is why "Home" opened Store Admin and product links returned Page Not
Found. `PreviewRuntime` now intercepts clicks and form submits (capture phase), using
`lib/theme/preview-links.ts`:

| Link | Result |
|---|---|
| `/`, `/collection`, `/cart`, `/product/<slug>` | switches the preview to that page (the clicked product is loaded by slug from the same tenant) |
| any other storefront page | opens on the public storefront in a new tab. The storefront origin is derived from the admin host (`admin-{slug}.root` → `{slug}.root`, `admin.<domain>` → `<domain>`), with `getStorefrontUrl` as fallback |
| `/admin`, `/superadmin`, `/api/*`, `javascript:` | blocked |
| external | new tab |

Live storefront links were not affected.

### Announcement bar

- Two systems existed:
  - Content → Announcements (`/admin/announcements`, e.g. "Welcome to our store");
  - the theme's top bar (Customizer → Announcement Bar).
- Both could show at once, and the Customizer only edits the second one.
- Rule now (storefront and preview), `isThemeTopBarActive`: the theme bar shows when it is
  on and has text, and the Announcements bar is then hidden. Otherwise the Announcements bar
  shows as before.
- The inspector shows which bar is live, and an unsaved theme bar defaults to off (it used to
  show as on with placeholder text).
- Text is rendered as plain text; HTML entities typed into it (`&amp;`, `&nbsp;`, `&#10022;`)
  are decoded (`decodeHtmlEntities`).
- Only one message per bar - neither system supports multiple slides.

### Header

- Header Height now applies to the Transparent and Mega-menu layouts as well (as a minimum
  height; the logo and icons stay centred and are never clipped). The Centered layout uses a
  minimum height too.
- The input is a slider, so typing can't apply a 4 px header.
- Logo alignment, header shadow and (except for the classic header) sticky are not used by
  any header layout; they are disabled with a note in the inspector.

### Page sections

Sections added to the Collection / Product pages now render below the page content, in editor
order (`ExtraPageSections`, using the homepage section renderer). The two built-in sections
keep their place.

### Backups

`/Users/macbook/Documents/ECOM/webriiz-theme-backups/2026-11-01/` (outside the repo) holds:

- `themes-BEFORE-neutralize-2026-10-31.json` - both stores' theme docs before the one-off
  value change;
- `themes-CURRENT-2026-11-01.json` - all stores' theme settings, menus, announcement bars and
  homepage sections as of this pass.

## Product page (Luxury design) & product data honesty

- **Layout (`LuxuryProductDetail.tsx`):**
  - Main image with a thumbnail strip of **all** product images, vertical on desktop and
    horizontal on phones (`ProductGallery layout="thumbnails"`), with prev/next arrows and an
    image counter. Previously only images 2-3 of the product were shown.
  - Compact serif title, price with compare-at and a `-x%` badge.
  - Real rating, or "No reviews yet".
  - Stock state: In stock / Only N left (≤ `lowStockThreshold`, default 5) / Sold out.
  - Option swatches; quantity + Add to Bag + wishlist.
  - "Delivery & Returns" and the product's own details.
- **Colour options (`lib/products/color-swatch.ts`):**
  - A value saved as just `#000000` showed "Black: #000000" with a grey placeholder swatch.
    Swatches now use the hex wherever it is (field or label) and show a readable name;
    unknown hex codes are shown as the code, never an invented name.
  - A colour attribute named after a colour reads "Colour".
  - The cart / toast variant label uses the colour name.
  - The product form now saves `Black|#000000`, `Black #000000`, `#000000` or `Black` with
    both a label and a hex.
- **Removed fabricated content:**
  - The hard-coded "Fabric + Care" text ("Belgian power micromesh, 74% Polyamide…") that every
    product page showed (Luxury, Minimal, Bold, classic) is replaced by `productInfoSections`:
    the description, plus "Product details" (attribute options, SKU) only when present.
  - The template "Free shipping on orders over $50 / Very easy to return" block (`Policy`) is
    replaced by `StoreDeliveryInfo`, built from the store's Shipping settings (flat rate /
    free-shipping threshold) and Payments (COD), plus a link to the refund policy page. It is
    passed as `storeInfo` from the product page.
  - The Sleek Pill product card no longer shows a made-up "4.8 (98 reviews)" when a product
    has no reviews.
- `@tailwindcss/aspect-ratio` disables Tailwind's `aspect-square`; use inline `aspectRatio`
  or the plugin's `aspect-w-*`/`aspect-h-*` classes.

## P0 data-safety fixes (Customizer publish, logos, clone, newsletter)

Progress and the remaining roadmap are in `PLATFORM_AUDIT_PROGRESS.md`.

### Homepage sections: non-destructive publish
- **Live sections** are the `stores/{id}/homepageSections` docs. The Customizer edits a copy in
  `themeSettings/draft.homepageSections`, plus `homepageSectionsBaseline`: the `id -> updatedAt`
  of every live section at the moment the copy was taken.
- **Publish** (`publishHomepageSections`, `lib/theme/homepage-publish.ts`) runs in a
  transaction. Previously it deleted every section and rewrote them all, so ids changed and
  `createdAt` was lost.
  - Re-reads the live sections and plans with `planSectionPublish`
    (`lib/theme/homepage-sections-sync.ts`, pure).
  - Writes only new or changed sections, keeping each section's id, `createdAt` and other
    stored fields.
  - Deletes only sections the merchant removed in the Customizer.
  - Never deletes a section added elsewhere, and never brings back one deleted elsewhere.
- **Conflicts:**
  - If live sections changed after the copy was taken (another tab, or an old editor
    route), nothing is written. The Customizer shows a banner: **Load live sections
    (recommended)**, or **Publish anyway** (still never deletes sections added elsewhere).
  - A draft saved before baselines existed is accepted only if it equals live, or was saved
    after every live change. Otherwise it is a *stale draft* and is blocked even with
    "Publish anyway". So an empty or old draft can't erase the live homepage.
- After a publish or discard the staging copy is removed (`clearSectionStaging`). The next
  session starts from the live sections, and the copy is never written into
  `themeSettings/active`.

### One editor
- `/admin/homepage`, `/admin/appearance/homepage` and `/admin/theme` now **redirect** to
  `/admin/appearance/customize`, so old links still work.
  - The old pages wrote the live sections directly, a theme field the storefront never reads,
    or the legacy `themes` collection, which is ignored once `themeSettings/active` exists.
- The Customizer reuses their section components and actions. Those set `updatedAt`, so the
  conflict check sees them.

### Logos & favicon
- **Customizer → Header & Navigation** now has **Favicon**, **Apple Touch Icon** and
  **Loading Screen Logo**, alongside the light and dark logos. They go through
  draft → preview → Save Draft → Publish Live like every other setting.
- The storefront loading screen uses `loadingLogo`, falling back to the main logo.
- **Onboarding → Logo & favicon** now saves through `saveThemeLogosAction` → `saveThemeLogos`.
  - This field-level merge writes only the logo keys the merchant changed into
    `themeSettings/draft` and `/active`. Previously it wrote the legacy `themes` doc.
- **Root cause of lost logos:** with `set(..., {merge:true})`, an empty map such as a preset's
  `logos: {}` *replaces* the stored map. This was reproduced in the emulator.
  - `saveDraftThemeConfig` and `setActiveThemeConfig` now drop empty maps
    (`stripEmptyObjects`).
  - The Theme Catalog applies presets through `withoutMerchantAssets`, with no
    `logos`/`footer.footerLogo`.

### Clone Store
- `cloneStore` now also copies the source's `themeSettings/active` and `/draft` into the new
  store, so the clone has the same design. It uses `themeConfigForClone` and leaves out:
  - logos, favicon and footer logo;
  - the Customizer staging copy;
  - timestamps.
- Still never copied: auth users, customers, orders, products, payment settings or
  credentials. Only the new store's docs are written; the source is only read.

### Newsletter (per store)
- `newsletterSubscribers` used the email as the document id. The same email subscribing on a
  second store overwrote the first store's `storeId`, so the first store lost the subscriber.
- New subscriptions are stored as `{storeId}__{email}` (`lib/newsletter/subscriber-id.ts`).
  - An existing email-keyed doc that belongs to the same store is reused.
  - One that belongs to another store is never touched.
- Existing documents are not migrated or deleted. Counts and cleanup use the `storeId` field,
  so old and new docs both count.

### Popups & Modals page (popup-only writes)
- The page sends only the popup settings. `applyPopupOperation` (`lib/theme/theme-popup.ts`)
  changes only the `popup` field of the theme docs, inside a transaction.
- **Save Draft** writes the draft's popup only. It used to save a snapshot of the whole draft
  taken when the page loaded, overwriting newer unpublished Customizer edits.
- **Publish Live** puts only the popup live, in both active and draft. It used to publish
  every other unpublished draft change too.
- **Reset Draft** resets only the draft popup to the live popup. It used to reset the whole
  draft.
- A store with no draft gets one started from the live theme, never a partial doc that would
  switch the preset.

### Clone Store references (documented, behaviour unchanged)
See `PLATFORM_AUDIT_PROGRESS.md` → "Clone Store references".
- Every id-based section reference resolves through tenant-scoped repositories. So a source
  id copied into a clone resolves to nothing; it never shows source-store data.
- Image URLs are not separated: they point into the source store's Cloudinary folder.

### Backup taken before these changes
- `/Users/macbook/Documents/ECOM/webriiz-theme-backups/2026-11-17-p0/p0-config-backup.json`
  (read-only export; outside the repo).
- It holds, for all stores: theme settings, legacy themes, homepage sections, menus, banners,
  announcement bars, pages, testimonials and site settings, plus root newsletter subscribers.
- Firestore timestamps are stored as `{"__timestamp": ISO}`.

## P1: admin controls & real functionality

Progress and the remaining roadmap are in `PLATFORM_AUDIT_PROGRESS.md`.

### Order email & WhatsApp - real delivery status
- `sendOrderConfirmationEmail` (`lib/notifications/email-service.ts`) returns what really
  happened: `sent | failed | not_configured | no_recipient | disabled`.
  - It used to return `success: true` even when Resend rejected the email or no provider was
    configured.
  - Provider responses and errors only go to the server log as an HTTP status code, never to
    the UI.
- `sendWhatsAppNotification` returns the same kind of status: without a gateway it is
  `not_configured`, no longer "success". The `wa.me` link is still returned for manual use.
- **Checkout is unchanged.** The order is created first; sending happens afterwards in the
  background. The result is written to
  `order.notificationDelivery.{confirmationEmail,confirmationWhatsApp}` (`pending` at
  creation), and Admin shows it in the order's **Customer Messages** card. A failed email
  never affects the order.
- The order email logo now comes from the Theme Customizer (legacy `themes` doc as fallback).
  The email colour is unchanged (still the legacy value, i.e. indigo); see the progress doc.

### Settings that do what they say
- **Notifications** (`lib/notifications/channel-availability.ts`):
  - **Email** is the master switch for the order email.
  - **WhatsApp Alerts** switches automatic WhatsApp. It is off by default and only works with
    `WHATSAPP_API_URL` + `WHATSAPP_API_TOKEN`; otherwise the tab says "Not configured".
  - **Push** and **SMS** are disabled and labelled **Not available**.
  - Stored values are never changed.
- **Email Templates:** only **Order Confirmation** is connected.
  - The on/off switch and the subject (`{{storeName}}`, `{{orderNumber}}`) are applied.
  - The default subject is exactly the old one: `{{storeName}}: Order Confirmation
    #{{orderNumber}}`.
  - The other templates are labelled **Not available**.
- **Integrations → SMTP:** labelled **Not available**; no store can use its own mail server.
- **Email tab:** the "From Email Address" field is relabelled **Reply-to Email Address**,
  because mail is always sent from the platform's verified address.
- Only booleans about provider setup reach the browser.

### Contact messages inbox (`/admin/messages`, Sales → Messages)
- Contact page submissions stay in the root `contactSubmissions` collection, keyed by
  `storeId`. Existing documents are untouched; ones without `read` show as unread.
- The repository (`lib/firebase/repositories/contact-submissions.ts`) always takes the store
  id from the admin session. It filters and re-checks the `storeId` field, so another store's
  messages can't be listed or changed.
- Features:
  - list, newest first;
  - an Unread filter;
  - open a message to read it in full (this marks it read);
  - mark as unread, or mark all as read;
  - a safe `mailto:` reply link.
- The contact form now validates lengths, rate-limits by store and IP (`contact`: 5 per
  window) and saves `read: false`.

### Payment proof upload (bank transfer / JazzCash / EasyPaisa)
- **Where customers upload:**
  - the order confirmation screen after checkout, for non-COD orders;
  - the Order Tracking page.
- **Checks** (`POST /api/payment-proof`):
  - order number plus the checkout email or phone, looked up only in the current store;
  - rate limit (`payment-proof`: 10 per store and IP);
  - file type detected from the bytes (JPG/PNG/WEBP; SVG, PDF and HTML are rejected), ≤ 4 MB;
  - re-encoded with sharp, which strips metadata;
  - up to 3 per order, enforced in a transaction.
- **Storage:** Cloudinary `type: "private"` at `{store}/payment-proofs/{orderId}/…`. There is
  no public URL.
  - Admin → order → **Customer Messages → Payment Proof → View** opens a signed link that
    expires after 10 minutes.
  - The link is only issued for this store's own order and folder.
- An `unpaid` order moves to `proof_submitted`. Store deletion now also removes private assets
  under the store prefix.

### Super Admin domain banner
- The Domains and Deployment panels no longer say "architecture only".
- They state whether Vercel is connected (`VERCEL_API_TOKEN` + `VERCEL_PROJECT_ID`) and what
  Re-verify really checks.
- Re-verify now shows the provider's actual result. The verification logic is unchanged.

### Branding (one source of truth)
- The free-text **Logo / Favicon / Loading logo URL** fields in Settings → Branding were never
  used. They are replaced by a read-only view of the Customizer's live logos and a link to
  Header & Navigation.
- If an old value exists, it is shown and can be copied into the theme **only when that theme
  slot is empty** (`legacyLogoAdoption`). No production store has such values today.

## P2: real storefront content (no demo/fabricated content)

Details, inventory and the Store Admin source of every section: `PLATFORM_AUDIT_PROGRESS.md` → "P2".

- **About** (`/about`) = Store Admin → Pages, slug `about` (published). Without it: 404, and About links are filtered out of the header/footer menus (`lib/nav/filter-nav.ts`, `MenuContext` `hiddenHrefs`; storefront + Customizer preview only).
- **Blog**: `/blog` and `/blog/[slug]` from Blog Posts; public = Active **and** published date reached (`lib/blog/visibility.ts`); plain-text body.
- **Customer accounts**: not available (guest checkout) - `/login`, `/signup`, `/forgot-pass` explain this; account pages redirect to `/account-order`.
- **Testimonials**: unchanged installer samples are hidden on the storefront (`lib/testimonials/seed.ts`) and labelled in Admin. Sample banners/FAQs are only labelled (`lib/seed-content.ts`).
- **Sections and promos** render only tenant data and hide when empty; the demo libraries (`theme-assets.ts`, `contains/fakeData.ts`, `data/data.ts`, demo data files) are gone. Promo slots on product/collection/search/contact pages use the store's own promo banner.
- **Demo routes**: `/home-2` → `/`, `/product-detail(-2)` → `/collection`, `/blog-single` → `/blog`, `/subscription` → 404; `/collection-2` is a real listing.
- **safeQuery cache**: opt-in per call with the query's arguments in the key (was tenant+label only - different slugs/placements/products shared one cached result).
- **Public storefront queries** live in `lib/firebase/repositories/storefront-queries.ts` (store id passed in; also used by the emulator tests).
- **Audit tools**: `python3 scripts/audit/storefront-content-scan.py [--summary]` (hardcoded/demo content scan of public code) and `python3 scripts/audit/reachability.py` (files no route imports).

## Product page slider & product creation (2026-11-18)
- The product image slider (`ProductGallery layout="thumbnails"`: all images, thumbnails, prev/next, counter) is used by **every** product-page design (Luxury, Minimal, Bold, default) - it was only in Luxury, so stores on another design (e.g. Zyvora on Modern Minimal) showed the old grid.
- Admin → Add product: `createProductAction` returns the real result; a slug already used by a live product in the store is refused; the form can't submit twice, shows a "created" toast and opens the product list; errors keep the entered data.

## Footer, filters, hero banner, product-page sections (2026-11-19)
- **Footer** columns come from the footer menu (`lib/nav/footer-groups.ts`: plain links → "Shop" / "Customer care", items with sub-links → their own column) plus Settings → General contact details and Settings → Social links.
- **Product filters** use the store's own products (`getFilterFacets` → colours, sizes, price range, categories that have products) and the store currency; the homepage "What's trending" grid applies the filters to its products.
- **Hero banner** (`banner.imageFit`): `"full"` (default) shows the whole image without cropping; `"cover"` = fixed height. `banner.rounded` (default off). Both in Customizer → Hero.
- **Product page sections**: Customizer → Product page sections (built-in "Special Offer Banner" + added sections) are editable and render in order via `productPageSections()`. Placeholder images count as no image (`lib/images/real-image.ts`).

## Discount badge (% OFF) control
- The "18% OFF" badge / product-page "-18%" and the "Save Rs X" pill are calculated from **Price** vs **Compare-at price** (`lib/products/discount.ts`).
- Store-wide: Customizer → Product Cards → **Discount badge** / **Savings amount** (`productCard.showDiscountBadge` / `showSavings`, default on).
- Per product: Admin → Products → **Hide discount badge for this product** (`product.hideDiscountBadge`; the struck-through compare-at price still shows).
- Tailwind is 3.3.5: opacity steps like `/15` don't exist there - use arbitrary values such as `ring-black/[0.15]`.

## Tests

Plain `node:test` scripts run with `tsx` (no test framework needed):

```bash
npx tsx --test scripts/test-order-verification.ts   # COD verification, phone/wa.me, tracking links
npx tsx --test scripts/test-custom-domains.ts       # custom-domain rules + Vercel provider (mocked)
npx tsx --test scripts/test-ui-helpers.ts           # address mapping, NativeSelect options
npx tsx --test scripts/test-store-assistant.ts      # assistant answers + registry structure
npx tsx --test scripts/test-commission.ts           # commission policy, refunds, ledger netting, trends
npx tsx --test scripts/test-notifications-checkout.ts # store notifications, poller cleanup, saved addresses
npx tsx --test scripts/test-theme-settings.ts       # theme compiler, zero-diff defaults, preview reload rules, grids, fonts
npx tsx --test scripts/test-editor-preview.ts       # preview link routing, announcement rules, no-op updates, page sections
npx tsx --test scripts/test-product-page.ts         # colour swatch names/hex, product form colour parsing, product info sections
npx tsx --test scripts/test-p0-safety.ts           # section publish planner, logo-safe theme writes, clone theme copy, newsletter ids, popup-only page
npx tsx scripts/test-routing-resolution.ts         # hostname parsing, admin-{slug} admin URLs, live custom-domain URLs
npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-p1.ts   # P1: delivery status, channels/templates, contact, payment proof, branding, domain banner
npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-p2.ts   # P2: nav filtering, blog visibility, seed samples, no demo fallbacks, demo routes, cache keys
npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-targeted-bugs.ts   # product image slider on every product-page design; product create flow
npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-storefront-ui.ts   # footer columns, store-based filters, hero image display, product-page sections
npx tsc --noEmit && npm run build
```

Integration tests for the P0 data-safety fixes run **only against the local Firestore
emulator** (the script refuses to start unless `FIRESTORE_EMULATOR_HOST` points to
`127.0.0.1`/`localhost`, and uses the `demo-p0` project, which can't reach production):

```bash
npx firebase emulators:start --only firestore --project demo-p0   # separate terminal (Java 11+)
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-p0-emulator.ts
```

P1/P2 tenant-isolation tests (contact inbox, payment proofs; blog/testimonials/about/banners queries) use the same emulator setup
(`scripts/test-p1-emulator.ts`, `scripts/test-p2-emulator.ts`):
`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-p1-emulator.ts`

`scripts/stub-server-only.cjs` lets test scripts import `server-only` modules; the app never loads it.

## Marketing Website Copy & Animations

Customer-facing polish for the public marketing site (`src/app/(marketing)/platform/**`,
`src/components/marketing/**`). No new dependencies; links, CTAs, routes, canonical URLs
and page structure are unchanged.

### Copy guidelines

- Write for Pakistani small-business owners: say what they get (take COD / bank transfer /
  JazzCash-EasyPaisa payments, share courier tracking links, send WhatsApp order updates,
  check COD orders before shipping, use your own domain), not how it's built.
- No internal jargon on customer-facing pages or SEO metadata: avoid "multi-tenant",
  "tenant", "architecture", "provisioning", framework/vendor names (Next.js, Firestore,
  Cloudinary, CDN), "Super Admin" (except on the `/login` gateway, which genuinely links to it).
- Only claim what the product does. Payments are COD, bank transfer and JazzCash / EasyPaisa
  with payment-proof upload (no card gateway); courier support = tracking page + links for
  Couriers Next, TCS, PostEx, Trax, Leopards, CallCourier (no courier API booking); WhatsApp =
  one-click pre-filled messages + chat button (not automated sending). Pricing = no setup or
  monthly fee, a commission per sale - never "0% fees" or "keep 100% of sales".
- The default no-tenant metadata strings in `src/app/layout.tsx` mirror
  `(marketing)/platform/layout.tsx` - keep both in sync.
- FAQ answers live in `src/lib/marketing/faq-data.ts` and follow the same guidelines (the old
  "multi-tenant architecture" / "Super Admin" / "Cloudinary" answers were rewritten).

### Components & animations

- `AnimatedHeadline.tsx` - Server Component, word-by-word reveal for the hero `<h1>`
  ("Launch your online store with local payments & 6+ courier tracking"). Pure CSS
  (`.mkt-word` keyframes at the end of `globals.css`), so it runs without JS/hydration.
  Every word is rendered in its final position and only opacity/transform/blur animate -
  no layout shift. The `<h1>` has the full sentence as `aria-label` and the word spans are
  `aria-hidden`. Gradient phrases get per-word gradients offset by word index so the colour
  flows across the phrase.
- `Reveal.tsx` - small client wrapper: fade + slide-up when a block scrolls into view
  (IntersectionObserver, disconnects after first reveal). Progressive enhancement - SSR and
  first render are fully visible; after mount only blocks still below the viewport are hidden
  and then revealed, so no-JS, slow hydration or anchor jumps never hide content. Used for the
  homepage supporting sections (hero and first section stay static) and the bottom CTA.
- `.mkt-fade-up` (globals.css) - staggered CSS fade-up for the hero eyebrow, description,
  CTAs and highlights (`animationDelay` set inline).
- `buttons.ts` - shared CTA class strings (`MKT_BTN_PRIMARY`, `MKT_BTN_SECONDARY`,
  `MKT_BTN_INVERSE`) with consistent size, hover lift and `focus-visible` ring.
- Section spacing normalised to `py-16 lg:py-24` with tighter heading margins.

### Reduced motion

`@media (prefers-reduced-motion: reduce)` turns off `.mkt-word` / `.mkt-fade-up` (the full
headline and hero content show immediately); `Reveal` checks `matchMedia` and never hides
anything; button hover lift and the eyebrow pulse are `motion-safe`/`motion-reduce` guarded.

## Storefront dark mode (admin-controlled)

Dark mode is the **admin's** choice: **Appearance → Customize Storefront → Global Settings →
Colors & Palette → Website color mode** (Light / Dark), then Save Draft + Publish Live. Shoppers
have no dark/light switch anymore (the avatar-menu and mobile-menu toggles, `useThemeMode` and
the `localStorage.theme` logic were removed).

- **Setting:** `themeSettings.darkMode.mode = "light" | "dark"` (default light).
  - The old `darkMode.enabled` ("visitors may switch") flag is **ignored**. One preset used to set
    it to `true`, so reusing it would have turned stores dark by themselves.
  - Helper: `isStoreDark()` in `src/lib/theme/dark-mode.ts`.
- **No flash:** the root layout renders `<html class="dark">` on the server for dark stores.
  - Never on the admin / super-admin hosts, or `/admin` paths in local dev.
  - The customizer preview toggles the class live (`PreviewRuntime`).
- **Palette** (`darkPalette()`; the compiler emits a full `.dark { ... }` block):
  - Every colour variable gets a dark value, plus `--surface-2`, `--surface-3`, `--border-strong`
    for raised panels, and `color-scheme: dark`.
  - Dark colours the admin picks win. Empty fields are automatic and stay readable:
    - a near-black/navy button flips to a light button with dark text;
    - links and the brand colour are lightened until they pass contrast on the dark page.
  - New optional dark fields: surface, heading, muted text, top bar, link, button background,
    button text.
  - Presets now leave `darkColors` empty (automatic).
- **Every page / component:** `src/app/storefront-dark.css` is generated by
  `node scripts/gen-storefront-dark-css.cjs`. All rules are scoped to `html.dark`, so light mode
  and the admin are unchanged.
  - Fixed greys (`dark:bg-slate-800`, `dark:border-neutral-700`, `dark:text-slate-300`, …) map to
    the theme's dark variables, so the whole site uses one palette and the admin's dark colours
    apply everywhere.
  - Light-only classes with no `dark:` variant (`bg-white`, `text-slate-900`, `border-gray-200`,
    near-black buttons, …) get dark equivalents.
  - Tailwind's default light border colour is replaced. This fixes the white lines under the
    header and in the footer.
  - Inputs and selects follow the page.
  - Add the `keep-light` class to a block that must keep its own light colours (e.g. the pastel
    "Discover more" cards).
  - The generator runs automatically before `npm run dev` and `npm run build` (`predev` /
    `prebuild` in package.json; Vercel runs `prebuild` too). It only emits rules for classes
    the code really uses (it scans `src/`), so the file stays small (~30 KB, ~2.5 KB gzipped)
    and a class added to a component later is covered on the next build.
  - Fixed purple/indigo/violet accents (badges, pills, links, buttons, hero gradients and
    glows such as the collection banner) use the store's own brand (primary) colour in dark
    mode, so no purple shows that the store didn't choose. Dark grey gradient ends use the
    theme's dark surfaces.
  - The price-range slider (rc-slider ships a fixed light blue) uses the brand colour in dark.
  - Hover backgrounds and dark-grey borders that exist only in their light form are mapped too.
  - Light mode is unchanged (e.g. its purple collection banner) - all of this is dark-only.
- **Readability guard on saved dark colours:** an admin-picked dark colour is used only if it
  stays readable. Otherwise the automatic one is used and the key is returned in
  `darkPalette().adjusted`.
  - Rules:
    - background, surface, card, header, footer and top bar must keep light text readable
      (contrast with #fafafa ≥ 7);
    - body text ≥ 4.5, heading ≥ 7 and muted ≥ 3 against the page;
    - the border must be subtle (contrast 1.15-3);
    - button text ≥ 4.5 on the button.
  - Real case: a live store had saved near-black body text (#0d0c0c), a white border and footer
    and a grey header. That was the "black on black" look; it now renders readable without
    touching the stored data.
  - The Colors tab shows a yellow warning listing the adjusted fields. **Use recommended dark
    colors** clears every dark colour back to automatic (saved as `""`).
  - Button hover in dark is derived from the dark button, not the light theme's hover colour.
- **Tests:** `npx tsx --test scripts/test-theme-settings.ts` covers mode handling, the legacy
  flag, the full variable set and contrast. Local QA used an automated contrast audit on 14 pages
  and 5 header/footer/card/cart/product-detail variant combinations.
- **Light colours are never touched by dark mode.** `colors` (light) and `darkColors` are
  separate fields, and the mode switch only writes `darkMode.mode`. Going Light → Dark → Light
  gives back exactly the same light theme. A test checks the light `:root` block is identical in
  both modes. The Colors tab labels the top fields "Light mode colors". An empty dark field is
  saved as `""` (= automatic).
- **Template leftovers removed (storefront):**
  - The mobile menu no longer shows the template's demo text ("Discover the most outstanding
    articles…") or its "Buy this template" button. It shows the store's logo, the store's own
    social links (Settings → General) and the search box.
  - The default blog section sub-heading is now "FROM OUR BLOG" (was "FROM THE CISECO BLOG").
    This applies to newly installed themes only; existing stores can edit it in Customize
    Storefront → Latest Blog.
- **No new env vars.**

## Header category dropdown - columns for long lists

The desktop header dropdown (`src/shared/Navigation/NavigationItem.tsx`, both `dropdown` and
`megaMenu` menu items) lays out its items by count, using `dropdownLayout()`:

| Items | Layout |
|---|---|
| up to 8 | one column, as before |
| 9-16 | two columns |
| more than 16 | three columns |
| more than 36 | the list scrolls inside the card (max 70% of the screen height) |

- Items fill down each column, then the next, so an A-Z list stays easy to scan.
- Long names wrap instead of being cut off with "…".
- A wide card is centred under its menu item and nudged sideways so it stays 16 px inside the
  screen. The caret keeps pointing at the item.
- The first item is no longer permanently highlighted. Only the hovered item highlights.
- No settings or env vars. It adapts to the store's own menu.

## Category / brand / blog banners - always the whole picture

Category pages, brand pages and blog post covers use `src/components/FullImageBanner.tsx`.

- **Before:** these banners used `object-cover` in a fixed-height box (blog: 16:9), so square or
  tall pictures lost most of their top and bottom.
- **Now:**
  - The picture is drawn with `object-contain`, so the whole picture is always visible, whatever
    its shape (wide, square or tall).
  - The space around it is filled with a blurred, zoomed copy of the same picture. That copy is
    requested at 64 px and is nearly free.
  - The box is 16:9 on phones, then 288 / 320 px tall from `sm` / `md` (the same as before).
- No admin setting is needed; existing pictures look right automatically.
- Product card images are not changed. Their fit (cover / contain) is the existing theme setting
  Customize Storefront → Global Settings → Product Cards → image fit.

## Collection pages - filter sidebar

`/collection` and `/collection-2` share one filter design: `FilterSidebarPanel` wraps
`SidebarFilters`.

- **Layout (store owner's choice):**
  - There is no card, no sticky panel and no inner scroll.
  - The filters run down the page next to the products, and the whole page has ONE scroll.
  - An earlier pinned, self-scrolling card was tried and replaced at the owner's request.
- **Order:** Categories → Price Range → Sort Order → Sizes → On Sale Only → Colors. Colors come
  last because that list is usually the longest.
- **Collapsible groups:**
  - Each heading is a button (`aria-expanded`) and shows how many options are chosen, even when
    the group is closed.
  - Sort Order starts closed; the other groups start open.
  - A group with a chosen option always starts open.
- **"+ N more":**
  - Long lists show the first 6 options plus "+ N more" / "Show less" (`VISIBLE_OPTIONS`).
  - A chosen hidden option (for example from a shared link `?color=silver`) opens the list by
    itself.
  - This keeps the sidebar short even with dozens of categories or colours.
- Colour rows read like category rows: checkbox, then swatch, then name. The checkbox uses the
  brand colour.

## Admin list pages: numbered pagination + Back button

**Shared footer:** `src/components/admin/AdminPagination.tsx`.
- Page numbers sit on the **left** (`‹ 1 … 4 5 6 … 18 ›`, at most 7 numbers, using the same
  `paginationSlots()` as the storefront). "Showing 21–40 of 312" sits on the right.
- Left-aligned so the floating Store Assistant button never covers the numbers.
- It is used on Products, Inventory and Categories.

**Products (`/admin/products`):**
- Before, there was only "Page 1" and "Next Page". Now there are numbered pages, 20 per page,
  with URLs like `?page=N`.
- **Firestore cost** (`searchAdminProducts()` in `products.ts`):
  - Next and previous carry a cursor (`?after=` / `?before=`), so they read one page (20 docs).
  - Page 1 and the last page (`limitToLast`) also read one page each.
  - Only a direct click on a number in the middle uses `offset()`. Firestore bills the skipped
    rows as reads too, so that jump costs about page × 20 reads.
  - The total comes from one `count()` aggregation, as before.
- Old `?cursor=` links still open (they land on page 1).
- **Table:**
  - Long names stay on one line with "…", and the full name shows in the tooltip. Long SKUs do
    the same.
  - Price, stock, status and actions never wrap.
  - Below 2xl screens, the row actions (Edit / Duplicate / Trash) show only icons. The label stays
    in the tooltip and for screen readers.
  - The table now fits beside the sidebar at 1440 px.

**Categories (`/admin/categories`):**
- Search box, 25 per page, and the same footer.
- Long names and slugs stay on one line with "…" and a tooltip.
- Paging happens in memory, because all categories are already loaded by one query, so changing
  page adds no Firestore reads.

**Header "Back" button (`AdminShell`):**
- It used to call browser history-back. On a list page that stepped back through `?page=` URLs
  instead of leaving the page.
- Now it shows only on pages *inside* a section (edit, new, bulk…) and goes to that section's list.
  It returns to the same page, filters and search you came from, remembered in `sessionStorage`.
- List pages (`/admin/<section>`, plus `/admin/appearance/<x>`) have no Back button; paging is the
  list's own job.

## Admin pagination on every growing list + Messages inbox

**Pages with numbered pagination** (shared `AdminPagination`, numbers on the left):

| Page | Per page | How a page is read |
|---|---|---|
| Orders, Products | 20 | Firestore pages (`readNumberedPage()`) |
| Customers | 25 | Firestore pages; guest checkouts only on page 1 |
| Blog Posts | 20 | Firestore pages (+1 `count()`) |
| Inventory, Categories, Brands, Reviews | 25 | One query already loads the list, so paging is in memory |
| Messages | 20 | In memory, inside the inbox list |

- Notifications, FAQs, Pages, Testimonials, Slides, Banners and Menus are small by nature and are
  left as they are.
- `src/lib/firebase/repositories/paged-query.ts`, `readNumberedPage()`, decides how each page is
  read:
  - Next and previous use a cursor (`?after=` / `?before=`): one page of reads.
  - Page 1 and the last page (`limitToLast`) are one page each.
  - Only a direct jump to a middle number uses `offset()`. Firestore bills the skipped rows too.
- Old `?cursor=` links fall back to page 1.

**Messages (`/admin/messages`):**

How it works: a shopper fills in the storefront **Contact** page (`/contact`). The message is saved
in `contactSubmissions` with the store's `storeId`, rate-limited per IP, and appears here as unread.
"Reply by email" opens the admin's own email app (`mailto:` with the subject filled in). Nothing is
sent from the platform.

- **Inbox:**
  - Desktop has two panes: the list on the left, the full message on the right. On a phone, the
    list opens a full-screen reader with "← All messages".
  - All / Unread tabs with counts, search across name, email and text, 20 per page.
  - Reader actions: Copy email, Mark read/unread, and Delete (with confirm, only this store's
    messages).
- **Alerts:** the admin shell's existing 20-second poll (`/api/admin/pending-orders`) now also
  returns the unread message count.
  - The sidebar shows **Messages (n)**.
  - A new message shows a "New customer message - Open inbox" toast with the chime.
  - The count is a `count()` aggregation, about 1 read per poll however many messages are unread.
  - Older messages saved without a `read` field are not counted in the badge; they still show as
    unread in the inbox.
- **Limit:** the inbox loads up to 500 messages (`INBOX_LIMIT`, unordered query; sorted
  newest-first in memory).

## Admin inventory page

`/admin/inventory` (`src/app/(admin)/admin/(protected)/inventory/`):

- **Pagination:** before, every tracked product was printed in one long list. Now 25 products per
  page, with a "Showing 26–50 of 120" line and numbered pages. It uses the same
  `paginationSlots()` window as the storefront, so it is never more than 7 buttons.
- **Search** by product name or SKU, and **tabs** with live counts: All / In stock / Low stock / Out
  of stock. The amber header banner links straight to the out-of-stock (or low-stock) list.
- **Everything lives in the URL** (`?q=`, `?filter=low|out|in`, `?page=`), so links and the back
  button work. Changing search or tab goes back to page 1.
- **Cost:** still one Firestore query per page load, same as before. Search, filter and paging
  happen on the server in memory, so moving between pages adds no extra reads per product.
- **Thumbnails:** product thumbnails now appear. `getInventoryProducts()` did not select `images`
  before, so every row showed a box icon.
- **Stock box:**
  - Enter saves and Esc resets.
  - It accepts only whole numbers of 0 or more; anything else gets a red border.
  - Errors show under the box, and the button turns "Saved" for a moment.
- **Phones:** SKU moves under the product name, the "Low alert at" column and thumbnails are
  hidden, and Save becomes an icon, so the table fits without side-scrolling.
- **Floating Store Assistant button:** the page has bottom padding, so the button no longer covers
  the pagination.
- **Whole admin panel:** `AdminShell` resets letter-spacing (`tracking-normal`). A store theme's
  letter-spacing, such as Zyvora's 1px, used to spread out all admin text.

## Store admin sign-in: wrong address check

Before this change, `/admin/login` showed the sign-in form on any address. For a mistyped one such
as `admin-zyvorahub.webriiz.com` (the real store is `zyvora-hub`), every correct password then
failed and the owner could not tell that the address was the problem.

`/admin/login` now runs `checkAdminStore()` from `src/components/admin/AdminStoreUnavailable.tsx`
first. It uses the same store resolver as the protected admin layout and `/api/admin/session`.
What the page shows depends on the address:

| Address | What the page shows |
|---|---|
| Admin address of a live store | The normal sign-in form (unchanged) |
| Admin address with no matching store (typo) | "This admin address is not correct", the address typed, tips, and a **Find my store's admin** button |
| Admin address of a suspended store | "This store's admin is not available", contact support |
| Platform domain (`webriiz.com/admin/login`, linked from the `/login` gateway and footer) | A **Store name** box. The page looks up that store and redirects to its own admin sign-in (custom `admin.domain` when live, otherwise `admin-{slug}`). Unknown or suspended names get "No store found…" |

Notes:

- The store name is normalised: "Zyvora Hub" becomes `zyvora-hub`.
- The finder works without JavaScript (a GET form, `?store=`).
- Store slugs are already public (every storefront is `{slug}.webriiz.com`), so the finder reveals
  nothing new.
- **Colours do not follow the shop's theme:**
  - The sign-in, reset and "address not correct" screens use the fixed, neutral palette in
    `src/components/admin/adminAuthStyle.ts`: dark text, a dark button with white text, and a blue
    link.
  - Before, they picked up the store's theme variables. With Zyvora's light colours (heading
    `#f6f4f4`, button background and text both `#fcfcfc`), the "Admin sign in" heading and the
    "Sign in" button were invisible, white on white.
- `/admin/reset-password` is deliberately **not** checked. Reset links open on the root domain
  (`webriiz.com/admin/reset-password?slug=…`), where no store resolves by design.
- No new environment variables.

## Storefront pagination

`src/shared/Pagination/Pagination.tsx` is shared by `/collection`, `/collection-2`, category,
brand and search pages.

- It used to print **every** page number (18 pages gave 18 circles, 100 pages would overflow).
- It now shows at most 7 slots, however many pages exist: the first page, the last page and the
  current page with one neighbour on each side. Anything else becomes "…". Near either end the
  window stays 5 numbers wide, so the bar does not jump in length:
  `1 2 3 4 5 … 18` · `1 … 8 9 10 … 18` · `1 … 14 15 16 17 18`.
- Prev / Next arrows on both sides. They are greyed out on the first and last page, show the
  words "Prev" / "Next" from tablet width up, and carry `rel="prev"` / `rel="next"`.
- Phones get smaller (36 px) buttons so the whole bar fits on one line.
- Accessibility: `nav aria-label="Pagination"`, `aria-current="page"` on the current page.
- The slot logic is exported as `paginationSlots(current, total)`.

## Homepage "Shop by category" strip

Built by `SectionSliderCategories` with `CardCategory2`. It is used on the homepage and on CMS
pages.

- **Pictures:**
  - The tile picture used to start 56 px down (`top-14`). That was made for the template's
    cut-out demo PNGs, so real photos got an empty band on top and were shrunk.
  - The tile now shows the **whole** picture of any shape, using `WholePicture` from
    `FullImageBanner.tsx`: `object-contain` over a blurred copy of the same picture.
  - Long descriptions are clamped to 3 lines, so all cards are the same height. The full text is
    in the tooltip.
- **Motion:** the old Glide slider only moved when an arrow was clicked. The strip now glides
  slowly and continuously (`SPEED` = 28 px/s) in a seamless loop.
  - The cards are drawn twice, only when they don't all fit. The copy is `inert` and
    `aria-hidden`.
  - It pauses on hover, keyboard focus and touch, and for 2.5 s after a swipe, wheel or arrow.
  - It also pauses when the strip is off screen or the tab is hidden.
  - It never auto-moves for shoppers with "reduce motion" set.
  - The heading arrows move one card (`Heading` now accepts `onNext` / `onPrev`). Phones can
    swipe.
  - The edges fade softly while it loops.
  - Card widths are shares of the strip (container units): about 4 on desktop, 3 on tablet and
    1.4 on phones.


## Product page: sizes, delivery block, gallery slider

**Size buttons** (`src/components/theme/variants/product-detail/SizeGrid.tsx`, used by all four
product page designs, including the default `ProductDetailClient`):

- The old grid had fixed 5/7 columns and UPPERCASE text, so "Medium" / "Extra Large" were squeezed
  and clipped. Each size is now a pill as wide as its label, in the same style as the other options.
- A sold-out size stays visible but is struck through, dashed and can't be clicked
  (`disabled`, `role="radio"`).

**Delivery & Returns block** (`StoreDeliveryInfo.tsx`): every line comes from **Admin → Settings →
Shipping**. Nothing is hardcoded.

- The text is built by `src/lib/shipping/delivery-text.ts`. The admin preview uses the same helper.
  - With free delivery on: "Free on orders of Rs 3,000 or more, otherwise Rs 250".
  - With free delivery off: "Rs 250 per order".
  - With the charge set to 0: "Free delivery".
  - "Delivery time: 2–4 business days" appears when the days are filled in.
- Cart and checkout (`src/lib/checkout/totals.ts`) charge the same amounts. Delivery is free when
  subtotal >= the free-delivery amount, which is why the text says "or more", not "over".

**Admin → Settings → Shipping** (`ShippingRatesFields.tsx`):

- The fields are "Delivery charge per order" and "Free delivery on bigger orders" (a switch plus an
  amount), with the store's currency symbol, and "Delivery time - from / to (days)".
- A "Customers will see (product page)" box shows the exact sentence live. A warning appears when
  "to" < "from".
- Fix: turning free delivery off, or clearing the days, used to keep the old value. `stripUndefined`
  combined with `merge: true` caused it. `updateShippingSettings` now deletes those fields
  (`FieldValue.delete()`) and rejects a negative charge.

**Gallery** (`ProductGallery.tsx`, "thumbnails" layout): with more than one image it moves to the
next image every 4 s (`autoplayMs`, 0 = off), with a short fade. Thumbnails, arrows and the "2 / 3"
counter stay in sync.

- It pauses while the shopper hovers over, touches or focuses the gallery, when the gallery is
  off-screen, and when the tab is hidden.
- It never runs with "reduce motion" turned on.
- A manual click restarts the 4 s countdown.

## Admin product edit page: navigation no longer hangs

**Symptom:** on `/admin/products/<id>/edit`, Back, "Back to products" and every sidebar link only
showed the loader and never left the page. It was worse on products with many images or variants.

**Cause:** an endless re-render loop ("Maximum update depth exceeded" in the console).

- `ImageUploader` reported its upload state in an effect that depended on the `onUploadingChange`
  callback. `ProductForm` passes that callback inline, so it is new on every render.
- `ProductForm.setUploadingKey` always returned a **new** `Set`, even when nothing changed.
- So the effect, the state update and the re-render repeated forever. Next.js navigations are
  low-priority transitions, so the loop kept interrupting them.

**Fix:**

- `setUploadingKey` returns the previous `Set` when the key is already in the right state. This is
  the same pattern `ThemeEditor` already used.
- `ImageUploader` keeps the callback in a ref and calls it only when "uploading" really changes. It
  also reports `false` on unmount, so a variant row removed mid-upload can't leave Save disabled.
  Any form can now pass an inline callback safely.

## Firestore read budget (free plan): why admin pages failed, and what keeps reads low

**Symptom (Dec 2026):** admin pages showed "Something went wrong", a blank white error page, or
Vercel "504 FUNCTION_INVOCATION_TIMEOUT". The Vercel logs said
`8 RESOURCE_EXHAUSTED: Quota exceeded`. The free Firestore plan allows **50,000 document
reads/day for the whole project**, shared by all stores. When that runs out, every query fails
until the daily reset (midnight US Pacific, about 13:00 PKT). The SDK keeps retrying, so Vercel
cuts the request at 10 s.

**Cause, measured** with a production build, a browser and a Firestore read counter (emulator only):

| | Before | After |
|---|---|---|
| Open an admin page (e.g. /admin/products) | ~684 reads | ~29 |
| Open /admin/inventory | ~879 | ~69 (one read per tracked product) |
| Admin tab left open, per minute | ~680 | ~2-4 (poll) |
| Storefront home / product page | 48 / 33 | 29 / 13 |

1. **Sidebar `prefetch={true}`** server-rendered all ~25 admin pages, with all their queries, on
   every admin page load.
2. **Default prefetch** of in-page links (`?filter=`, pagination, edit links) also renders whole
   pages when the link stays inside the same route.
3. The **root layout** re-read the tenant, theme, settings, both menus and the About page on
   every request, including each prefetch. On the admin host that data is never shown.
4. The **admin poll** (every 20 s) read every pending order plus up to 20 notifications each time.

**Rules now in place:**

- Every `<Link>` in the Store Admin and Super Admin uses `prefetch={false}`. Never use
  `prefetch={true}` there.
- So a click still feels instant, `AdminShell` catches admin link clicks and shows the target
  page's skeleton at once (`src/components/admin/RouteSkeleton.tsx`). The skeleton clears when
  the URL changes, or after 20 s as a safety net.
- `src/lib/process-cache.ts` is a per-instance cache for storefront requests only. Each key
  includes the store id or slug, so stores never share entries. It now holds only the tenant
  lookup (`current.ts`, 30 s) and, on cart/checkout/account/order-tracking pages, the layout's
  header/footer data (`layout.tsx`, 30 s). Everything else on the storefront uses the storefront
  data cache below. Admin and Super Admin hosts always read fresh.
- On the admin host the root layout skips menus and the About page. Admin tab metadata (store
  name and favicon) is cached for 60 s per host. Admin pages are now `noindex`.
- `/api/admin/pending-orders` uses `count()` plus the newest pending id as a signature. The
  client sends it back (`?os=`, `?nc=`), and the lists are re-read only when they change. The poll
  runs every 30 s and still pauses while the tab is hidden.
- Error pages: "Try again" now runs `router.refresh()` before `reset()`. Before, it never
  re-fetched the server page. The global error page does a full reload.

**Skeletons:** every admin route has a skeleton that matches its page.

- Forms: `SkeletonFormPage`, used by every `[id]/edit` and `new`. Before, they inherited the
  table skeleton.
- Tables: `SkeletonTablePage`, with a search bar, thumbnail rows and pagination.
- Inventory, Messages and Settings each have their own skeleton.

### Storefront data cache (1 week, cleared on every save)

Storefront pages read their catalogue and settings from the **Next.js Data Cache**. On Vercel
that cache is shared by all server instances. So a page view usually costs **0 Firestore
reads**, however many visitors there are. Every save clears that store's entries at once, so
visitors never wait a week for a change.

| Measured (production build, emulator) | First view | Next views |
|---|---|---|
| Store home | 81 reads (cold) | **0** |
| Product page | 14 | **0** |
| Collection page / search | 54 / 42 | **0** |
| Steady state after 35 s idle, any page | — | ~3 (tenant lookup + time-based banners/blog) |
| Cart (always live) | 8 | 5 |

**How it works** (`src/lib/cache/`):

- `storefront-cache.ts` → `storefrontCached(name, fn)` wraps a repository read with
  `unstable_cache`.
  - Key: store id + function name + arguments.
  - Tags: `store:{storeId}` and `storefront`.
  - `revalidate`: 7 days. This is only a backstop; invalidation does the real work.
- **Wrapped reads:**
  - Products: featured/new/best/sale lists, list, by slug, variants, related, by ids, search, filter facets.
  - Categories, brands, collections.
  - Testimonials, approved reviews, CMS pages and page sections, homepage sections, FAQs, menus.
  - Site settings: general, shipping, payments, analytics, WhatsApp, branding, localization, SEO, tax.
  - The active theme config.
- **Never cached:**
  - Store Admin and Super Admin hosts.
  - Server Actions (`next-action` header) and `/api`.
  - Cart, checkout, order tracking, account pages, login/signup.
  - Requests without an active store.
  - **Time-based reads:** announcement bars, blog posts (publish date), scheduled banners. These stay live.
  - Orders, customers and stock checks during checkout. These go through Server Actions or APIs and are always live.
- **Visitor path:** the middleware sets `x-webriiz-request-path` from the path the visitor
  requested. The client can never set this header.
- **Tenant inside the cache:** `unstable_cache` forbids `headers()` inside the cached function.
  So the wrapper resolves the store first, then runs the read inside an AsyncLocalStorage scope
  (`cache-scope.ts`). `getCurrentTenant()` and `requestMemo()` read the store from that scope.
- **Fallbacks are not cached:** a read that hit an error and returned a fallback calls
  `markCacheDegraded()`. Examples: `safeQuery` with a missing index, or the theme fallback.
  The visitor still sees the fallback, but it is not stored.
- **Cached values are plain JSON:** Firestore Timestamps become millis. A cache miss and a
  cache hit return the same shape.

**Invalidation.** Any of these three clears the cache:

1. **Write hook** (`write-invalidation.ts`, installed in `adminDb()`). After any successful
   Firestore commit, it clears the store whose storefront content changed. Every Admin SDK
   write ends in `WriteBatch._commit`: doc set/update/delete, add, batch, transaction and
   BulkWriter. That covers every path: admin forms, bulk import, HHC supplier sync, stock
   decrement on orders, review moderation, Super Admin edits and the theme installer.
   - Content collections: products (+variants), categories, brands, collections, pages
     (+sections), FAQs, testimonials, homepage sections, menus, site settings, the
     `themeSettings` active doc, themes, banners, announcement bars, and the store doc.
   - Orders, customers, visitors, analytics, notifications and the theme draft never clear it.
   - Verified on its own: with the explicit call switched off, an admin price change still
     showed on the storefront on the next view.
2. **Admin actions** call `revalidateCurrentStorefront()`. This replaces the old
   `revalidatePath("/", "layout")` and `revalidatePath("/product"…)` calls, which cleared
   **every store on the platform**. Now only the saving store is cleared.
3. **Super Admin button: "Clear storefront cache"**
   - On a store's page, it clears that store.
   - In Super Admin → Platform Settings, "Clear cache for all stores" clears every store.
   - Use it only after editing data directly in the Firebase console, which bypasses the app.
   - Store admins don't have it, and don't need it: their saves clear their store automatically.
   - Actions: `src/app/(superadmin)/superadmin/(protected)/cache-actions.ts` (`requireSuperAdmin`).

**Kill switch:** set `STOREFRONT_DATA_CACHE=off` (see `.env.example`). Every read then goes to
Firestore, as before.

**Adding a new storefront read:** wrap it with `storefrontCached("uniqueName", fn)` only if it
doesn't depend on the current time or the visitor. **Adding a new content collection:** add it
to `STOREFRONT_CONTENT_COLLECTIONS` in `write-invalidation.ts`. Top-level `reviews` and
`blogPosts` have no store id in their path: review moderation also rewrites the product (which
clears its store), and blog reads are not cached.

**Tests:**

- `npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-storefront-cache.ts`
  covers write-path mapping, the commit hook (after success only, never on failure), tags,
  scope isolation and live paths.
- Verified end to end on a production build:
  - Two-store isolation.
  - A direct database edit stays cached until the Super Admin button is used.
  - An admin price change shows immediately.
  - Clearing one store leaves the other cached.
  - "Clear all" clears both.

### Image-led homepage sections & "Fashion / Editorial" starting layout

For clothing, fabric and lookbook stores the homepage middle can be built from big pictures.
The header, footer, hero slides and theme colours are unchanged: these are ordinary homepage
sections, added in **Appearance → Customize Storefront → Add Section**.

| Section (`type`) | What it shows | Layout options |
|---|---|---|
| **Image Banner** (`imageBanner`) | One large picture with heading, small top text and up to 2 buttons. Optional separate portrait picture for phones. | `full` (edge to edge, text on picture), `split-left` / `split-right` (picture + text side by side), `boxed`. Height medium / large / full screen; text bottom-left / bottom-center / center. |
| **Image Tiles** (`imageTiles`) | Big picture tiles (collections, categories, edits), each with a link. | `grid` (auto or 2-6 columns), `mosaic` (first tile large; best with 3 or 5), `carousel` (swipe row). Picture shape tall 2:3 / square / wide; title under or on the picture; optional edge to edge. |
| **Product Grid (Large Pictures)** (`productGrid`) | Products in a grid (not a slider) with tall 2:3 pictures; second photo on hover; optional "View all" button. | Products: all / new arrivals / featured / best sellers / on sale / picked by hand. 2-4 columns. Fewer products than columns are centred at the same card size. |

- Switching **Layout** keeps the section's content, so a merchant can try each look.
- Sections hide themselves when empty: a banner with no picture and no heading, tiles with no
  pictures, a grid with no products.
- Merchant links go through `safeHref()` (`src/components/editorial/editorial-utils.ts`): only
  `/path`, `#anchor` and `http(s)://` become links. `javascript:`, `data:` and `//host` are dropped.
- Product cards gained a **2:3 "Tall Fashion"** picture ratio (Global Settings → Product Cards
  and the product-section inspector), for model photos.
- Code: `src/components/editorial/*`, renderer cases in `src/app/HomeContent.tsx`, editor
  `customize/inspectors/EditorialSectionInspector.tsx`, labels in `homepage/section-meta.ts`.

**Starting layout at store creation.** Super Admin → Create Store → step 1 has a
**Storefront homepage** choice:

- **Standard** (default): the same homepage as before, unchanged.
- **Fashion / Editorial**: hero slides, *Shop by Collection* tiles (the demo categories),
  *New In* product grid, a picture-left banner, *Featured* grid, a full-width banner and the
  newsletter. Product cards start at 2:3 with the hover photo on.

The section list is `fashionHomepageSections()` in `src/lib/themes/fashion-homepage.ts`;
`installDefaultTheme(ref, { homepageLayout })` writes it. The server only accepts
`"standard"` or `"fashion"`; anything else installs Standard. The banners start with stock
pictures, which the merchant replaces in the Customizer. Existing stores are not changed.
They can add the same sections themselves.

Tests: `npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-editorial-sections.ts`
(6/6). Checked on the emulator: a Fashion store and a Standard store were created with the real
installer. Desktop and phone had no horizontal scroll and no page errors. The Standard
homepage rendered the same sections as before. Switching a banner's layout in the Customizer
updated the preview at once.

### Store Admin & Super Admin read cache (fewer Firestore reads)
Admin pages now reuse cached results for data that does not need to be live. Files:
`src/lib/cache/admin-cache.ts`, `src/lib/cache/superadmin-cache.ts` and `src/lib/cache/cache-values.ts`.

- **What is cached (up to 10 min, tag `admin:{storeId}`):**
  - dashboard counts (`tenantCollection` + `isDeleted == false`; this also fixes a bug where
    the dashboard counted root collections);
  - order stats, revenue trend and top-selling products (from the latest 300 orders);
  - customer count and guests;
  - inventory list and the low-stock preview;
  - reviews product list and Customizer product/category pickers;
  - storefront helpers used inside admin pages.
- **Cleared automatically:** the Firestore write hook (`write-invalidation.ts`) clears
  `admin:{storeId}` after any write to store content, orders, customers or notifications.
  A write to the store document itself clears `superadmin-data`. The Super Admin
  "Clear cache" buttons clear storefront, admin and super admin caches.
- **Always live:** server actions (saves), unread-messages count and the order/notification
  write paths.
- **Pending-orders poll:** the result is cached and its state is kept in localStorage. Polling
  runs every 30 s while active and every 2 min after 10 min idle (`poller.ts` `idleIntervalMs`).
  Each poll costs about 3 reads.
- **Super Admin:** store return rates are cached for 10 min.
- **Kill switch:** `ADMIN_DATA_CACHE=off`.
- **Caveat:** a direct database edit (Firebase console) is not seen until the cache expires
  or "Clear cache" is used.

Reads measured on the emulator per page load (before → after):

| Page | Before | After |
|---|---|---|
| Dashboard | 281 | 21 |
| Inventory | 187 | 14 |
| Reviews | 192 | 19 |
| Analytics | 195 | 21 |
| Customize | 363 | 41 |
| Customers | 150 | 39 |
| Super Admin home | 262 | 19 |
| Super Admin stores | 276 | 33 |
| Admin tab open 3 min | 54 | 24 |

Tests: `scripts/test-storefront-cache.ts` (7/7) and `scripts/test-notifications-checkout.ts` (18/18).

### Security audit (Dec 2026): tenant isolation fixes
Fixed and proven on the emulator (each test fails on the old code and passes on the new code):

- **Review moderation across stores (High).** `reviews` is one root collection shared by all
  stores. Approve, reject and delete took a review id from the browser without checking its store,
  so a Store A admin could change or delete Store B's reviews. `reviews/actions.ts` now requires
  the review to belong to the given product, and that product to be in the admin's own store.
- **Firestore rules (High).** Any store admin's browser token could write every root `reviews`
  doc and read/write root `users` (legacy, unused). Both are now Super Admin only.
  **These rules must be deployed to take effect** (`firebase deploy --only firestore:rules,storage`).
- **Storage rules (Medium).** Any store admin could write or delete any Firebase Storage file in
  any store. Images go to Cloudinary through the server, so Storage writes are now Super Admin only.
  Reads are unchanged.
- **Checkout oversell (Medium).** The same product sent as two cart lines passed the stock check
  twice but was deducted once. Lines are now merged (`mergeOrderLines`). The same change caps an
  order at 100 lines, rejects ids containing `/`, and only accepts a well-formed idempotency key.

Also fixed in the same pass:
- **Browser writes locked (High, rules).** No browser code writes Firestore; every save goes
  through the server. Yet a store admin's token could write their own store's orders,
  `transactions`, `financeReports`, payment settings, backup approvals and COD verifications
  straight from the SDK (e.g. to change commission figures). All browser writes are now
  Super Admin only. Reads are unchanged.
- **Delivery confirmation link (Medium).** WhatsApp and email scanners open links to build
  previews, and that was enough to confirm or dispute a delivery. Opening the link now only shows a
  page; the customer's button (POST) records the answer. The store now comes from the link's
  host. Orders have no `storeId` field, so the old `store=` value was empty and every link
  said "Invalid Link".
- **Admin login origin (Low).** `/api/admin/session` refused nothing when the Origin header was
  missing. It now falls back to Referer and refuses requests with neither.

Checked and found safe:
- `requireAdmin` ties the session's store to the host; middleware strips forged tenant headers.
- Every admin action uses `tenantCollection`. Blog posts check `storeId`.
- Uploads and image deletes stay inside the store's Cloudinary folder.
- Checkout prices come from the database.
- Custom domains can't be claimed if another store has them and need ownership proof.
- Clone copies no products.
- Admin cache keys include the store id.

Test: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8086 GCLOUD_PROJECT=demo-p0 FIREBASE_PROJECT_ID=demo-p0 npx tsx --require ./scripts/stub-server-only.cjs --test scripts/test-tenant-isolation-emulator.ts` (7/7).
The emulator must load `firestore.rules` (`"firestore": { "rules": "firestore.rules" }` in its
firebase.json). Without it, `test-private-settings-rules-emulator.ts` fails 0/3; with it, 3/3.

### Fashion theme polish: full-width lookbook look + model photos (Dec 2026)
The "Fashion / Editorial" layout (Super Admin → Create Store) now starts as a clothing store:
- **Demo content:**
  - 4 categories: Lawn Collection, Embroidered, Formals, Printed Essentials.
  - 10 women's suits, most with 2 photos so the second one shows on hover. Prices are in PKR and
    roughly converted when the store sells in another currency.
  - 3 hero slides.
  - All pictures are free Pexels photos of models in Pakistani clothes (Pexels License: free
    for commercial use, no attribution). The standard layout is unchanged.
- **Theme:**
  - **Lookbook** product card: full model photo with no frame, serif name with the price on the
    right, a small round bag button (opens a size row when the product has sizes), and only a
    "% off" tag.
  - Playfair Display headings.
  - Full-width photo hero.
  - Shop and category pages full width, 4 per row, filters on top.
  - Header and footer unchanged.
- **Section options** (also available to every store in the Customizer):
  - Product Grid: **Swipe row** layout with arrow buttons; 5 columns.
  - Image Tiles and Product Grid: **Stretch edge to edge** and **Title style → Left, small
    capitals**.
  - Image Tiles: **Small tag on the picture** (white pill label); the swipe row has arrows.
  - Product Cards: **Lookbook (fashion)**.
  - Shop page: **Stretch edge to edge** (`collection.fullWidth`).
- **Files:**
  - `src/components/theme/variants/product-cards/LookbookCard.tsx`
  - `src/components/editorial/EditorialCarousel.tsx`
  - `src/components/editorial/EditorialHeading.tsx`
  - `src/lib/themes/fashion-homepage.ts`
- **Tests:**
  - `test-editorial-sections.ts`: 8/8.
  - Store Assistant: 213/213.
  - Emulator check, desktop and phone: no page errors and no horizontal scroll on the
    homepage, collection or category pages, for both the Fashion and the Standard store.
- Existing stores are not changed. A merchant can switch any of these in Appearance →
  Customize.

### Orders Kanban board (Dec 2026)
**Sales → Orders** now has a **List | Kanban** switch at the top right (`/admin/orders?view=kanban`).
- **Columns:** one per status: Pending, Confirmed, Processing, Packed, Shipped, Delivered, Cancelled. Each shows its order count.
- **Cards:** order number, payment badge (Unpaid / Proof sent / Paid), method (COD / Bank / JazzCash), customer, items, total, time, city and phone.
- **Moving an order:** press the card's button (Confirm ›, Processing ›, Packed ›, Shipped ›, Delivered ›), or drag the card onto the next column on a computer.
  - It runs the same `updateOrderStatus` action as the order page, so the same rules and side effects apply: one step at a time, COD verification, WhatsApp updates, courier booking on Shipped, COD marked paid on Delivered.
  - Columns an order can't go to fade out while dragging; dropping there changes nothing.
  - **Cancel** asks for a reason.
  - If the server refuses (for example an unverified COD order), the card goes back and an error with an "Open order" link appears.
- **Reads:** the board loads the newest 20 orders per column (10 for Delivered and Cancelled) plus a count per column. It goes through the admin cache (`ordersBoard`), which clears on every order write. "+ N more in list view" opens the filtered list.
- **Search** on the board filters the loaded cards by order number, name, phone or city. **Refresh** reloads the board.
- Files: `src/app/(admin)/admin/(protected)/orders/OrdersKanbanClient.tsx`, `orders/page.tsx`, and `getOrdersBoard` in `src/lib/firebase/repositories/orders.ts`. It uses the existing `orders (orderStatus, createdAt)` index.
- No new environment variables.

### Super Admin UI tidy-up (Dec 2026)
Layout and typography only; no behaviour changes.
- **Store Directory** (`/superadmin/stores`):
  - Each store shows its initials, name, slug, and Storefront ↗ / Admin ↗ links on their own line, in one column.
  - Status and return-rate pills have a coloured dot; the return-rate pill shows the order count ("12% of 40"). Stores with no orders show "No orders".
  - Created and last-updated dates share one column (e.g. "17 Dec 2026").
  - The theme column only shows on very wide screens (2xl).
  - Row actions are compact: Suspend/Activate, plus key (reset password) and archive icon buttons with tooltips.
  - The whole table fits a ~1250px-wide browser without sideways scrolling.
- **Dashboard:** stat cards use the normal font instead of monospace; revenue card labels and help text are tidier.
- **Store page:** the "Clear storefront cache" button stays on one line.
- No new environment variables.

### Catalogue website mode (Dec 2026)
A store can be a normal **Online store** (cart, checkout, orders) or a **Catalogue website**: a
showcase site with products and an Enquire button but no cart. Same data model, same admin.

- **Where it is set:** Super Admin → Create Store → "Website type", or later on the store's page
  → Lifecycle & Actions → "Website type" (confirm dialog). Stored as `storeMode` on `stores/{id}`
  (`"ecommerce"` | `"catalogue"`). Stores without the field are online stores, so existing stores
  are unchanged. Switching never deletes data; switching back brings every tab and order back.
- **Storefront (catalogue):**
  - No Add to cart, Buy now, Quick add, wishlist/compare/account or cart icon anywhere; one
    enquiry-style product card (photo, name, two key specs, "View details").
  - `/cart`, `/checkout`, `/compare`, account pages and `/order-tracking` redirect to `/collection`.
  - The server also refuses orders (`createGuestOrder`), so there is no back door.
  - Product page: specifications table (from product attributes), "Interested in this?" panel
    with WhatsApp (Settings → WhatsApp number), Call (store phone) and an enquiry form. Enquiries
    arrive in Store Admin → Messages.
  - Prices are hidden ("Price on request") unless Settings → General → "Show prices on the
    website" is on. The price filter and "On sale" filters follow the same rule.
- **Store Admin (catalogue):**
  - Hidden: Orders (list and Kanban), Customers, Finance, Inventory, HHC Dropshipping; Settings
    tabs Shipping, Courier, Payments, Commission, Tax and Email Templates; product form stock,
    variants, cross-sell and "On sale"; customizer cart surfaces. Opening a hidden page directly
    redirects to `/admin` (checked on the server).
  - Dashboard shows products, categories, brands and unread enquiries.
  - Store Assistant answers online-store-only topics with "not available on a catalogue website".
- **New store content:** a catalogue store gets a machinery demo (5 categories, 10 machines with
  specs, hero banners, "Products we deal" tiles, enquiry banner) using free Pexels photos.
- **Reads:** online stores read nothing extra (the store record is already loaded per request).
  Catalogue stores read the WhatsApp settings once (storefront cache), and their product page
  skips variants, reviews, shipping and payment reads.
- A mode switch shows on the storefront within ~30 seconds (same as suspend/activate).
- No new environment variables.
- Tests: `scripts/test-tenant-isolation-emulator.ts` (orders refused for catalogue stores),
  `scripts/test-editorial-sections.ts` (catalogue content), `scripts/test-store-assistant.ts`.

### Images: no Vercel Image Optimization (Dec 2026)
Vercel Hobby allows 5,000 image transformations a month, and every image × width × format
counts. Images are now resized by their own host instead, via a global `next/image` loader
(`next.config.js` → `images.loader: "custom"`, file `src/lib/images/loader.ts`):
- **Our Cloudinary images** (`NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`): Cloudinary resizes them to one
  of 3 widths (400 / 800 / 1600), WebP, `q_auto`, never upscaled (`c_limit`). Border trim is kept
  when the URL asked for it. Each image costs at most 3 Cloudinary transformations, once (derived
  images are cached). Cloudinary free plan: 25 credits a month (1 credit = 1,000 transformations
  or 1 GB bandwidth).
- **Pexels / Unsplash demo photos:** their own free resizing (`?w=`).
- **Everything else** (local files, SVG logos, images from other sites): served as-is.
- Uploads were already compressed before saving (browser + sharp), unchanged.
- No data changes; image URLs in the database stay the same. No new environment variables.
- Test: `npx tsx --test scripts/test-image-loader.ts`.
- To go back to Vercel optimization, remove `loader`/`loaderFile` from `next.config.js`.
