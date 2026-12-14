# Sora mobile app

Shared Expo app for customer and therapist accounts on Android, iOS, and web.

## Configure Supabase

The local `.env.local` is ignored by Git. It contains this project's URL and publishable key. Never put a `sb_secret_` or `service_role` key in a mobile app.

To configure another development machine, copy `.env.example` to `.env.local` and set:

```text
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

In the Supabase Dashboard for this project:

1. Open **SQL Editor**.
2. Open `supabase/migrations/20261130000000_initial_schema.sql` in this repository, copy its contents into a new SQL query, and run it once.
3. In **Authentication → URL Configuration**, set the site URL and redirect URLs for your local Expo development URL and production app.
4. Configure email confirmation and password reset email templates under **Authentication**.
5. Restart Expo after editing `.env.local`:

   ```powershell
   npm run web -- --port 8081
   ```

The migration creates the initial schema, sample editable services, row-level security policies, and server-side booking/rescheduling functions. Therapists must add availability before customers can book. Use an administrator account to grant admin privileges; public registration cannot create an admin.

For automatic pending-hold expiry, enable `pg_cron` in the Supabase project and schedule `select public.expire_booking_holds();` to run once per minute. Booking creation also expires stale holds before checking availability.

The publishable key is intended for client apps and does not bypass database security. Keep row-level security enabled. Never expose a database password, JWT secret, `sb_secret_` key, or `service_role` key in Expo variables, source files, or mobile builds.

## Run and validate

```powershell
npm install
npm run typecheck
npm run web
```

The Supabase SQL migration must be applied before profile lookup, registration profile creation, booking, or rescheduling can work. Payment processing and push delivery require their respective provider/Edge Function configuration; the database does not store card details.
