-- Pipoca: banco da casa. Cole tudo no SQL Editor do Supabase e clique em Run.
-- Pode rodar de novo sem problema.

create table if not exists public.perfis (
  id text primary key,
  nome text not null,
  cor text not null,
  ordem int not null default 0,
  foto text
);
alter table public.perfis add column if not exists foto text;
insert into public.perfis (id, nome, cor, ordem) values
  ('r', 'Rodrigo', '#ff8a5b', 1),
  ('c', 'Carol',   '#ff7eb6', 2),
  ('g', 'Gabriel', '#5ec8ff', 3)
on conflict (id) do nothing;

create table if not exists public.marcacoes (
  perfil     text not null references public.perfis(id) on delete cascade,
  midia      text not null check (midia in ('movie', 'tv')),
  tmdb_id    int  not null,
  status     text not null check (status in ('quero', 'visto', 'fora')),
  nota       int  check (nota between 1 and 5),
  titulo     text not null,
  poster     text,
  ano        int,
  generos    int[] not null default '{}',
  lingua     text,
  atualizado timestamptz not null default now(),
  primary key (perfil, midia, tmdb_id)
);

create table if not exists public.config (
  chave text primary key,
  valor text not null
);

-- Só quem entrou com a conta da casa lê e grava.
alter table public.perfis    enable row level security;
alter table public.marcacoes enable row level security;
alter table public.config    enable row level security;

grant usage on schema public to authenticated;
grant select, update on public.perfis to authenticated;
grant select, insert, update, delete on public.marcacoes to authenticated;
grant select, insert, update on public.config to authenticated;

drop policy if exists "casa le perfis" on public.perfis;
drop policy if exists "casa muda perfis" on public.perfis;
drop policy if exists "casa le marcacoes" on public.marcacoes;
drop policy if exists "casa grava marcacoes" on public.marcacoes;
drop policy if exists "casa muda marcacoes" on public.marcacoes;
drop policy if exists "casa apaga marcacoes" on public.marcacoes;
drop policy if exists "casa le config" on public.config;
drop policy if exists "casa grava config" on public.config;
drop policy if exists "casa muda config" on public.config;

create policy "casa le perfis"       on public.perfis    for select to authenticated using (true);
create policy "casa muda perfis"     on public.perfis    for update to authenticated using (true) with check (true);
create policy "casa le marcacoes"    on public.marcacoes for select to authenticated using (true);
create policy "casa grava marcacoes" on public.marcacoes for insert to authenticated with check (true);
create policy "casa muda marcacoes"  on public.marcacoes for update to authenticated using (true) with check (true);
create policy "casa apaga marcacoes" on public.marcacoes for delete to authenticated using (true);
create policy "casa le config"       on public.config    for select to authenticated using (true);
create policy "casa grava config"    on public.config    for insert to authenticated with check (true);
create policy "casa muda config"     on public.config    for update to authenticated using (true) with check (true);

-- Atualiza a aba Casa ao vivo nos outros celulares.
do $$ begin
  alter publication supabase_realtime add table public.marcacoes;
exception when duplicate_object then null;
end $$;
