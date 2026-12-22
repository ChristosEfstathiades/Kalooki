# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This repo is building **Kalooki Online** — a website for playing the multiplayer card game Kalooki (aka Kaluki), a Rummy-family game popular in the UK, Jamaica, and Cyprus. Users need an account to play, and can play public matches against strangers (fixed classic ruleset) or private matches with friends (customisable rules). Games run in real time over websockets. The site also has content pages (how to play/rules, tips and tricks, contact/support, privacy policy), friends, private groups with group chat, a global chatroom, and match history.

The codebase is a Turborepo monorepo (npm workspaces) with three apps:
- **`apps/backend`** — an AdonisJS 7 (next-major/experimental) HTTP API using Lucid ORM, token-based auth, and Tuyau for generating a type-safe client. Started from an AdonisJS API starter kit.
- **`apps/frontend`** — a **TanStack Start + React 19** app that consumes the backend via the generated Tuyau client. Kept separate so future mobile/desktop apps can reuse the same API.
- **`apps/admin`** — a plain Vite + React 19 SPA for `admin.{domain}`, the admin-only site. Separate from the frontend so no admin code ships in the player bundle.

### Product docs (source of truth)
Product and design intent live in `Docs/` — consult and keep these in sync when working on features:
- `Docs/Overview.md` — high-level product summary and how the docs fit together.
- `Docs/features.md` — user accounts, friends, private groups, global chat, match history, game modes.
- `Docs/Kalooki.md` — full game rules, scoring, timers/disconnect handling, and custom-rule options for private games.
- `Docs/Architecture.md` — frontend/backend split, auth, realtime, DB.
- `Docs/Coding-Conventions.md` — coding conventions (summarised below).
- `Docs/Frontend-design.md` — UI/UX direction, theme/colours, and per-page layout.
- `Docs/build-prompt.md` — the original brief the project was built from; useful for intent, not a current spec.

### Engineering notes
`Developer/` holds working notes rather than product intent — the answers to "how do I do this here":
- `Developer/Commands.md` — command cheat sheet, including **which `migration:rollback` flags destroy the entire database** (`--batch=0`, and a bare rollback after a fresh setup). Read it before running any rollback.
- `Developer/AUDIT.md` — security/robustness audit with numbered findings (`G1`, `SC1`, …) that route and provider comments cite by id.
- `Developer/Deployment.md`, `deployment-render.md`, `deployment-pi.md` — deployment guides; Render is the live target.
- `Developer/Chat-Moderation.md` — censorship and moderation design.
- `Developer/TODO.md`, `Developer/rollout.md` — outstanding work and rollout plan.

Both directories are capitalised (`Docs/`, `Developer/`); some in-code comments still spell the first one `docs/`, which only resolves on a case-insensitive filesystem.

### Roles & moderation
Accounts hold one of three hierarchical roles: `player`, `moderator`, `admin`. Moderators are regular players who can delete messages in the global and in-game chats (never private group chats) and ban or mute users, via controls shown inline on the player site. Admins get everything a moderator has plus `admin.{domain}`. Acting on another user requires strictly outranking them, enforced in `#services/moderation_service`; every action is written to a `moderation_actions` audit trail. Bootstrap the first admin with `node ace user:role <username> admin`. See `Docs/features.md` (Roles & Moderation).

Chat censorship and username filtering read their wordlists from `apps/backend/resources/wordlist.json`, which is **gitignored on purpose** so the words stay out of the repository. Copy `resources/wordlist.example.json` to `resources/wordlist.json` on a fresh checkout or the server refuses to boot; `apps/backend/CLAUDE.md` has the details.

### Auth & signup
Accounts require an email, a unique username, and a password (min 8 chars, ≥1 symbol and ≥1 capital) plus confirmation. Avatars are DiceBear "bottts" robots generated from the username — there is no photo upload. Email verification is enforced **only in production**, and even there `REQUIRE_EMAIL_VERIFICATION=false` switches it off (the live site runs that way until it has a domain Resend can send from); in development accounts are active immediately. Signin offers a "remember me" option. Only authenticated users can play, and players must not be able to see other players' hidden state (e.g. opponents' cards).

### Fresh checkout
Two things stop the backend booting, and both are gitignored on purpose:
- `cp apps/backend/.env.example apps/backend/.env`, then `node ace generate:key` to fill `APP_KEY` — `start/env.ts` validates on boot and `APP_KEY` has no default. `.env.example` documents every optional variable (Postgres, CORS, Resend, chat link hosts).
- `cp apps/backend/resources/wordlist.example.json apps/backend/resources/wordlist.json` — see Roles & moderation above.

## Commands

Root scripts run through Turbo across all workspaces; each app's `package.json` lists its own.

Dev ports: backend **3333**, player site **3000**, admin site **3001**.

- `turbo test` depends on `build` — the schema/registry generation must run before tests.
- Run a subset of tests with Japa filters, e.g. `node ace test --files="user"`, `--groups="..."`, `--tags="..."`, or a single suite with `node ace test unit`. Suites are `unit` (`tests/unit/**/*.spec.ts`, 2s timeout) and `functional` (`tests/functional/**/*.spec.ts`, 30s).
- Ace is the CLI for everything else: `node ace list` to see commands, `node ace make:controller`, `node ace migration:run`, etc. `node ace list:routes` is the quickest confirmation that a new route registered.
- Project commands in `apps/backend/commands/`: `node ace user:role <username|email> <player|moderator|admin>` (the only way to create the first admin) and `node ace accounts:purge` (hard-deletes accounts past their soft-delete grace period).
- Development data is SQLite at `apps/backend/tmp/db.sqlite3` — gitignored, so it is the only copy of it anywhere; tests use a separate `tmp/test.sqlite3`. Production is Postgres.
- `.claude/skills/verify` is a project skill describing how to run and observe the app end-to-end on this machine: checking whether the dev servers are already up before restarting them, seeding users through the real signup API, inserting finished matches straight into `matches`/`match_players`, and screenshotting authed pages (and driving dnd-kit drags) with headless Edge over CDP. Read it before building a one-off harness.
- `database/schema.ts` **fails `npm run lint`**. It is generated, marked DO NOT EDIT, and rewritten on every `migration:run`, so the errors come straight back — not something you broke.

Frontend Vitest specs (`security-headers.test.ts`, `sitemap.test.ts`, `prerender-check.test.ts`, `render-blueprint.test.ts`) live at the `apps/frontend` **root**, not under `src/`; there are no component tests. Regenerate routes with `npm run generate-routes`.

## Architecture

Backend architecture (generated schema and models, Tuyau client generation, response shape, auth guards, import aliases) is documented in `apps/backend/CLAUDE.md`; the frontend stack and conventions in `apps/frontend/CLAUDE.md`; the admin app in `apps/admin/CLAUDE.md`. Each loads when working under that app.

Every HTTP route sits under **`/api/v1`** (one prefixed group at the bottom of `start/routes.ts`); `/` is an unauthenticated health check that touches no database, which is what Render probes.

### The game runs in three layers
Everything under `apps/backend/app/services/game/`. The split is load-bearing — keep rules out of the socket layer and I/O out of the rules:
- **`engine.ts`** — the **pure** rule set: `GameState`, `GameRules`/`CLASSIC_RULES`, and the move functions (`createGame`, `drawFromDeck`, `takeDiscard`, `layMelds`, `addGoer`, `takeJoker`, `discard`, `decideBuyIn`, `startNextRound`, `removePlayer`). Illegal moves throw `GameError`. Randomness is an injected `Rng` (`cards.ts`), so tests seed it and get deterministic deals. No sockets, no database, no timers. Meld validation sits beside it in `melds.ts`.
- **`match_service.ts`** — live orchestration: the public matchmaking queue, private group lobbies, practice matches against bots (`bot.ts`, `bot_users.ts`), **per-player redacted views**, move and rejoin timers, disconnect pausing. It reaches the outside world only through an injected emitter (`configureMatchService`), so it is testable without I/O too.
- **`socket_bindings.ts`** — parses untrusted socket payloads, checks group authorization, and routes `match:queue`, `match:practice`, `lobby:*`, `game:view` and `game:action` into the match service. It enforces no rules of its own.

**Live match state lives in process memory** — plain `Map`s in `match_service.ts`, not the database. Only finished matches are persisted, by `#services/match_history_service` (wired to the match-finished callback in `providers/socket_provider.ts`), plus scheduled lobbies via the `scheduled_games` table so a pending schedule survives a restart. Two consequences to keep in mind before touching deployment or scaling: restarting the backend destroys every in-flight game, lobby and queue entry, and the app **cannot run more than one instance** without a Socket.IO adapter — `render.yaml` pins `numInstances: 1` for exactly that reason.

### Realtime
Real-time gameplay and chat run over **Socket.IO**, attached to the AdonisJS HTTP server. Chosen for its rooms/namespaces (one room per match / group chat / global chat), built-in auto-reconnect (pairs with the 5-minute rejoin timer), and ack callbacks for server-validated moves. The socket handshake carries the API token, and a socket only joins rooms it's authorized for — a player never receives opponents' hidden state. See `Docs/Architecture.md`.

Entry points: `providers/socket_provider.ts` attaches the server once the HTTP server is ready (and owns the hourly chat-retention sweep); `#services/socket_service` authenticates the handshake and owns the chat and presence rooms (`chatRoom()`, `userRoom()`); game handlers come from `#services/game/socket_bindings`. Every player also gets a `user:{id}` room so a match broadcast can target them with their own redacted view. Two background sweeps run inside the web process rather than as cron: the hourly chat-retention sweep in `providers/socket_provider.ts`, and the soft-deleted-account purge in `providers/account_purge_provider.ts` (on boot, then every 12 hours; `node ace accounts:purge` is the one-off equivalent). Both are tied to a single long-lived instance, like the match state above.

On the frontend, `src/lib/socket.ts` is a singleton whose auth callback re-reads the stored token on every reconnect.

Rate limiting and outgoing email are backend-only; see `apps/backend/CLAUDE.md`.

### Deployment
The live target is **Render**, described entirely by `render.yaml` (blueprint): the backend web service, its Postgres, and the player and admin sites as static sites. It tracks the **`production` branch**, not `main`. Until there is a custom domain every URL is a `*.onrender.com` hostname hardcoded in `render.yaml`; change them together (`apps/frontend/render-blueprint.test.ts` fails if the CSP header, `VITE_API_URL` and the API's URLs disagree). The static sites get their security headers and SPA rewrite from `render.yaml`, not from Nitro, and the player site falls back to `/_shell.html`, never `index.html` (that is the prerendered home page). Each service has a `buildFilter`, so a frontend-only commit does not redeploy the API and end live games. The backend build (`render-build.sh`) places the gitignored wordlist from a Render secret file and fails loudly when it is absent, since the server would otherwise only discover it at boot.

## Coding conventions

From `Docs/Coding-Conventions.md`:
- **Naming:** `camelCase` for variables/functions, `PascalCase` for classes and **React component files** (e.g. `Header.tsx`). Exception: shadcn/ui primitives keep the lowercase filenames the CLI generates (e.g. `button.tsx`). Backend files use `snake_case`. Prefer longer, descriptive names when they materially improve readability.
- **Imports:** always use the subpath aliases (`#controllers/*`, `#models/*`, …), never relative paths.
- **TypeScript:** no `any` (only where genuinely tolerated), avoid non-null assertions (`!`), and give exported functions explicit return types.
- **React:** function components only, with a separate `interface` for props; keep state flat; build with reusable components.
- **Comments:** doc-style comments on functions; inline explanatory comments 3 lines or less. Write descriptive error messages with proper error handling.
- **Styling:** TailwindCSS, using Tailwind variables for repeated colours.
