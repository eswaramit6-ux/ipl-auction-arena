# IPL Auction Arena

A shareable, real-time IPL-style auction room built with React, Vite and Supabase. Players join the same room using an invite link, select one of the 10 IPL franchises, and bid on your 39 custom player names. Each franchise starts with ₹120 Cr.

## Before deploying

You need a free Supabase project and a Vercel account.

1. Create a Supabase project at https://supabase.com.
2. In Supabase, open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and run it.
3. In Supabase **Project Settings → API**, copy the Project URL and the `anon` / publishable public key.
4. In this project folder, create `.env` with:
   ```
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
   ```
5. Deploy the folder to Vercel. Easiest: upload the project to a new GitHub repository, then in Vercel choose **Add New → Project** and import it. Framework preset: Vite; Build command: `npm run build`; Output directory: `dist`.
6. Add the same two environment variables in Vercel **Project → Settings → Environment Variables**, then redeploy.
7. Open your deployed site, create a room, and share the URL (it includes `?room=XXXXXX`) with everyone.

## Run locally

```bash
npm install
cp .env.example .env
# Fill in your Supabase project URL and anon key
npm run dev
```

## How to play

- One person creates a room and becomes the host.
- Share the invite URL. Everyone else opens it and joins with a display name.
- Each person picks one available franchise.
- The host starts the auction once at least two managers have selected teams.
- Bid amounts are in ₹ Crore. Opening bid is ₹0.20 Cr and increments are ₹0.20 Cr.
- The host closes each lot as sold or unsold, then advances to the next player.
- Team purses and player counts update for everyone.

## Important MVP security note

This version is an invite-link prototype for a trusted group. It uses Supabase anonymous/public access so anyone with the site URL can read room data, and participant UUIDs are used as lightweight host/player identifiers. It is **not** hardened against malicious users, forged client requests, or deliberate cheating. Do not use it for paid contests, cash prizes, or sensitive information. For a public competitive release, add Supabase Auth, server-issued host credentials, stricter RLS policies, and server-side auction expiry/anti-cheat logic.

The supplied player list is custom and is used exactly as entered. Player roles/ratings and real IPL player rosters are not included.
