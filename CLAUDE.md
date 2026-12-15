# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

BusinessFlow — a local panel for managing a business/empresa. Stage 1: product shell + financial dashboard with local mock data.

**Stack:** React 19, TypeScript, Vite, Lucide React, CSS (responsive). UI language: Spanish. Visual language: deep green / soft lime / light background, DM Sans / Space Grotesk fonts.

**Architecture:**
- Single-page app: `src/main.tsx` → `<ErrorBoundary><App /></ErrorBoundary>` (StrictMode)
- Active entry point: `src/AppFixed.tsx` (default export, ~58KB). `src/App.tsx` is legacy/disabled — excluded from TS build via `tsconfig.app.json`.
- One large `App` component containing inline sub-components: `WelcomeScreen`, `LoginScreen`, `SignupScreen`, `ProjectScreen`, `Dashboard` (Resumen), `FinancePage`, `InventoryPage`, `AgendaPage` + `AgendaModal`, `SettingsPage` (includes migration modal), `TransactionModal`, `ProductModal`, `MovementModal`.
- Views: `Resumen` | `Finanzas` | `Inventario` | `Agenda` | `Configuración`; public screens: `welcome` | `login` | `signup` | `projects`.
- Persistence: localStorage mock (`businessflow:selectedProject`, `transactions`, `products`, `entries`, `exits`, `agenda`). Settings are per-account: local key `businessflow:settings:<userId>` (legacy global key migrated once) plus the `user_settings` Supabase table when configured — they load on login and save permanently per user (`getUserSettings`/`saveUserSettings` in `src/lib/supabase.ts`).
- Auth & data: Supabase Auth + Postgres. Schema in `supabase/schema.sql` — projects, project_members, products, inventory_movements, financial_transactions, agenda_events, user_settings with RLS; helper functions `is_project_member` / `is_project_admin`; RPC functions `create_sale_transaction`, `delete_sale_transaction`, `migrate_local_data`.
- TypeScript strict: `verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`, `noFallthroughCasesInSwitch`.
- Landing (`WelcomeScreen`): dark-blue theme — deep navy gradient with radial glows, glassmorphism board/cards, blue→indigo gradient headline accent, floating notes. Overrides are scoped under `.welcome-screen` at the end of `App.css`; the rest of the app keeps the green palette. Includes hero, features, 3-step process, final CTA, and footer sections. Below-fold elements use `data-reveal` + `IntersectionObserver` (hook `useLandingEffects` in `AppFixed.tsx`) for scroll-in animations, and a real `.cursor-glow` fixed layer with `--cursor-x/--cursor-y` variables follows the pointer. The landing scrolls with the window (`overflow-x:clip`, no nested scroll container) — do not re-add `overflow-y:auto` to `.welcome-screen`, it creates a second scrollbar and breaks the observer (viewport root).
- Tests: Vitest + happy-dom + Testing Library. `src/setupTests.ts` imports `@testing-library/jest-dom`.

## Common Commands

| Task | Command |
|------|---------|
| Install deps | `npm install` |
| Dev server | `npm run dev` |
| Lint (oxlint) | `npm run lint` |
| Type-check + production build | `npm run build` |
| Preview production build | `npm run preview` |
| Run all tests (CI mode) | `npm run test` |
| Run tests in watch mode | `npm run test:watch` |
| Run single test file | `npm run test -- src/App.test.tsx` |
| Run tests matching pattern | `npm run test -- -t "renders welcome screen"` |
| CI pipeline (lint + build + test) | `npm run ci` |

**Note:** `npm run build` runs `tsc -b && vite build` — type-checking is part of the build, so unused imports/params fail it (strict `noUnusedLocals`/`noUnusedParameters`).

## Supabase Setup (for production data)

1. Create Supabase project
2. Run `supabase/schema.sql` in SQL Editor
3. Copy `.env.example` → `.env.local`
4. Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
5. Test signup/login from UI; confirm email if required
6. Gradually replace localStorage persistence with Supabase queries, tied to authenticated user + `project_id`

**Do not** commit `.env.local` or expose `service_role` key in frontend.

## CI / CD

- **CI** (`.github/workflows/ci.yml`): on push/PR to `main`/`master` → `npm ci` → `npm run lint` → `npm run build` → `npm run test`
- **Deploy** (`.github/workflows/deploy.yml`): on push to `main`/`master` → build → deploy to Vercel via `amondnet/vercel-action@v20`
  - Required repo secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
  - Required Vercel env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - `vercel.json` configures static build output to `dist/`

## Key Files to Know

| File | Purpose |
|------|---------|
| `src/main.tsx` | App bootstrap (ErrorBoundary, StrictMode, mounts `AppFixed`) |
| `src/AppFixed.tsx` | Main app component + all view sub-components |
| `src/lib/supabase.ts` | Supabase client + typed wrapper functions for all data operations |
| `supabase/schema.sql` | Full DB schema, RLS policies, RPC functions |
| `src/App.css` | All component styles (single large file) |
| `vite.config.ts` | Vite config (React plugin only) |
| `vitest.config.ts` | Vitest config (happy-dom, coverage, setup file) |
| `.github/copilot-instructions.md` | Workspace rules (Spanish UI, module separation, mock data, visual language, accessibility) |

## Development Notes

- **Module separation** is a stated goal: keep dashboard/resumen, finanzas, inventario, agenda, configuración logically separate (currently they live in one file).
- **Mock data first:** Stage 1 uses localStorage. Do not add integrations/credentials until data model is defined.
- **Accessibility & UX:** prioritize loading/empty states, responsive layout, actionable controls.
- **Tests:** minimal suite exists (`src/App.test.tsx` — 2 tests). Expand as features grow.
- **Legacy file:** `src/App.tsx` is commented-out legacy code; excluded from TS build. Safe to remove once migration to `AppFixed.tsx` is confirmed complete.
- **TypeScript strictness:** `noUnusedLocals`/`noUnusedParameters` are on — clean up unused imports/params to pass build.