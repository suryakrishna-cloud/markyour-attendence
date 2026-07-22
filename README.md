# CampusDay

CampusDay is a private college attendance tracker for students and administrators. Students sign in with a roll number, mark themselves present or absent, and keep a daily note. Administrators can create and remove student accounts, review each student's attendance and notes, mark holidays, export records, and reset the workspace when a fresh start is needed.

## Key features

- Roll-number and password login with secure server-side sessions
- First-run administrator setup with no default credentials
- Monthly attendance calendar, starting with July 2026
- Present, absent, daily note, Sunday holiday, and custom holiday states
- Automatic attendance percentage and 75% recovery calculation
- Administrator student directory with low-attendance visibility
- Student password changes and administrator password resets
- CSV export for attendance reports
- Full workspace reset protected by the administrator password
- Responsive light interface for desktop, tablet, and mobile

## Technology

- TanStack Start, React 19, and TypeScript
- Tailwind CSS 4 with a custom application design system
- Netlify Functions for the server API
- Netlify Database (managed Postgres)
- Drizzle ORM and generated database migrations
- Node.js `crypto` for password hashing and session tokens

## Run locally

1. Install dependencies with `npm install`.
2. Start the Netlify development environment with:

   ```bash
   netlify dev --port 8889
   ```

3. Open the local URL shown by Netlify.
4. On the first visit, create the administrator account. The database is provisioned automatically when the application first connects.

The standard frontend-only development command is `npm run dev`, but Netlify Dev is recommended because it also runs the API and database integration.

## Data model

- `users` stores administrator and student profiles, roll numbers, password hashes, departments, years, and roles.
- `attendance` stores one present or absent record and daily note per student per date.
- `holidays` stores administrator-created holidays. Sundays are treated as holidays automatically and are not stored.
- `sessions` stores hashed, expiring login sessions.

Database definitions live in `db/schema.ts`, and deployment migrations live in `netlify/database/migrations/`.
