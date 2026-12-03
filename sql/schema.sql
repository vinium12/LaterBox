-- LaterBox - Schema inicial do banco de dados (Supabase / PostgreSQL)
-- Sprint 1: Fundacao, Banco de Dados e Autenticacao

-- 1. Tabela principal de videos salvos
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  url text not null,
  tag text,
  note text,
  watched boolean not null default false,
  watched_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Indices para otimizar consultas por usuario, status e ordenacao por data
create index if not exists idx_videos_user_id
  on public.videos (user_id);

create index if not exists idx_videos_watched
  on public.videos (watched);

create index if not exists idx_videos_created_at
  on public.videos (created_at desc);

create index if not exists idx_videos_user_watched_created
  on public.videos (user_id, watched, created_at desc);

-- 3. Habilitar Row Level Security (RLS)
alter table public.videos enable row level security;

-- 4. Politicas RLS (cada usuario autenticado acessa apenas seus proprios videos)
drop policy if exists "Users can view their own videos" on public.videos;
create policy "Users can view their own videos"
  on public.videos
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own videos" on public.videos;
create policy "Users can insert their own videos"
  on public.videos
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own videos" on public.videos;
create policy "Users can update their own videos"
  on public.videos
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own videos" on public.videos;
create policy "Users can delete their own videos"
  on public.videos
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Tabela de categorias / playlists personalizadas
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_categories_user_id
  on public.categories (user_id);

create unique index if not exists idx_categories_user_name_lower
  on public.categories (user_id, lower(name));

alter table public.categories enable row level security;

drop policy if exists "Users can view their own categories" on public.categories;
create policy "Users can view their own categories"
  on public.categories
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own categories" on public.categories;
create policy "Users can insert their own categories"
  on public.categories
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own categories" on public.categories;
create policy "Users can update their own categories"
  on public.categories
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own categories" on public.categories;
create policy "Users can delete their own categories"
  on public.categories
  for delete
  to authenticated
  using (auth.uid() = user_id);
