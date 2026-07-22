# CampusDay Architecture

## Overview

CampusDay is a TanStack Start attendance application deployed on Netlify. It uses a React single-page dashboard, a Netlify Function API, and Netlify Database with Drizzle ORM. The first user creates the administrator account; subsequent student accounts are created by an administrator.

## Key directories

- `src/routes/index.tsx` contains the application shell and feature views: authentication, overview, calendar, students, and settings.
- `src/routes/__root.tsx` defines document metadata and the root HTML shell.
- `src/styles.css` contains the full responsive visual system and component styling.
- `netlify/functions/api.mts` contains the catch-all `/api/*` server API, authentication, authorization, calculations, and exports.
- `db/schema.ts` defines all Postgres tables with Drizzle.
- `db/index.ts` creates the Netlify Database client.
- `netlify/database/migrations/` contains generated migrations applied by Netlify at deploy time.
- `drizzle.config.ts` configures migration generation.

## Data and authentication

- Persistent application data must use Netlify Database; do not introduce local JSON or in-memory persistence.
- Passwords are salted and hashed with Node.js `scrypt` and are never returned to the browser.
- Session cookies contain random tokens; only SHA-256 hashes of those tokens are stored in the database.
- API routes must call `requireUser` and `requireAdmin` as appropriate.
- Student access is scoped to the signed-in student. Administrators may inspect and update student records.
- Sundays are computed as holidays in the application. Custom holidays are stored in the `holidays` table.

## Attendance rules

- One attendance entry exists per student and date.
- Valid statuses are `present` and `absent`.
- Check-in and check-out times are intentionally not part of the schema or interface.
- Percentage is `present / (present + absent)`, excluding holidays and unmarked days.
- Days needed for 75% uses the minimum consecutive present days needed to make `(present + x) / (total + x) >= 0.75`.
- Marking a custom holiday removes attendance entries for that date to keep reports consistent.

## Coding conventions

- Use TypeScript and existing React function-component patterns.
- Keep API responses JSON unless returning an intentional download such as CSV.
- Use camelCase in TypeScript and snake_case database column names.
- Keep visual changes consistent with the light lavender, mint, coral, and sky palette in `src/styles.css`.
- Use accessible labels, keyboard focus states, and responsive layouts for new controls.
- Do not add default credentials or seed real-looking personal data.

## Schema changes

1. Update `db/schema.ts`.
2. Run `npx drizzle-kit generate --name <imperative_snake_case_name>`.
3. Keep generated files under `netlify/database/migrations/`.
4. Never run `drizzle-kit push` or apply schema DDL directly.

## Local development

Use `netlify dev --port 8889` so the frontend, Netlify Function, cookies, and database integration run together. The deployment pipeline performs build validation.
