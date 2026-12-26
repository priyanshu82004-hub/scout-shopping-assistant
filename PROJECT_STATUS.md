# Project Status (updated 2026-12-26)

## Objective
AI shopping assistant: natural-language requirements to real products, comparison and explained
recommendations. Never fabricate product data. Interview showcase; India / INR first.

## Stack
Next.js 16, React 19, Tailwind 4 | Express 5, TypeScript 5.9, Zod 4 | PostgreSQL 16, Prisma 7
(pg adapter) | Vitest 3 | Docker Compose. shadcn/ui and Lucide: add in Phase 9.

## Done
- Phase 1: workspace was empty, so this is a new build.
- Phase 2: API foundation (env validation, helmet, CORS, rate limit, 32kb body limit, safe errors),
  Prisma schema + initial migration, status page, Docker files.

- Phase 3: auth (scrypt hashing, JWT in HTTP-only SameSite=Lax cookie, Origin check, 10 per 15 min
  limit on signup/signin, logout revokes all of a user's sessions via tokenVersion).

## Important files
- backend/src/routes/auth.ts, controllers/authController.ts, middleware/{auth,originCheck}.ts,
  repositories/userRepository.ts, services/{password,token}.ts
- backend/src/{app,server}.ts, config/env.ts, routes/health.ts
- backend/prisma/schema.prisma, backend/prisma.config.ts
- frontend/src/app/page.tsx, components/SystemStatus.tsx
- docker-compose.yml, .env.example

## Database
User, Conversation, Message, Product (unique source+externalId), ProductPrice, Wishlist,
ShoppingPreference. User deletion cascades.

## APIs
GET /api/health
POST /api/auth/signup, POST /api/auth/signin, GET /api/auth/me, POST /api/auth/logout
GET /api/products?q=&minPrice=&maxPrice= (signed in, 10/min, 6h in-memory cache)

## Product data decision
SerpApi Google Shopping (gl=in) behind a `ProductProvider` interface. It is a third party that
collects Google results, not a retailer API; review its terms. Free plan when checked: 250
searches/month, 50/hour, so cache results. Do not assume it returns full specs (CPU, RAM, battery):
check real responses and show missing values as "not available".

- Phase 4: ProductProvider + SerpApi adapter in backend/src/services/products, route in
  routes/products.ts. Only tested with mocks: no live SerpApi call yet. Google Shopping has no brand or
  spec fields. Price is null unless shown in rupees.

## Verified
- Backend typecheck, lint, 29 tests, build. Auth flow run end to end against real Postgres. Frontend typecheck, lint, build.
- Migration SQL applied to a real Postgres 16; Prisma create and cascade-delete smoke test passed.
- Both production builds started; /api/health reported the database up.

## Not verified / known issues
- Docker: no daemon here. The first user run hit a Prisma `.ts` import crash, fixed with
  importFileExtension = "js" (verified by reproducing the image build order). Full compose run pending.
- Migration SQL is hand-written (Prisma engine download was blocked). On your machine run
  `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` against a
  migrated database; it should report no changes.
- Browser rendering of the status page not checked.
- `npm audit`: advisories in Prisma tooling and Vitest dependencies; re-check before deploying.
- No frontend tests or sign-in pages yet (Phase 9).
- Signup reveals whether an email is registered. Rate limits are in memory (single instance).

- Phase 5 (partial): /search page (sign-in, price limit, sorting, price warnings), `condition` from
  SerpApi second_hand_condition. Not done: result persistence, browser check.

- Phase 6: POST /api/assistant {message} -> Gemini (services/intent.ts) -> {query,minPrice,maxPrice};
  "Ask AI" box on /search. Tested with mocks only, no live Gemini call.

- Phase 7: compare up to 3 results on /search; specs parsed from titles. Not browser-checked.

- Phase 8 (built before 7): comparison, listed above as "Phase 7".
- Recommendations (plan Phase 7): POST /api/assistant/recommend; mocks only.

- Phase 9 (basic): /login page, sign out, restyled /search. No shadcn/Lucide. Not browser-checked.

- Recommendations (plan Phase 7) is done.
- Phase 10: wishlist API and /wishlist page.
- Phase 11: API and service tests; Docker health check fixed. No frontend tests.
- Phase 12: price history, recorded on save and when a later search returns a new price. No scheduled checks or alerts.

- Frontend: shared navigation, common styles, last search kept for the browser tab.

## Remaining
Optional: scheduled price checks and alerts, frontend tests, shadcn/Lucide.


## Conversational agent update
- Added a Gemini-powered conversational shopping agent at `/assistant`.
- Added an authenticated `/api/assistant/chat` endpoint with a bounded conversation context.
- The agent can ask clarifying questions or invoke product search with query and INR price constraints.
- Search results are passed back to the user and compact product context is retained for follow-up comparisons.
- Added PostgreSQL-backed conversation/message persistence using the existing Prisma models.
- Added recent conversation loading and switching in the assistant UI.
- Existing direct search, recommendation, authentication and wishlist flows remain available.
- Needs verification with configured Gemini and SerpApi keys, PostgreSQL, and a production build.
