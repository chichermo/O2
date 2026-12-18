# O2 + Supabase (project gedeeld met Chill Outs)

## 1. Tabellen / storage

Alleen ter referentie — **voer geen SQL uit vanuit deze app-wijziging**.

Zie [`supabase/shared_element_project.sql`](./supabase/shared_element_project.sql) en
[`supabase/migration_o2_attachments.sql`](./supabase/migration_o2_attachments.sql).

## 2. Vercel environment variables (vereist voor remote)

In het **O2** Vercel-project → Settings → Environment Variables:

| Name | Notes |
|------|--------|
| `SUPABASE_URL` | `https://etwyxdbkagbihadvfesq.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (server-only, nooit in de browser) |
| `PORTAL_SSO_SECRET` | Zelfde secret als chillouts Element portal SSO |

Zonder deze vars vallen incidents/lijsten/bijlagen terug op `localStorage` tot de API `503` geeft.

## 3. Portal login

`portal-entry.html?token=…` blijft werken zoals nu: client verifieert het korte
portal-token, schrijft de UI-sessie, en wisselt het token om via `POST /api/auth/session`
voor een 12u API-sessie (Bearer + HttpOnly cookie).

## 4. Gedrag

- Met portal-sessie + env vars → data via `/api/incidents`, `/api/lijsten`, `/api/attachments/*` (service role, RLS-bypass).
- Zonder sessie of zonder env → fallback `localStorage` (zoals vroeger zonder config).
- Browser gebruikt de anon key **niet** meer voor DB/storage.
