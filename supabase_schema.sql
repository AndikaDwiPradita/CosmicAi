-- ============================================================================
-- SUPABASE SCHEMA RESET & CREATE (Idempotent: drops everything first)
-- Jalankan seluruh script ini di Supabase Dashboard → SQL Editor
-- ============================================================================

-- ------------------------------------------------------------
-- STEP 1: CLEANUP — Hapus trigger, fungsi, kebijakan, tabel lama
-- ------------------------------------------------------------

-- Hapus trigger dari auth.users
drop trigger if exists on_auth_user_created on auth.users;

-- Hapus fungsi trigger
drop function if exists public.handle_new_user();

-- Hapus kebijakan RLS untuk chat_sessions (jika tabel masih ada)
drop policy if exists "Users can view own chats" on public.chat_sessions;
drop policy if exists "Users can insert own chats" on public.chat_sessions;
drop policy if exists "Users can update own chats" on public.chat_sessions;
drop policy if exists "Users can delete own chats" on public.chat_sessions;

-- Hapus kebijakan RLS untuk profiles (jika tabel masih ada)
drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;

-- Hapus tabel (dan semua data/constraint di dalamnya)
drop table if exists public.chat_sessions cascade;
drop table if exists public.profiles cascade;

-- ------------------------------------------------------------
-- STEP 2: BUAT TABEL BARU
-- ------------------------------------------------------------

-- 2.1 Tabel profiles — menyimpan data profil pengguna
create table public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  first_name text not null default 'User',
  last_name text,
  birth_date date,
  updated_at timestamptz default now()
);

-- 2.2 Tabel chat_sessions — menyimpan riwayat chat per user
create table public.chat_sessions (
  id text not null,
  user_id uuid references auth.users(id) on delete cascade not null,
  title text,
  messages jsonb default '[]'::jsonb,
  updated_at timestamptz default now(),
  primary key (id, user_id)
);

-- ------------------------------------------------------------
-- STEP 3: AKTIFKAN ROW LEVEL SECURITY (RLS)
-- ------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.chat_sessions enable row level security;

-- ------------------------------------------------------------
-- STEP 4: BUAT KEBIJAKAN RLS (Policies)
-- ------------------------------------------------------------

-- Profiles: hanya user sendiri yang bisa baca/UPDATE/INSERT profilnya
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);

create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);

create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

-- Chat Sessions: hanya user itself yang bisa CRUD sesi chat-nya
create policy "Users can view own chats" on public.chat_sessions
  for select using (auth.uid() = user_id);

create policy "Users can insert own chats" on public.chat_sessions
  for insert with check (auth.uid() = user_id);

create policy "Users can update own chats" on public.chat_sessions
  for update using (auth.uid() = user_id);

create policy "Users can delete own chats" on public.chat_sessions
  for delete using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- STEP 5: BUAT FUNGSI TRIGGER — Otomatis buat profile saat signup
-- ------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  -- Insersikan ke profiles pakai data dari raw_user_meta_data
  insert into public.profiles (id, first_name, last_name, birth_date, updated_at)
  values (
    new.id,
    -- Ambil first_name, kalau null maka gunakan default 'User'
    coalesce(new.raw_user_meta_data ->> 'first_name', 'User'),
    -- Ambil last_name (bisa null)
    new.raw_user_meta_data ->> 'last_name',
    -- Konversi birth_date dari string ke date; kalau kosong jadikan null
    nullif(new.raw_user_meta_data ->> 'birth_date', '')::date,
    now()
  );
  return new;
end;
$$;

-- ------------------------------------------------------------
-- STEP 6: TEMPELKAN TRIGGER KE auth.users
-- ------------------------------------------------------------

-- Setiap kali INSERT baru ke auth.users (signup), jalankan handle_new_user()
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- SELESAI
-- Setiap kali user klik "Daftar" di aplikasi, trigger di atas akan membuat
-- otomatis row di tabel profiles, sehingga bootApp() bisa membacanya dan
-- aplikasi langsung pindah ke halaman chat.
-- ============================================================================
