-- Pipoca: modo visita. Cole no SQL Editor do Supabase e clique em Run (pode rodar de novo).
--
-- Precisa da extensão pg_net (vem no Supabase): é por ela que a pergunta da visita vai ao Gemini
-- daqui do banco, com a chave da casa, sem a chave sair para o celular da visita.
create extension if not exists pg_net with schema extensions;

-- A visita não entra na conta da casa. Ela só chama as funções abaixo, que conferem a cada
-- chamada o código do convite, o prazo e se a pessoa entrou por ele. Fora isso, ela não lê
-- nem grava nada: listas, notas, memória do assistente e ajustes da casa ficam fechados.

create table if not exists public.visitas (
  codigo      text primary key,
  nome        text not null default '',
  criada      timestamptz not null default now(),
  expira      timestamptz not null,
  max_pessoas int not null default 4 check (max_pessoas between 1 and 50),
  pode        jsonb not null default '{}'::jsonb,
  pessoas     jsonb not null default '[]'::jsonb,
  encerrada   boolean not null default false
);

alter table public.visitas enable row level security;
revoke all on public.visitas from anon;
grant select, insert, update, delete on public.visitas to authenticated;
drop policy if exists "casa cuida das visitas" on public.visitas;
create policy "casa cuida das visitas" on public.visitas for all to authenticated using (true) with check (true);

-- Entrar pelo convite: devolve o id da visita (o mesmo aparelho volta com o mesmo id),
-- até quando vale, o que ela pode fazer e os nomes de quem mora na casa.
create or replace function public.visita_entrar(p_codigo text, p_nome text, p_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.visitas;
  pid text;
  nome_v text := left(btrim(coalesce(p_nome, '')), 30);
begin
  select * into v from public.visitas
   where codigo = p_codigo and not encerrada and expira > now() for update;
  if not found then return jsonb_build_object('erro', 'convite'); end if;
  if p_id is not null and exists (select 1 from jsonb_array_elements(v.pessoas) e where e->>'id' = p_id) then
    pid := p_id;
  else
    if nome_v = '' then return jsonb_build_object('erro', 'nome'); end if;
    if jsonb_array_length(v.pessoas) >= v.max_pessoas then return jsonb_build_object('erro', 'cheio'); end if;
    pid := 'v:' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    update public.visitas
       set pessoas = pessoas || jsonb_build_array(jsonb_build_object('id', pid, 'nome', nome_v, 'entrou', now()))
     where codigo = p_codigo;
  end if;
  return jsonb_build_object(
    'id', pid, 'expira', v.expira, 'pode', v.pode, 'convite', v.nome,
    -- A chave de leitura do TMDB (catálogo e capas), para a busca da visita.
    'tmdb', case when coalesce(v.pode->>'buscar', 'true') = 'false' then null
                 else (select c.valor from public.config c where c.chave = 'tmdb_token') end,
    'casa', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'cor', p.cor) order by p.ordem), '[]'::jsonb) from public.perfis p),
    'visitas', (select v2.pessoas from public.visitas v2 where v2.codigo = p_codigo));
end $$;

-- Confere convite + pessoa (uso interno das funções abaixo).
create or replace function public.visita_ok(p_codigo text, p_id text)
returns public.visitas language sql stable security definer set search_path = public as $$
  select v.* from public.visitas v
   where v.codigo = p_codigo and not v.encerrada and v.expira > now()
     and exists (select 1 from jsonb_array_elements(v.pessoas) e where e->>'id' = p_id)
$$;

-- A noite de filme da casa (a lista de cartas, quem vota, os votos e o resultado).
create or replace function public.visita_noite(p_codigo text, p_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.visitas;
begin
  select * into v from public.visita_ok(p_codigo, p_id);
  if v.codigo is null then return jsonb_build_object('erro', 'convite'); end if;
  return jsonb_build_object(
    'expira', v.expira,
    'visitas', v.pessoas,
    'noite', (select coalesce(jsonb_object_agg(c.chave, c.valor), '{}'::jsonb) from public.config c where c.chave like 'noite%'));
end $$;

-- Entrar na noite de filme que está aberta (vira mais uma pessoa votando).
create or replace function public.visita_na_noite(p_codigo text, p_id text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v public.visitas; atual jsonb;
begin
  select * into v from public.visita_ok(p_codigo, p_id);
  if v.codigo is null or coalesce(v.pode->>'votar', 'true') = 'false' then return false; end if;
  select c.valor::jsonb into atual from public.config c where c.chave = 'noite' for update;
  if atual is null then return false; end if;
  if not (coalesce(atual->'quem', '[]'::jsonb) ? p_id) then
    update public.config set valor = jsonb_set(atual, '{quem}', coalesce(atual->'quem', '[]'::jsonb) || to_jsonb(p_id))::text
     where chave = 'noite';
  end if;
  return true;
end $$;

-- Os votos da visita (o mesmo formato dos da casa: {"movie|123": 1, "tv|456": -1}).
create or replace function public.visita_votar(p_codigo text, p_id text, p_votos text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v public.visitas;
begin
  select * into v from public.visita_ok(p_codigo, p_id);
  if v.codigo is null or coalesce(v.pode->>'votar', 'true') = 'false' then return false; end if;
  if length(p_votos) > 20000 or jsonb_typeof(p_votos::jsonb) <> 'object' then return false; end if;
  insert into public.config (chave, valor) values ('noite:voto:' || p_id, p_votos)
  on conflict (chave) do update set valor = excluded.valor;
  return true;
end $$;

-- As fontes (add-ons) da casa, para a visita dar play no próprio aparelho. A casa publica a
-- lista em config "visita:addons" quando cria um convite.
create or replace function public.visita_fontes(p_codigo text, p_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.visitas;
begin
  select * into v from public.visita_ok(p_codigo, p_id);
  if v.codigo is null or coalesce(v.pode->>'play', 'true') = 'false' then return '[]'::jsonb; end if;
  return coalesce((select c.valor::jsonb from public.config c where c.chave = 'visita:addons'), '[]'::jsonb);
end $$;

-- Perguntar ao Pipoca: o pedido vai ao Gemini por aqui (pg_net), com a chave da casa.
-- Devolve o número do pedido; a resposta vem por visita_resposta.
create table if not exists public.visita_pedidos (
  req    bigint primary key,
  codigo text not null references public.visitas(codigo) on delete cascade,
  pessoa text not null,
  criado timestamptz not null default now()
);
alter table public.visita_pedidos enable row level security;
revoke all on public.visita_pedidos from anon, authenticated;

create or replace function public.visita_perguntar(p_codigo text, p_id text, p_modelo text, p_corpo jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.visitas; chave text; req bigint;
begin
  select * into v from public.visita_ok(p_codigo, p_id);
  if v.codigo is null then return jsonb_build_object('erro', 'convite'); end if;
  if coalesce(v.pode->>'perguntar', 'true') = 'false' then return jsonb_build_object('erro', 'fechado'); end if;
  if p_modelo !~ '^gemini-[a-z0-9.-]{1,40}$' or length(p_corpo::text) > 60000 then return jsonb_build_object('erro', 'pedido'); end if;
  if (select count(*) from public.visita_pedidos where codigo = p_codigo and criado > now() - interval '1 hour') >= 80 then
    return jsonb_build_object('erro', 'limite');
  end if;
  select c.valor into chave from public.config c where c.chave = 'gemini_key';
  if coalesce(chave, '') = '' then return jsonb_build_object('erro', 'chave'); end if;
  req := net.http_post(
    url := 'https://generativelanguage.googleapis.com/v1beta/models/' || p_modelo || ':generateContent',
    body := p_corpo,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-goog-api-key', chave),
    timeout_milliseconds := 60000);
  insert into public.visita_pedidos (req, codigo, pessoa) values (req, p_codigo, p_id);
  return jsonb_build_object('req', req);
end $$;

create or replace function public.visita_resposta(p_codigo text, p_id text, p_req bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  if not exists (select 1 from public.visita_pedidos where req = p_req and codigo = p_codigo and pessoa = p_id) then
    return jsonb_build_object('erro', 'pedido');
  end if;
  select status_code, content, timed_out, error_msg into r from net._http_response where id = p_req;
  if not found then return jsonb_build_object('pronto', false); end if;
  return jsonb_build_object('pronto', true, 'status', r.status_code, 'corpo', r.content,
    'falhou', coalesce(r.timed_out, false) or r.error_msg is not null);
end $$;

revoke execute on function public.visita_ok(text, text) from public, anon, authenticated;
grant execute on function public.visita_fontes(text, text) to anon, authenticated;
grant execute on function public.visita_perguntar(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.visita_resposta(text, text, bigint) to anon, authenticated;
grant execute on function public.visita_entrar(text, text, text) to anon, authenticated;
grant execute on function public.visita_noite(text, text) to anon, authenticated;
grant execute on function public.visita_na_noite(text, text) to anon, authenticated;
grant execute on function public.visita_votar(text, text, text) to anon, authenticated;
