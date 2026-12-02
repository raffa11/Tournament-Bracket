# Panduan Setup Supabase — Efootball Tournament By Ruang Gaming

## 1. Membuat Project Supabase
1. Buka [supabase.com](https://supabase.com) dan buat project baru (disarankan region **Singapore (ap-southeast-1)** untuk latensi terbaik ke Indonesia).
2. Buka **SQL Editor** di dashboard Supabase Anda.
3. Jalankan seluruh file migrasi secara berurutan:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_phase8_realtime.sql`
   - `supabase/migrations/003_update_fee_schedule_venue.sql`
   - `supabase/migrations/004_payment_proofs_storage.sql`
   - `supabase/migrations/005_fix_public_registration_and_visibility.sql`

## 2. Mengatur Variabel Lingkungan
Buka **Project Settings → API** di dashboard Supabase, lalu tambahkan ke `.env` lokal atau **Environment Variables** di Vercel / AI Studio Secrets:

```env
VITE_SUPABASE_URL="https://<project-ref>.supabase.co"
VITE_SUPABASE_ANON_KEY="<anon-public-key>"
SUPABASE_SERVICE_ROLE_KEY="<service-role-secret-key>"
```

> **Keamanan:** Jangan pernah menambahkan awalan `VITE_` pada `SUPABASE_SERVICE_ROLE_KEY`. Kunci service role hanya boleh dipakai di server.

## 3. Membuat Akun Admin Pertama
1. Di dashboard Supabase, buka **Authentication → Users → Add User** (Email + Password).
2. Setelah user dibuat, jalankan perintah SQL berikut di **SQL Editor** untuk memberi hak akses `super_admin`:

```sql
update public.profiles
set role = 'super_admin', is_active = true
where email = 'admin@email-anda.com';
```

3. Login melalui halaman `/admin` di aplikasi menggunakan email dan password tersebut.
