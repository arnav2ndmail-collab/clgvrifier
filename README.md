# JoSAA Letter Verifier

A Next.js verifier website for JoSAA initial seat allotment PDFs. Students upload their PDF, the app extracts the official fields in-browser, checks that the letter is a completed JoSAA allotment slip, saves a verified record to Supabase, and displays a searchable public directory.

## Features

- Browser-side PDF parsing, no PDF is uploaded to the server.
- Duplicate protection by JEE Main application number, PDF fingerprint, and optional Reddit username.
- Tamper-risk review using whole-file hash, page count, PDF producer, PDF timestamps, and generated-on time.
- Public list with Reddit username, college, branch visibility control, round, sorting, search, and pagination.
- Protected admin dashboard with review queue, approve, delete, CSV export, and manual entry creation.
- Manual admin entries can use application number `0` when the real application number is unknown.
- Supabase schema with indexes and RLS policies for public insert/list flows.
- Local preview mode using `localStorage` when Supabase keys are not configured.

## Supabase setup

1. Create a Supabase project.
2. Open the SQL editor and run `supabase-schema.sql`.
3. Add these Vercel environment variables:

```text
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-private-service-role-key
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-this-strong-password
ADMIN_SESSION_SECRET=change-this-to-a-long-random-secret
```

4. Deploy to Vercel.

The `/admin` page is protected with an on-site login form using `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET`. Do not prefix these admin values with `NEXT_PUBLIC_`.
`SUPABASE_SERVICE_ROLE_KEY` is used only by the server-side admin delete API. Never expose it with `NEXT_PUBLIC_`.

## Local development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

The app can comfortably list up to 10,000 entries with the current page size. For much larger public directories, move search and pagination server-side with Supabase range queries.

## Important note

This verifies the uploaded PDF structure and extracted JoSAA fields, then flags obvious edit signals. It cannot prove authenticity against a perfectly edited PDF unless JoSAA provides a public verification endpoint, signed PDF certificate, QR verification, or student-authorized login flow.
