# REVLINE VEHICLE — Automotive Garage & Waiting Lounge Mini-Cafe

A serverless, static-deployable web application built with HTML5, Tailwind CSS, and modular Vanilla JavaScript, ready for Vercel deployment and Supabase persistence (with automatic `localStorage` fallback).

## Project Structure

- `index.html` — Responsive Industrial Dark Mode application (`#121212` / `#1E1E1E` / `#FF6D00`), Guest/Customer Portal, Dedicated Login Page (Customer OTP + Owner Login), and Full-Width Owner Dashboard.
- `styles.css` — Industrial design tokens, active card/slot states, QR quiet-zone frame, and smooth dark-mode styling.
- `supabase-client.js` — Clean data layer (`checkVehicleVisits`, `saveBooking`, `saveCafeOrder`, `fetchAllBookings`) supporting Supabase with automatic `localStorage` fallback.
- `pdf-generator.js` — Real PDF invoice exporter using `jsPDF` for separate Garage Service Bills and Mini-Cafe Bills.
- `app.js` — State management, repeat-visit pricing detection, 2-hour slot booking, Mini-Cafe `+/-` controls, UPI QR rendering, authentication flows, and Owner Dashboard analytics.
- `supabase-schema.sql` — PostgreSQL schema & RLS policies for Supabase.
- `vercel.json` — Static Vercel deployment configuration.

## Supabase Integration

1. `index.html` and `supabase-client.js` initialize `window.supabase.createClient(...)` via `@supabase/supabase-js@2` using the Legacy `anon` JWT key and connect directly to `customers`, `garage_bookings`, and `cafe_orders` with Realtime subscriptions (`revline-realtime-sync`) and explicit UI error reporting (no silent `localStorage` fallback on DB reads/writes).
2. See `supabase-schema.sql` for the matching table definitions and RLS policies.

## Test Credentials

- **Customer OTP Login:** Enter any Full Name + 10-digit Mobile Number, click **Send OTP**, and enter `1234`.
- **Owner Dashboard Login:** Owner Name: `owner` | Password: `admin123`.
- **Mini-Cafe Orders Dashboard Login:** Username: `cafe` | Password: `cafe123`.

## Deploying to Vercel

Deploy the folder directly as a static site (`vercel --prod` or connect the Git repository in Vercel with no build command required and output directory `.`).
