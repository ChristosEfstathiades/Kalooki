# CLAUDE.md (apps/backend)

Backend-specific guidance for the AdonisJS API. Repo-wide context, commands, and coding conventions are in the root `CLAUDE.md`.

## Where the logic lives
Controllers are thin: they validate, call a service, and serialize. Domain logic belongs in `app/services/*.ts` — one module per domain, exporting functions rather than classes — and services are what the socket layer calls too, which is why they must not depend on `HttpContext`. The live game is its own three-layer subsystem under `app/services/game/`; the root `CLAUDE.md` describes the split and the in-memory-state constraint, and it is worth reading before changing anything in there.

## Generated schema, hand-written models
`app/models/*.ts` do **not** declare columns. Instead, `database/schema.ts` is **auto-generated from migrations** (marked DO NOT EDIT) and exports one `*Schema` base class per table with all `@column` definitions. Models compose from these:

```ts
export default class User extends compose(UserSchema, withAuthFinder(hash)) { ... }
```

**After changing a migration, run `node ace migration:run` to regenerate `database/schema.ts`.** Add validation constraints tied to the schema in `database/schema_rules.ts`. To change a column, edit the migration — not the generated schema.

## Init hooks generate the client (`adonisrc.ts`)
Two init hooks run on boot/build:
- `indexEntities({ transformers: { enabled: true } })` — indexes controllers/transformers into `#generated/*` (`.adonisjs/server/`).
- `generateRegistry()` (Tuyau) — emits the type-safe client under `.adonisjs/client/`, exported from `package.json` as `@KalookiOnline/backend/data` and `/registry` for frontend apps to consume.

Routes reference controllers through the generated registry, not direct imports:
```ts
import { controllers } from '#generated/controllers'
router.post('signup', [controllers.NewAccount, 'store'])
```

## Response shape: `ctx.serialize()` + transformers
`providers/api_provider.ts` augments `HttpContext` with a `serialize()` method (and `serialize.withoutWrapping()`) backed by a custom `ApiSerializer`. **All responses are wrapped under a `data` key** and paginated Lucid results get standardized metadata. Controllers shape model output through `BaseTransformer` subclasses in `app/transformers/` before serializing:
```ts
return serialize({ user: UserTransformer.transform(user), token: ... })
```

**Gotcha: use `type` aliases, never `interface`, for anything a controller serializes.** The serializer's return type only wraps the payload in `data` when the value satisfies its JSON constraint, and an `interface` has no implicit index signature, so it silently fails that check — `serialize()` then types as the bare payload and the generated client loses the `data` wrapper (the runtime response still has it, so this shows up as a type error in the consuming app, not a test failure). Declare shapes returned through `serialize()` as `export type X = { ... }`.

## Auth: two guards
`config/auth.ts` defines `api` (opaque access tokens via `DbAccessTokensProvider`, the **default** guard, stateless) and `web` (session). Signup/login mint an access token (`User.accessTokens.create`). Protected routes use the named `auth()` middleware; `silent_auth_middleware` runs globally to populate the user when a token is present without forcing auth.

## Moderation wordlist is untracked
The words the chat censor and the username filter look for live in `resources/wordlist.json`, which is **gitignored**, so they are not kept in the repository. `resources/wordlist.example.json` is tracked, documents every list, and works as a drop-in copy for a fresh checkout:

```
cp resources/wordlist.example.json resources/wordlist.json
```

`#services/wordlist` reads and validates it at boot and **throws if it is missing**, the same way a missing `.env` stops the server: an unfiltered chat is a worse failure than one that will not start. `#services/profanity_filter` and `#services/username_filter` hold the matching rules and no words. Tests derive their fixtures from the loaded lists (`#tests/helpers/wordlist`), so specs never hardcode a word; keep it that way when adding cases. The file is in `metaFiles`, so `node ace build` copies it into `build/`; a deploy has to place it there like any other secret.

## Rate limiting
Every route group carries a throttle defined in `start/limiter.ts`: `authThrottle` (per-IP, on signup/login/email verification) and `apiThrottle` (keyed by user id, falling back to IP via silent auth). The failed-login lockout and the per-account group-creation cap are consumed inside their controllers instead, so only a request that gets that far spends a slot. Limits are exported constants because the limiter manager caches instances by option values and tests need to reach the same ones.

## Email
Outgoing mail goes through `@adonisjs/mail` with **Resend** as the only configured mailer (`config/mail.ts`). One mailer is defined on purpose: a fallback transport that silently accepts messages in production is how "the verification email never arrived" becomes an invisible failure. The single transactional message today is the signup verification link.

Without `RESEND_API_KEY`, `#services/email_verification_service` logs the verification link instead of sending it, and **throws in production** rather than leaving an account unusable. So development and tests never post to a real provider, and a misconfigured production deploy fails loudly. `MAIL_FROM_ADDRESS` must sit on a domain verified with Resend (SPF + DKIM) or the provider rejects the message. Verification links point at `FRONTEND_URL` (the player site), not the API, and fall back to `APP_URL` when unset, which is only correct for a same-origin deployment.

Whether verification is enforced at all is `isEmailVerificationRequired()` in the same service: never outside production, and in production unless `REQUIRE_EMAIL_VERIFICATION=false`. The signup and login controllers both ask it, so never test `app.inProduction` directly for this. The live site runs with it off until it has a sending domain; accounts created meanwhile stay unverified and are asked to verify once it is switched back on.

## Database in production
`config/database.ts` takes `DATABASE_URL` (a full connection string, which is what Render's blueprint hands over) and falls back to the discrete `PG_*` variables when it is unset.

## Tests
Two suites, and which one a test belongs in follows from the layering above. `tests/unit/` exercises pure modules with no I/O — the game engine, melds, bots and even the match service run against a deterministic `Rng` (`const rng: Rng = () => 0`) and the match service's injected emitter, so they are fast and reproducible. `tests/functional/` migrates a SQLite database and starts the HTTP server (`tests/bootstrap.ts`), then drives real endpoints through the Japa API client. Prefer a unit test for anything rule-shaped; reach for functional when the behaviour is the route, middleware or auth.

## Import aliases
Subpath imports (`#controllers/*`, `#models/*`, `#validators/*`, `#transformers/*`, `#generated/*`, `#database/*`, etc.) are defined in `apps/backend/package.json` `imports`. Use these rather than relative paths.
