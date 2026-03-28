# Cubing Arena Deployment Guide

## 1. Supabase Setup

1. Create a Supabase project.
2. In SQL Editor, run:

```sql
create table if not exists profiles (
  id uuid primary key,
  email text,
  display_name text,
  role text not null default 'user',
  created_at timestamptz not null default now()
);

create table if not exists solves (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  cube_type text not null check (cube_type in ('2x2', '3x3', '4x4')),
  time_ms integer not null check (time_ms > 0),
  created_at timestamptz not null default now(),
  constraint solves_user_fk foreign key (user_id) references profiles(id) on delete cascade
);

create index if not exists solves_cube_type_idx on solves(cube_type);
create index if not exists solves_user_id_idx on solves(user_id);
```

3. Add a trigger/function (or auth webhook) to keep `profiles` synced with new auth users.
4. In Supabase Auth providers, enable:
- Email
- Google OAuth
- GitHub OAuth

## 2. OAuth Redirect URLs

Configure these in Google and GitHub OAuth apps:
- `https://YOUR_NETLIFY_DOMAIN/profile`
- `http://localhost:8888/profile` (for local dev)

Also configure the same callback origins in Supabase Auth URL settings.

## 3. Netlify Environment Variables

In Netlify site settings, add:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Never expose the service role key in client-side files.

## 4. Browser Config

Edit `public/config.js` and set:
- `supabaseUrl`
- `supabaseAnonKey`
- `siteUrl` (usually `window.location.origin`)

## 5. Deploy

1. Push this repository to your Git provider.
2. Connect the repository to Netlify.
3. Build settings:
- Publish directory: `public`
- Functions directory: `netlify/functions`
- Build command: `echo 'No build step required'`
4. Deploy.

## 6. Local Development

Run:

```bash
netlify dev
```

Netlify Dev serves pages and emulates all `/api/*` function routes.

## 7. Admin Access

To grant admin access, update a user profile role in Supabase:

```sql
update profiles set role = 'admin' where email = 'admin@example.com';
```

Then `/admin` is unlocked after `/api/verifyAdmin` confirms role.
