# Campus Lost & Found

A university lost-and-found platform built with React + Vite, Node.js + Express, Supabase, Prisma and Gemini embeddings.

## Architecture

- **Frontend:** React, Vite and TanStack Query.
- **API:** Node.js 20+ and Express.
- **Database:** Supabase PostgreSQL 17, accessed by Prisma.
- **Authentication:** Supabase Auth with Google OAuth (all domains) and Email/Password. The Express API verifies Supabase access tokens.
- **File storage:** private Supabase Storage buckets `item-photos` and `claim-evidence`.
- **Background processing:** Supabase Queues (`pgmq`) + Edge Functions + `pg_cron`.
- **Live notifications:** PostgreSQL `LISTEN/NOTIFY` → Express Server-Sent Events (SSE) → browser.
- **Semantic matching:** Google Gemini `gemini-embedding-001`, normalized to 768 dimensions, stored in pgvector.
- **Keyword similarity:** `pg_trgm` fallback and name similarity.

Redis, BullMQ, S3/R2 and the old Passport Google OAuth session flow are no longer part of the runtime.

## 1. Configure Supabase

The database migrations in `supabase/migrations/` create the application tables, security rules, private buckets, queues and scheduled maintenance jobs. The project also needs these settings:

1. In **Authentication → Sign In / Providers → Google**, enable Google and add your Google OAuth Client ID and Client Secret.
2. In **Authentication → Sign In / Providers → Email**, make sure **Enable Email provider** is turned on so users can sign up and sign in with Gmail/email and password.
3. In **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` and add `http://localhost:5173/**` to the redirect allow list. Add your production frontend URL before deployment.
4. In **Authentication → Hooks**, leave **Before User Created** disabled (or apply `supabase/migrations/20261226222000_allow_all_email_domains.sql` to turn the old hook into a no-op so all email domains are allowed).
4. In **Edge Functions → Secrets**, add `GEMINI_API_KEY`. Do not place this key in frontend variables or commit it.
5. Once the Gemini secret is saved, apply the SQL in `supabase/migrations/20261219195500_schedule_matching_worker.sql` to schedule the `matching-worker` Edge Function every minute.

The Google OAuth callback URL shown in Supabase is the URL to register in Google Cloud Console. It normally looks like:

`https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`

The browser redirect back to the frontend is separate: `http://localhost:5173/login`.

## 2. Configure the backend

```bash
cd backend
copy .env.example .env
npm install
npx prisma generate
npm run schema:validate
npm run db:smoke
npm run dev
```

Fill in `backend/.env` before starting the server:

- `DATABASE_URL`: Supabase transaction pooler URL, port `6543`, with `?pgbouncer=true`.
- `DIRECT_URL`: Supabase session pooler URL, port `5432`.
- `SUPABASE_URL`: Project URL.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key (or legacy anon key) used for Auth token verification.
- `SUPABASE_SERVICE_ROLE_KEY`: server-only secret key used by Storage. Never expose it in frontend code.
- `ENCRYPTION_KEY`: 32 random bytes represented by 64 hexadecimal characters. Back it up securely.
- `ENFORCE_UNIVERSITY_DOMAIN=false` (set to `true` together with `ALLOWED_DOMAIN` only if you want to restrict accounts to one domain).
- `SUPER_ADMIN_EMAIL`: optional first-login bootstrap account. Only this exact verified address receives the `ADMIN` role and super-admin flag.

Never send database passwords, service-role keys, encryption keys or Gemini API keys in chat or commit them to Git.

## 3. Configure the frontend

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

Set:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_USE_MOCKS=false`

Only the Supabase URL and publishable key belong in the browser. The service-role key and Gemini key must remain server-side.

## 4. Gemini item matching

When a lost or found report is created or edited, Express inserts a message into the Supabase `item_matching` queue. The `matching-worker` Edge Function:

1. Reads the queued item.
2. Requests a 768-dimensional `gemini-embedding-001` vector.
3. Normalizes and stores the vector in `LostItem.embedding` or `FoundItem.embedding`.
4. Calls `public.recalculate_item_matches` to score candidates, update recommendations and create notifications.
5. Retries failed messages and sends exhausted messages to `item_matching_dlq`.

After setting `GEMINI_API_KEY` and enabling the cron schedule, queue existing active items (including any rows added by `npm run db:seed`):

```bash
cd backend
npm run embeddings:backfill
```

To regenerate every active item's vector (for example, after changing the embedding model):

```bash
npm run embeddings:regenerate
```

Both commands enqueue jobs; the Edge Function performs the actual Gemini requests. Vectors from another embedding model must not be mixed with Gemini vectors. Regenerate all active records after changing embedding models or dimensions.

## 5. Tests and checks

```bash
cd backend
npm test
npm run lint
npm run format:check
npm run schema:validate
npm run db:smoke
```

The database smoke test requires valid Supabase connection strings. The live Google OAuth flow, Gemini API calls and Storage uploads still need an end-to-end test using the credentials configured in your own dashboards.

## 6. Deployment

Deploy the Express API to a Node.js host (for example Render or Railway) and the frontend to a static host (for example Vercel or Netlify). Configure the same backend and frontend environment variables in the hosting dashboards. Set the Supabase Auth Site URL and redirect allow list to the production frontend URL.

The Supabase Edge Functions and `pg_cron` schedules run independently of the Express host. Keep the Express API connected through `DIRECT_URL` (the session pooler) so its PostgreSQL listener can push notifications created by the API, Edge Functions and scheduled jobs.
