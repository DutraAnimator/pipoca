// Pipoca Player: a conta do Nuvio. Usa o mesmo login do Nuvio do navegador (que mora neste
// mesmo endereço, em ../nuvio/), então os add-ons e o "Continuar" são os mesmos do Nuvio.
// Nenhum endereço de add-on fica no código: eles vêm da conta, na hora.

let cfgPromessa = null;
export function config() {
  if (!cfgPromessa) {
    cfgPromessa = fetch(new URL('../nuvio/nuvio.env.js', import.meta.url), { cache: 'no-cache' })
      .then((r) => r.text())
      .then((t) => {
        const url = /NUVIO_SUPABASE_URL:"([^"]+)"/.exec(t)?.[1];
        const chave = /NUVIO_SUPABASE_ANON_KEY:"([^"]+)"/.exec(t)?.[1];
        if (!url || !chave) throw new Error('sem a configuração do Nuvio');
        return { url, chave };
      })
      .catch((e) => {
        cfgPromessa = null;
        throw e;
      });
  }
  return cfgPromessa;
}

function expiraEm(jwt) {
  try {
    return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000;
  } catch (_) {
    return 0;
  }
}

const ok = (v) => v && v !== 'null' && v !== 'undefined';

/** O token da conta, renovado se estiver vencendo. null = sem login do Nuvio neste navegador. */
export async function token() {
  const cfg = await config();
  const at = localStorage.getItem('access_token');
  const rt = localStorage.getItem('refresh_token');
  if (!ok(at) || localStorage.getItem('is_anonymous_session') === '1') return null;
  if (expiraEm(at) - Date.now() > 120000) return at;
  if (!ok(rt)) return null;
  const r = await fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: cfg.chave },
    body: JSON.stringify({ refresh_token: rt })
  });
  if (!r.ok) return null;
  const s = await r.json();
  if (!s.access_token) return null;
  localStorage.setItem('access_token', s.access_token);
  if (s.refresh_token) localStorage.setItem('refresh_token', s.refresh_token);
  return s.access_token;
}

/** Entra com o e-mail e a senha da conta do Nuvio (vale também para o Nuvio do navegador). */
export async function entrarComEmail(email, senha) {
  const cfg = await config();
  const r = await fetch(cfg.url + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: cfg.chave },
    body: JSON.stringify({ email: String(email).trim(), password: senha })
  });
  const s = await r.json().catch(() => ({}));
  if (!r.ok || !s.access_token) {
    throw new Error(r.status === 400 || r.status === 401 ? 'E-mail ou senha não conferem.' : 'O Nuvio não respondeu. Tente de novo.');
  }
  localStorage.setItem('access_token', s.access_token);
  if (s.refresh_token) localStorage.setItem('refresh_token', s.refresh_token);
  localStorage.removeItem('is_anonymous_session');
}

export function perfil() {
  try {
    return Number(JSON.parse(localStorage.getItem('activeProfileId') || '"1"')) || 1;
  } catch (_) {
    return 1;
  }
}

async function pedir(caminho, { metodo = 'GET', corpo, keepalive = false } = {}) {
  const cfg = await config();
  const at = await token();
  if (!at) throw new Error('sem-login');
  const r = await fetch(cfg.url + caminho, {
    method: metodo,
    keepalive,
    headers: { 'Content-Type': 'application/json', apikey: cfg.chave, Authorization: 'Bearer ' + at },
    body: corpo === undefined ? undefined : JSON.stringify(corpo)
  });
  if (!r.ok) throw new Error(`conta do Nuvio respondeu ${r.status}`);
  const texto = await r.text();
  return texto ? JSON.parse(texto) : null;
}

/** Os add-ons ligados do perfil, na ordem do Nuvio: [{ url, nome }]. */
export async function addons() {
  const ler = async (p) =>
    (await pedir(`/rest/v1/addons?profile_id=eq.${p}&select=url,name,enabled,sort_order&order=sort_order.asc`)) || [];
  const p = perfil();
  let linhas = await ler(p);
  // Perfil que usa os add-ons do principal não tem os próprios.
  if (!linhas.length && p !== 1) linhas = await ler(1);
  const vistos = new Set();
  return linhas
    .filter((l) => l && l.url && l.enabled !== false)
    .filter((l) => !vistos.has(l.url) && vistos.add(l.url))
    .map((l) => ({ url: String(l.url), nome: l.name || '' }));
}

/** Onde parou neste filme ou episódio (ms), se parou no meio. */
export async function progresso({ id, temporada, episodio }) {
  const linhas = (await pedir('/rest/v1/rpc/sync_pull_watch_progress', { metodo: 'POST', corpo: { p_profile_id: perfil() } })) || [];
  const serie = temporada != null && episodio != null;
  const l = linhas
    .filter((x) => x.content_id === id && (serie ? Number(x.season) === temporada && Number(x.episode) === episodio : x.season == null))
    .sort((a, b) => Number(b.last_watched) - Number(a.last_watched))[0];
  if (!l) return null;
  const pos = Number(l.position) || 0;
  const dur = Number(l.duration) || 0;
  return { posicaoMs: pos, duracaoMs: dur, fracao: dur > 0 ? pos / dur : 0 };
}

function clienteId() {
  try {
    let id = localStorage.getItem('pipoca.player.cliente');
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
      localStorage.setItem('pipoca.player.cliente', id);
    }
    return id;
  } catch (_) {
    return 'pipoca-player';
  }
}

/** Grava o ponto na conta: o "Continuar" do Pipoca, da TV e dos celulares acompanha. */
export async function salvarProgresso({ id, tipo, temporada, episodio, posicaoMs, duracaoMs }, { keepalive = false } = {}) {
  const serie = tipo === 'series' && temporada != null && episodio != null;
  const entrada = {
    content_id: id,
    content_type: serie ? 'series' : 'movie',
    video_id: serie ? `${id}:${temporada}:${episodio}` : id,
    position: Math.max(0, Math.trunc(posicaoMs)),
    duration: Math.max(0, Math.trunc(duracaoMs)),
    last_watched: Date.now(),
    progress_key: serie ? `${id}_s${temporada}e${episodio}` : id
  };
  if (serie) {
    entrada.season = temporada;
    entrada.episode = episodio;
  }
  await pedir('/rest/v1/rpc/sync_push_watch_progress', {
    metodo: 'POST',
    keepalive,
    corpo: { p_profile_id: perfil(), p_entries: [entrada], p_origin_client_id: clienteId() }
  });
}
