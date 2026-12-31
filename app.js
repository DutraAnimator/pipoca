// Pipoca: sugestões de filmes e séries para a casa.
// Dados de filmes: TMDB. Listas e notas da casa: Supabase.
// Sem chaves em config.js (ou com ?demo no endereço), roda em modo demonstração.
(() => {
'use strict';

const CFG = window.PIPOCA_CONFIG || {};
const DEMO = new URLSearchParams(location.search).has('demo') || !CFG.supabaseUrl || !CFG.supabaseKey;
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const IMG = 'https://image.tmdb.org/t/p/';
const img = (path, size) => (typeof path === 'string' && /^\/[\w.-]+$/.test(path)) ? IMG + size + path : null;

// Dados dos filmes em inglês (TMDB en-US, o inglês mais completo); botões e menus seguem em português
const LINGUA = 'en-US';
const GEN = { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action & Adventure', 10762: 'Kids', 10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics' };
const SEMTV = [10763, 10764, 10766, 10767];
const GENEROS = [
  ['', 'Todos os gêneros', null, null], ['acao', 'Ação', '28', '10759'], ['comedia', 'Comédia', '35', '35'],
  ['terror', 'Terror', '27', null], ['romance', 'Romance', '10749', null], ['scifi', 'Ficção científica', '878', '10765'],
  ['suspense', 'Suspense', '53', '9648'], ['drama', 'Drama', '18', '18'], ['crime', 'Crime', '80', '80'],
  ['fantasia', 'Fantasia', '14', '10765'], ['aventura', 'Aventura', '12', '10759'], ['misterio', 'Mistério', '9648', '9648'],
  ['familia', 'Família', '10751', '10751'], ['guerra', 'Guerra', '10752', '10768'], ['faroeste', 'Faroeste', '37', '37']
];
const GENERO = Object.fromEntries(GENEROS.map(([k, , movie, tv]) => [k, { movie, tv }]));
const FILTROS = [['tudo', 'Tudo'], ['filme', 'Filmes'], ['serie', 'Séries'], ['animacao', 'Animação'], ['anime', 'Anime'], ['doc', 'Documentários']];
// País de origem na busca: os mais vistos primeiro, depois os outros por ordem alfabética.
const PAISES = [['', 'Todos os países'], ['US', 'Estados Unidos'], ['BR', 'Brasil'],
  ['DE', 'Alemanha'], ['AR', 'Argentina'], ['AU', 'Austrália'], ['CA', 'Canadá'], ['CL', 'Chile'], ['CN', 'China'], ['CO', 'Colômbia'],
  ['KR', 'Coreia do Sul'], ['DK', 'Dinamarca'], ['ES', 'Espanha'], ['FR', 'França'], ['IN', 'Índia'], ['IE', 'Irlanda'], ['IT', 'Itália'],
  ['JP', 'Japão'], ['MX', 'México'], ['NO', 'Noruega'], ['NZ', 'Nova Zelândia'], ['PT', 'Portugal'], ['GB', 'Reino Unido'],
  ['SE', 'Suécia'], ['TH', 'Tailândia'], ['TR', 'Turquia']];

// De onde vêm as sugestões de cada filtro (o app alterna entre elas)
const DISC = (m, extra) => ({ path: '/discover/' + m, midia: m, params: { sort_by: 'popularity.desc', 'vote_count.gte': m === 'movie' ? 100 : 50, include_adult: false, ...extra } });
const SEM = SEMTV.join(',');
const FONTES = {
  tudo: [{ path: '/trending/all/week' }, { path: '/movie/now_playing', midia: 'movie', params: { region: 'GB' } }, DISC('movie'), DISC('tv', { without_genres: SEM }), DISC('movie', { sort_by: 'vote_count.desc' }), DISC('tv', { sort_by: 'vote_count.desc', without_genres: SEM })],
  filme: [{ path: '/trending/movie/week', midia: 'movie' }, { path: '/movie/now_playing', midia: 'movie', params: { region: 'GB' } }, DISC('movie', { without_genres: '16,99' }), DISC('movie', { sort_by: 'vote_count.desc', without_genres: '16,99' })],
  serie: [{ path: '/trending/tv/week', midia: 'tv' }, DISC('tv', { without_genres: '16,99,' + SEM }), DISC('tv', { sort_by: 'vote_count.desc', without_genres: '16,99,' + SEM })],
  animacao: [DISC('movie', { with_genres: '16' }), DISC('movie', { with_genres: '16', sort_by: 'vote_count.desc' }), DISC('tv', { with_genres: '16', sort_by: 'vote_count.desc' })],
  anime: [DISC('tv', { with_genres: '16', with_original_language: 'ja' }), DISC('tv', { with_genres: '16', with_original_language: 'ja', sort_by: 'vote_count.desc' }), DISC('movie', { with_genres: '16', with_original_language: 'ja', sort_by: 'vote_count.desc' })],
  doc: [DISC('movie', { with_genres: '99', 'vote_count.gte': 30 }), DISC('movie', { with_genres: '99', sort_by: 'vote_count.desc' }), DISC('tv', { with_genres: '99', sort_by: 'vote_count.desc', 'vote_count.gte': 20 })]
};
const tem = (x, g) => x.generos.includes(g);
const PRED = {
  tudo: x => !x.generos.some(g => SEMTV.includes(g)),
  filme: x => x.midia === 'movie' && !tem(x, 16) && !tem(x, 99),
  serie: x => x.midia === 'tv' && !tem(x, 16) && !tem(x, 99) && !x.generos.some(g => SEMTV.includes(g)),
  animacao: x => tem(x, 16) && x.lingua !== 'ja',
  anime: x => tem(x, 16) && x.lingua === 'ja',
  doc: x => tem(x, 99)
};

// ---------- Banco da casa
function bancoSupabase() {
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const ok = r => { if (r.error) throw r.error; return r.data; };
  return {
    async sessao() { const { data } = await sb.auth.getSession(); return !!data.session; },
    async entrar(email, senha) { const r = await sb.auth.signInWithPassword({ email, password: senha }); if (r.error) throw r.error; },
    async sair() { await sb.auth.signOut(); },
    async perfis() { return ok(await sb.from('perfis').select('*').order('ordem')); },
    async renomear(id, nome) { ok(await sb.from('perfis').update({ nome }).eq('id', id)); },
    async salvarFoto(id, foto) { ok(await sb.from('perfis').update({ foto }).eq('id', id)); },
    async marcacoes() {
      const todas = [];
      for (let i = 0; ; i += 1000) {
        const parte = ok(await sb.from('marcacoes').select('*').range(i, i + 999));
        todas.push(...parte);
        if (parte.length < 1000) break;
      }
      return todas;
    },
    async gravar(row) { ok(await sb.from('marcacoes').upsert(row, { onConflict: 'perfil,midia,tmdb_id' })); },
    async gravarVarios(rows) { for (let i = 0; i < rows.length; i += 200) ok(await sb.from('marcacoes').upsert(rows.slice(i, i + 200), { onConflict: 'perfil,midia,tmdb_id' })); },
    async apagar(p, m, id) { ok(await sb.from('marcacoes').delete().eq('perfil', p).eq('midia', m).eq('tmdb_id', id)); },
    async lerConfig(ch) { const d = ok(await sb.from('config').select('valor').eq('chave', ch).maybeSingle()); return d ? d.valor : null; },
    async gravarConfig(ch, v) { ok(await sb.from('config').upsert({ chave: ch, valor: v })); },
    async proximos() { const d = ok(await sb.from('config').select('chave,valor').like('chave', 'proximo:%')); return Object.fromEntries(d.map(r => [r.chave.slice(8), r.valor])); },
    async rever() { const d = ok(await sb.from('config').select('chave,valor').like('chave', 'rever:%')); return Object.fromEntries(d.map(r => [r.chave.slice(6), new Set(lista(r.valor))])); },
    async gravarRever(pid, set) { ok(await sb.from('config').upsert({ chave: 'rever:' + pid, valor: JSON.stringify([...set]) })); },
    async noiteLer() { return ok(await sb.from('config').select('chave,valor').like('chave', 'noite%')); },
    async assistidos() {
      const d = ok(await sb.from('config').select('chave,valor').like('chave', 'assistido:%'));
      assistidoEm = {};
      return Object.fromEntries(d.map(r => {
        try { const v = JSON.parse(r.valor); if (v.quando) assistidoEm[r.chave.slice(10)] = v.quando; return [r.chave.slice(10), v.quem || []]; }
        catch (e) { return [r.chave.slice(10), []]; }
      }));
    },
    ouvir(cb) { sb.channel('casa').on('postgres_changes', { event: '*', schema: 'public', table: 'marcacoes' }, cb).subscribe(); },
    // A linha direta com a TV: os comandos chegam na hora e o que está passando volta na hora.
    canal(nome, aoReceber, aoMudar) {
      const c = sb.channel(nome, { config: { broadcast: { self: false, ack: false } } });
      c.on('broadcast', { event: 'agora' }, m => aoReceber('agora', m.payload))
        .subscribe(st => aoMudar(st === 'SUBSCRIBED'));
      return { enviar: (evento, payload) => c.send({ type: 'broadcast', event: evento, payload }), fechar: () => sb.removeChannel(c) };
    },
    // Modo visita (tabela "visitas", do visitas.sql)
    async visitas() { return ok(await sb.from('visitas').select('*').eq('encerrada', false).gt('expira', new Date().toISOString()).order('criada', { ascending: false })); },
    async criarVisita(row) { ok(await sb.from('visitas').insert(row)); },
    async encerrarVisita(codigo) { ok(await sb.from('visitas').update({ encerrada: true }).eq('codigo', codigo)); }
  };
}
function bancoDemo() {
  const K = 'pipoca.demo';
  const db = LS.get(K, null) || { perfis: [{ id: 'r', nome: 'Rodrigo', cor: '#ff8a5b', ordem: 1 }, { id: 'c', nome: 'Carol', cor: '#ff7eb6', ordem: 2 }, { id: 'g', nome: 'Gabriel', cor: '#5ec8ff', ordem: 3 }], marc: [] };
  const salva = () => LS.set(K, db);
  const igual = (r, p, m, id) => r.perfil === p && r.midia === m && r.tmdb_id === id;
  return {
    async sessao() { return true; }, async entrar() {}, async sair() {},
    async perfis() { return db.perfis.map(p => ({ ...p })); },
    async renomear(id, nome) { const p = db.perfis.find(x => x.id === id); if (p) p.nome = nome; salva(); },
    async salvarFoto(id, foto) { const p = db.perfis.find(x => x.id === id); if (p) p.foto = foto; salva(); },
    async marcacoes() { return db.marc.map(r => ({ ...r })); },
    async gravar(row) { db.marc = db.marc.filter(r => !igual(r, row.perfil, row.midia, row.tmdb_id)); db.marc.push({ ...row }); salva(); },
    async gravarVarios(rows) { for (const row of rows) { db.marc = db.marc.filter(r => !igual(r, row.perfil, row.midia, row.tmdb_id)); db.marc.push({ ...row }); } salva(); },
    async apagar(p, m, id) { db.marc = db.marc.filter(r => !igual(r, p, m, id)); salva(); },
    async lerConfig() { return 'demo'; }, ouvir() {}, canal() { return null; },
    async gravarConfig(ch, v) { if (ch.startsWith('noite')) { db.cfg = db.cfg || {}; db.cfg[ch] = v; salva(); } },
    async noiteLer() { return Object.entries(db.cfg || {}).filter(([k]) => k.startsWith('noite')).map(([chave, valor]) => ({ chave, valor })); },
    async assistidos() { return {}; },
    async proximos() { return db.proximos || {}; },
    async rever() { return Object.fromEntries(Object.entries(db.rever || {}).map(([k, v]) => [k, new Set(v)])); },
    async gravarRever(pid, set) { db.rever = db.rever || {}; db.rever[pid] = [...set]; salva(); },
    async visitas() { return (db.visitas || []).filter(v => !v.encerrada && Date.parse(v.expira) > Date.now()); },
    async criarVisita(row) { db.visitas = [{ ...row, criada: new Date().toISOString(), pessoas: [], encerrada: false }, ...(db.visitas || [])]; salva(); },
    async encerrarVisita(codigo) { const v = (db.visitas || []).find(x => x.codigo === codigo); if (v) v.encerrada = true; salva(); }
  };
}
const B = DEMO ? bancoDemo() : bancoSupabase();
function lista(txt) { try { const v = JSON.parse(txt || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }

// ---------- TMDB
let TOKEN = null;
async function tmdb(path, params = {}) {
  if (DEMO) return tmdbDemo(path, params);
  const q = new URLSearchParams({ language: LINGUA, ...params });
  const h = { accept: 'application/json' };
  if (TOKEN.length > 40) h.Authorization = 'Bearer ' + TOKEN; else q.set('api_key', TOKEN);
  const r = await fetch('https://api.themoviedb.org/3' + path + '?' + q, { headers: h });
  if (r.status === 401) { const e = new Error('chave'); e.chave = true; throw e; }
  if (!r.ok) throw new Error('TMDB ' + r.status);
  return r.json();
}
const norm = (r, midia) => {
  const m = midia || r.media_type;
  if (m !== 'movie' && m !== 'tv') return null;
  const data = (m === 'movie' ? r.release_date : r.first_air_date) || '';
  return {
    midia: m, id: r.id, titulo: (m === 'movie' ? r.title : r.name) || '', orig: (m === 'movie' ? r.original_title : r.original_name) || '',
    ano: data ? +data.slice(0, 4) : null, poster: r.poster_path || null, fundo: r.backdrop_path || null,
    generos: r.genre_ids || (r.genres || []).map(g => g.id), lingua: r.original_language || '', sinopse: r.overview || '',
    nota: r.vote_average || 0
  };
};
const deRow = r => ({ midia: r.midia, id: r.tmdb_id, titulo: r.titulo, orig: '', ano: r.ano, poster: r.poster, fundo: null, generos: r.generos || [], lingua: r.lingua || '', sinopse: '', nota: 0 });
const chave = x => x.midia + '|' + x.id;
const kRow = r => r.perfil + '|' + r.midia + '|' + r.tmdb_id;
const tipo = x => {
  const an = tem(x, 16), ja = x.lingua === 'ja', doc = tem(x, 99);
  if (x.midia === 'movie') return an && ja ? 'Anime' : an ? 'Animação' : doc ? 'Documentário' : 'Filme';
  return an && ja ? 'Anime, série' : an ? 'Série animada' : doc ? 'Série documental' : 'Série';
};
const nota10 = n => n ? 'TMDB ' + n.toFixed(1).replace('.', ',') : '';
const meta = x => [x.ano, tipo(x), nota10(x.nota)].filter(Boolean).map(esc).join(' · ');

// Cartaz desenhado, para quando o título não tem cartaz
let uid = 0;
const hash = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 100003; return h; };
const PAL = [['#06121f', '#0e2a47', '#f2c879'], ['#3a1c08', '#b8692e', '#f6d7a7'], ['#0f1712', '#2f4a3a', '#d9e4dd'], ['#1a0a00', '#d1495b', '#ffd166'], ['#0c1a22', '#3d6b7d', '#f4ead5'], ['#2a0505', '#9b111e', '#f2e6d0'], ['#0b2133', '#5c8fb3', '#f1f1f1'], ['#2b0f0f', '#e85d04', '#ffd60a']];
const desenho = x => {
  const hh = hash(x.titulo), [a, b, c] = PAL[hh % PAL.length], u = 'p' + (uid++), m = hh % 3;
  const motivo = m === 0 ? `<circle cx="150" cy="175" r="112" fill="${c}" opacity=".9"/><path d="M0 300 Q150 262 300 300 V450 H0Z" fill="${a}"/>`
    : m === 1 ? [40, 78, 116, 154, 192, 230].map((r, i) => `<circle cx="150" cy="190" r="${r}" fill="none" stroke="${c}" stroke-width="${10 - i}" opacity="${.55 - i * .07}"/>`).join('')
    : `<circle cx="210" cy="120" r="46" fill="${c}" opacity=".85"/><path d="M0 250 C80 205 170 290 300 225 V450 H0Z" fill="${c}" opacity=".22"/><path d="M0 330 C100 290 200 360 300 310 V450 H0Z" fill="${a}" opacity=".9"/>`;
  return `<svg viewBox="0 0 300 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect width="300" height="450" fill="url(#${u})"/>${motivo}</svg>`;
};
const capaHTML = (x, size, usarFundo) => {
  const src = usarFundo ? (img(x.fundo, 'w780') || img(x.poster, 'w500')) : img(x.poster, size);
  return src ? `<img src="${src}" alt="" decoding="async" draggable="false">` : desenho(x);
};

// ---------- Estado
let perfis = [], eu = LS.get('pipoca.eu', null), filtro = LS.get('pipoca.filtro', 'tudo'), aba = 'descobrir', seg = 'quero';
if (!PRED[filtro]) filtro = 'tudo';
let genero = LS.get('pipoca.genero', ''); if (!GENERO[genero]) genero = '';
let proximos = {};
let rever = {};
// O que a casa assistiu pelo Pipoca (filme até o fim, com nota no final): título → quem assistiu.
// É o que mais conta do gosto, principalmente o que viram juntos.
let assistidos = {};
// Quando cada um foi assistido (para o assistente saber qual foi o último).
let assistidoEm = {};
const bonusAssistido = r => r.status === 'visto' && (r.nota || 0) >= 4 && assistidos[kr(r)] ? (assistidos[kr(r)].length >= 2 ? 2 : 1) : 0;
const marc = new Map();
// Veria de novo: só vale para o que a pessoa marcou como visto
const reveria = (pid, k) => !!rever[pid]?.has(k) && marc.get(pid + '|' + k)?.status === 'visto';
const kx = x => x.midia + '|' + x.id;
const kr = r => r.midia + '|' + r.tmdb_id;
const minha = x => marc.get(eu + '|' + x.midia + '|' + x.id);
const perfil = id => perfis.find(p => p.id === id) || visitaPessoa(id) || { id, nome: '?', cor: '#888' };
// Visitas (modo visita): os ids começam com "v:"; o nome vem dos convites ativos.
let visitasAtivas = [];
const visitaPessoa = id => {
  if (!String(id).startsWith('v:')) return null;
  for (const v of visitasAtivas) { const p = (v.pessoas || []).find(x => x.id === id); if (p) return { id, nome: p.nome || 'Visita', cor: '#8d7f86' }; }
  return { id, nome: 'Visita', cor: '#8d7f86' };
};
async function carregaVisitas() { try { visitasAtivas = await B.visitas(); } catch (e) { visitasAtivas = []; } return visitasAtivas; }
const nome = id => perfil(id).nome;
const fotoOk = f => typeof f === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f);
const avDentro = p => fotoOk(p.foto) ? `<img src="${p.foto}" alt="">` : esc((p.nome[0] || '?').toUpperCase());
const av = id => { const p = perfil(id); return `<span class="av" style="background:${/^#[0-9a-f]{3,8}$/i.test(p.cor) ? p.cor : '#888'}">${avDentro(p)}</span>`; };
// Foto do perfil: recorta em quadrado e diminui para 256 px antes de guardar
async function prepararFoto(arquivo) {
  let fonte;
  try { fonte = await createImageBitmap(arquivo); }
  catch (e) {
    fonte = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = URL.createObjectURL(arquivo); });
  }
  const w = fonte.width, h = fonte.height, lado = Math.min(w, h), N = 256;
  const c = document.createElement('canvas'); c.width = c.height = N;
  c.getContext('2d').drawImage(fonte, (w - lado) / 2, (h - lado) / 2, lado, lado, 0, 0, N, N);
  return c.toDataURL('image/jpeg', .82);
}

const toast = (txt) => { const t = $('toast'); t.textContent = txt; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200); };
const falhou = () => toast('Não consegui salvar. Confira a internet e tente de novo.');

// ---------- Fila de sugestões (o "cérebro" do app)
// Cada pessoa tem um gosto calculado das marcações: gêneros, época e idioma.
// Quero ver soma 1, nota 5 soma 2, nota 4 soma 1, nota 2 tira 1, nota 1 tira 2, lixeira tira 1.
// Quem costuma concordar com você na casa pesa mais nas sugestões.
let fila = [], fontes = [], vez = 0, geracao = 0, buscandoGer = -1, acabou = false, erroBusca = false;
let junto = LS.get('pipoca.junto', []);
const vistos = new Set();
const passaGenero = x => { const G = genero && GENERO[genero]; if (!G) return true; const ids = G[x.midia]; return !!ids && x.generos.includes(Number(ids)); };
const passa = x => (PRED[filtro] || PRED.tudo)(x) && passaGenero(x);
// Fontes do filtro de tipo; com um gênero escolhido, só as buscas do TMDB que aceitam esse gênero
function fontesDoFiltro() { return fontesPara(filtro, genero); }
function fontesPara(tipoF, gen, pais = '') {
  let base = FONTES[tipoF] || FONTES.tudo;
  const G = gen && GENERO[gen];
  if (G) base = base.filter(f => f.path.startsWith('/discover/') && G[f.midia])
    .map(f => ({ ...f, params: { ...f.params, with_genres: [f.params.with_genres, G[f.midia]].filter(Boolean).join(',') } }));
  // País: só as listas do "discover" filtram por país de origem (com menos votos, para os países menores).
  if (pais) base = base.filter(f => f.path.startsWith('/discover/'))
    .map(f => ({ ...f, params: { ...f.params, with_origin_country: pais, 'vote_count.gte': f.midia === 'movie' ? 25 : 10 } }));
  return base;
}
const grupo = () => [eu, ...junto.filter(id => id !== eu && perfis.some(p => p.id === id))];
const mk = (pid, x) => marc.get(pid + '|' + x.midia + '|' + x.id);
const peso = r => (r.status === 'quero' ? 1 : r.status === 'fora' ? -1 : r.nota ? r.nota - 3 : .3) + (reveria(r.perfil, kr(r)) ? 1.5 : 0) + bonusAssistido(r) * .75;
const positivo = r => !!r && (r.status === 'quero' || (r.status === 'visto' && ((r.nota || 0) >= 4 || reveria(r.perfil, kr(r)))));
const negativo = r => !!r && (r.status === 'fora' || (r.status === 'visto' && !!r.nota && r.nota <= 2));
function perfilGosto(pid) {
  const g = {}, d = {}, l = {}; let n = 0;
  for (const r of marc.values()) {
    if (r.perfil !== pid) continue;
    const w = peso(r); n++;
    for (const id of (r.generos || [])) g[id] = (g[id] || 0) + w;
    if (r.ano) { const k = Math.floor(r.ano / 10); d[k] = (d[k] || 0) + w; }
    if (r.lingua) l[r.lingua] = (l[r.lingua] || 0) + w;
  }
  return { g, d, l, s: 1 / Math.sqrt(n + 1) };
}
const notaGosto = (G, x) => G.s * (x.generos.reduce((a, id) => a + (G.g[id] || 0), 0) * .6 + (x.ano ? (G.d[Math.floor(x.ano / 10)] || 0) : 0) * .4 + (G.l[x.lingua] || 0) * .3);
function similaridade(a, b) {
  let ac = 0, dis = 0, n = 0;
  for (const r of marc.values()) {
    if (r.perfil !== a) continue;
    const o = marc.get(b + '|' + r.midia + '|' + r.tmdb_id); if (!o) continue;
    n++;
    const pa = positivo(r), pb = positivo(o), na = negativo(r), nb = negativo(o);
    if ((pa && pb) || (na && nb)) ac++; else if ((pa && nb) || (na && pb)) dis++;
  }
  return (ac - dis) / (n + 3);
}
function contexto() {
  const g = grupo(), outros = perfis.map(p => p.id).filter(id => !g.includes(id) || id !== eu);
  const sim = {}; for (const q of outros) sim[q] = q === eu ? 0 : similaridade(eu, q);
  return { gostos: g.map(perfilGosto), outros: outros.filter(q => q !== eu), sim };
}
function pontua(x, ctx) {
  let s = ctx.gostos.reduce((a, G) => a + notaGosto(G, x), 0) / ctx.gostos.length;
  for (const q of ctx.outros) {
    const r = mk(q, x);
    if (positivo(r)) s += 1 + 2 * Math.max(0, ctx.sim[q]) + (junto.includes(q) ? 1.5 : 0);
    else if (negativo(r)) s -= .3 + Math.max(0, ctx.sim[q]);
  }
  return s + (x._bonus || 0) + Math.random() * 1.2;
}
// Livre: eu ainda não marquei, e ninguém que está assistindo junto já viu ou descartou
const livre = x => grupo().every(pid => { const r = mk(pid, x); return pid === eu ? !r : !(r && (r.status === 'visto' || r.status === 'fora')); });
const ROTULO = { '/trending/all/week': 'Em alta esta semana', '/trending/movie/week': 'Em alta esta semana', '/trending/tv/week': 'Em alta esta semana', '/movie/now_playing': 'Nos cinemas agora' };
function reiniciaFila() {
  geracao++; fila = []; vistos.clear(); acabou = false; erroBusca = false; vez = 0;
  const gerais = fontesDoFiltro().map(f => ({ ...f, params: { ...f.params }, page: 1, fim: false,
    por: ROTULO[f.path] || (f.params?.sort_by === 'vote_count.desc' ? 'Clássico bem avaliado' : 'Popular agora') }));
  // parecidos com o que você (e quem está junto) curtiu, do mais forte para o mais fraco
  const favs = [];
  grupo().forEach((pid, i) => {
    [...marc.values()].filter(r => r.perfil === pid && peso(r) >= 1)
      .sort((a, b) => peso(b) - peso(a) || String(b.atualizado).localeCompare(String(a.atualizado)))
      .slice(0, i ? 4 : 8).forEach(r => favs.push(r));
  });
  const recs = favs.map(r => {
    const quem = r.perfil === eu ? 'você' : nome(r.perfil);
    const por = r.status === 'quero' ? (r.perfil === eu ? 'Parecido com ' + r.titulo : nome(r.perfil) + ' quer ver algo assim')
      : reveria(r.perfil, kr(r)) ? `Porque ${quem} veria ${r.titulo} de novo` : `Porque ${quem} deu ${r.nota} para ${r.titulo}`;
    return { path: `/${r.midia}/${r.tmdb_id}/recommendations`, midia: r.midia, params: {}, page: 1, max: 2, fim: false, por, bonus: 1 + Math.max(0, peso(r) - 1) * .5 };
  });
  fontes = [];
  for (let i = 0; i < Math.max(gerais.length, recs.length); i++) { if (gerais[i]) fontes.push(gerais[i]); if (recs[i]) fontes.push(recs[i]); }
  // o que alguém da casa quer ver ou deu nota alta vem primeiro
  const ctx = contexto(), casa = [];
  for (const r of marc.values()) {
    if (r.perfil === eu || !positivo(r)) continue;
    const x = deRow(r);
    if (vistos.has(chave(x)) || !passa(x) || !livre(x)) continue;
    vistos.add(chave(x)); x._p = pontua(x, ctx); casa.push(x);
  }
  casa.sort((a, b) => b._p - a._p);
  fila.push(...casa.slice(0, 15));
  fila.push(...daParaVoce(ctx));
  assinatura = '';
  desenhaDeck();
  encher();
}
async function encher() {
  if (buscandoGer === geracao || acabou) return;
  const ger = geracao; buscandoGer = ger; erroBusca = false;
  let tent = 0;
  try {
    while (fila.length < 8 && tent < 10) {
      tent++;
      const ativas = fontes.filter(f => !f.fim);
      if (!ativas.length) { acabou = true; break; }
      const f = ativas[vez++ % ativas.length];
      const j = await tmdb(f.path, { ...f.params, page: f.page });
      if (ger !== geracao) return;
      f.page++;
      if (f.page > Math.min(j.total_pages || 1, f.max || 25)) f.fim = true;
      const ctx = contexto();
      const novos = (j.results || []).map(r => norm(r, f.midia))
        .filter(x => x && (x.poster || DEMO) && x.titulo && passa(x) && livre(x) && !vistos.has(chave(x)));
      novos.forEach(x => { x._por = f.por; x._bonus = f.bonus || 0; x._p = pontua(x, ctx); });
      novos.sort((a, b) => b._p - a._p);
      // os que combinam pouco com vocês ficam de fora desta leva
      const bons = novos.filter((x, i) => i < 4 || x._p > -0.5);
      for (const x of bons) { vistos.add(chave(x)); fila.push(x); }
      // reordena o que ainda não apareceu, mantendo os 3 cartões da frente
      const frente = fila.slice(0, 3), resto = fila.slice(3).sort((a, b) => (b._p || 0) - (a._p || 0));
      fila = frente.concat(resto);
      fila.slice(0, 4).forEach(x => { const s = img(x.poster, 'w500'); if (s) new Image().src = s; });
      desenhaDeck();
    }
  } catch (e) {
    if (ger !== geracao) return;
    if (e.chave) { TOKEN = null; mostra('telaChave'); $('erroChave').textContent = 'O TMDB não aceitou a chave salva. Cole a chave de novo.'; return; }
    erroBusca = true;
  } finally {
    if (buscandoGer === ger) buscandoGer = -1;
    if (ger === geracao) desenhaDeck();
  }
}
// Etiqueta do cartão: o que a casa acha, ou por que ele apareceu
const sinais = x => perfis.map(p => p.id).filter(q => q !== eu).map(q => [q, mk(q, x)]).filter(([, r]) => positivo(r))
  .map(([q, r]) => r.status === 'quero' ? nome(q) + ' quer ver' : nome(q) + ' deu ' + r.nota);


// ---------- Notas do IMDb e do Rotten Tomatoes (pelo MDBList, com a chave da casa)
let MDB = null, mdbParado = false;
// Só se a chave do Gemini já está no banco da casa (a TV é que usa)
let IA_OK = false, IA_CHAVE = null, iaMemoria = [];
const pedidosExt = new Map();
const fmt1 = n => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
function notasExt(x) {
  if (!MDB || mdbParado) return Promise.resolve(null);
  const k = 'pipoca.ext.' + x.midia + '.' + x.id, c = LS.get(k, null);
  if (c && Date.now() - c.t < 7 * 864e5) return Promise.resolve(c);
  if (pedidosExt.has(k)) return pedidosExt.get(k);
  const p = (async () => {
    if (DEMO) { const h = hash(x.titulo); const d = { t: Date.now(), imdb: 6 + (h % 30) / 10, rt: 55 + h % 45, rtp: 60 + h % 38, meta: 50 + h % 45 }; LS.set(k, d); return d; }
    const r = await fetch(`https://api.mdblist.com/tmdb/${x.midia === 'tv' ? 'show' : 'movie'}/${x.id}?apikey=${encodeURIComponent(MDB)}`);
    if (r.status === 401 || r.status === 403) { mdbParado = true; toast('A chave do MDBList não foi aceita. Confira no seu perfil.'); return null; }
    if (r.status === 429) { mdbParado = true; return null; }
    if (!r.ok) return null;
    const j = await r.json(), nota = src => { const v = (j.ratings || []).find(a => a.source === src); return v && typeof v.value === 'number' && v.value > 0 ? v.value : null; };
    const d = { t: Date.now(), imdb: nota('imdb'), rt: nota('tomatoes'), rtp: nota('tomatoesaudience'), meta: nota('metacritic') };
    LS.set(k, d); return d;
  })().catch(() => null).finally(() => pedidosExt.delete(k));
  pedidosExt.set(k, p);
  return p;
}
// Selinhos discretos: etiqueta do IMDb, tomatinho para a crítica do Rotten Tomatoes, pipoca para o público
const ICO_TOMATE = '<svg class="mk" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="10.5" r="6.5" fill="#e8432e"/><path d="M9 3.2l1.1 2 2.2-.5-1.3 1.8 1.5 1.3-2.2.1L9 9.6l-.3-1.7-2.2-.1 1.5-1.3-1.3-1.8 2.2.5z" fill="#3bb54a"/></svg>';
const ICO_PIPOCA = '<svg class="mk" viewBox="0 0 18 18" aria-hidden="true"><circle cx="6" cy="6.2" r="2.4" fill="#ffe3a3"/><circle cx="9" cy="5" r="2.7" fill="#fff3d6"/><circle cx="12" cy="6.2" r="2.4" fill="#ffe3a3"/><path d="M3.8 7.4h10.4l-1.6 9H5.4z" fill="#fff"/><path d="M6.4 7.4l.8 9M9 7.4v9M11.6 7.4l-.8 9" stroke="#ff4d6d" stroke-width="1.4"/></svg>';
const pilulas = (d, todas) => !d ? '' : [
  d.imdb ? `<span class="pill" title="IMDb"><b class="mk imdb">IMDb</b>${fmt1(d.imdb)}</span>` : '',
  d.rt ? `<span class="pill" title="Rotten Tomatoes (crítica)">${ICO_TOMATE}${Math.round(d.rt)}%</span>` : '',
  todas && d.rtp ? `<span class="pill" title="Rotten Tomatoes (público)">${ICO_PIPOCA}${Math.round(d.rtp)}%</span>` : '',
  todas && d.meta ? `<span class="pill" title="Metacritic"><b class="mk meta">M</b>${Math.round(d.meta)}</span>` : ''
].join('');
function preencheExt(x, todas) {
  notasExt(x).then(d => {
    if (!d) return;
    document.querySelectorAll(`.ext[data-k="${chave(x)}"]`).forEach(el => { el.innerHTML = pilulas(d, todas || el.dataset.todas === '1'); });
  });
}

// ---------- Baralho
let assinatura = '', arrastando = false, pendente = false;
function desenhaDeck() {
  if (arrastando) { pendente = true; return; }
  const q = fila.slice(0, 3), deck = $('deck');
  const sig = q.map(x => chave(x) + ':' + sinais(x).join('')).join(',') + '|' + (q.length ? '' : (buscandoGer === geracao) + ':' + acabou + ':' + erroBusca);
  if (sig === assinatura && deck.childElementCount) return;
  assinatura = sig;
  if (!q.length) {
    deck.innerHTML = buscandoGer === geracao
      ? `<div class="vazio"><div class="giro"></div><p>Buscando sugestões…</p></div>`
      : erroBusca
        ? `<div class="vazio"><h3>Sem conexão</h3><p>Não consegui buscar sugestões agora.</p><p><button class="chip" id="bDeNovo" style="color:var(--ink)">Tentar de novo</button></p></div>`
        : genero && !fontesDoFiltro().length
          ? `<div class="vazio"><h3>Sem ${esc(GENEROS.find(g => g[0] === genero)[1])} aqui</h3><p>O TMDB não separa esse gênero para ${filtro === 'serie' ? 'séries' : 'este tipo'}. Tente Filmes ou Tudo.</p></div>`
          : `<div class="vazio"><h3>Acabou por aqui</h3><p>Você já passou por tudo o que o TMDB tem nesta categoria. Troque o filtro lá em cima.</p></div>`;
    const b = $('bDeNovo'); if (b) b.onclick = () => { erroBusca = false; encher(); };
    return;
  }
  deck.innerHTML = q.map((x, i) => {
    const sn = sinais(x);
    const badge = sn.length ? `<p class="badge">${esc(sn.join(' · '))}</p>` : x._por ? `<p class="badge por">${esc(x._por)}</p>` : '';
    return `<article class="card ${i ? 'b' + i : ''}" data-k="${esc(chave(x))}" style="z-index:${3 - i}" ${i ? 'aria-hidden="true"' : ''}>
      <div class="art">${capaHTML(x, 'w500')}</div><div class="sombra"></div>
      <span class="stamp sq">Quero ver</span><span class="stamp sv">Já vi</span><span class="stamp sp">Pular</span>
      <div class="cap">${badge}<h2>${esc(x.titulo)}</h2><p class="meta">${meta(x)}</p><p class="ext" data-k="${esc(chave(x))}"></p></div>
      ${i ? '' : '<button class="info" aria-label="Ver detalhes"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/></svg></button>'}
    </article>`;
  }).reverse().join('');
  ligaArrasto(deck.querySelector('.card:not(.b1):not(.b2)'), q[0]);
  q.forEach(x => preencheExt(x));
}
const topo = () => $('deck').querySelector('.card:not(.b1):not(.b2)');
const DIR = { quero: 'r', visto: 'l', pular: 'up', fora: 'down' };
function voa(dir, fim) {
  const c = topo(); if (!c) { fim(); return; }
  c.classList.remove('drag'); c.style.transition = 'transform .3s ease, opacity .3s';
  const w = innerWidth;
  c.style.transform = dir === 'up' ? `translate(0,-${innerHeight}px)` : dir === 'down' ? 'translateY(40px) scale(.6)' : `translate(${dir === 'r' ? w : -w}px,40px) rotate(${dir === 'r' ? 24 : -24}deg)`;
  if (dir === 'down') c.style.opacity = '0';
  setTimeout(fim, 260);
}
function ligaArrasto(c, x) {
  if (!c) return;
  let x0 = 0, y0 = 0, dx = 0, dy = 0, ativo = false;
  const sq = c.querySelector('.sq'), sv = c.querySelector('.sv'), sp = c.querySelector('.sp');
  c.querySelector('.info').addEventListener('click', e => { e.stopPropagation(); abreFicha(x); });
  c.addEventListener('pointerdown', e => {
    if (e.target.closest('.info')) return;
    ativo = true; arrastando = true; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; c.classList.add('drag');
    try { c.setPointerCapture(e.pointerId); } catch (_) {}
  });
  c.addEventListener('pointermove', e => {
    if (!ativo) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    c.style.transform = `translate(${dx}px,${dy}px) rotate(${dx / 18}deg)`;
    sq.style.opacity = Math.max(0, Math.min(1, dx / 100));
    sv.style.opacity = Math.max(0, Math.min(1, -dx / 100));
    sp.style.opacity = Math.abs(dx) < 60 ? Math.max(0, Math.min(1, -dy / 120)) : 0;
  });
  const solta = () => {
    if (!ativo) return;
    ativo = false; arrastando = false; c.classList.remove('drag');
    if (dx > 110) agir(x, 'quero');
    else if (dx < -110) agir(x, 'visto');
    else if (dy < -130 && Math.abs(dx) < 80) agir(x, 'pular');
    else {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) abreFicha(x);
      c.style.transform = ''; sq.style.opacity = sv.style.opacity = sp.style.opacity = 0;
      if (pendente) { pendente = false; desenhaDeck(); }
    }
  };
  c.addEventListener('pointerup', solta);
  c.addEventListener('pointercancel', () => { dx = dy = 0; solta(); });
}

// ---------- Ações
let hist = [];
function agir(x, acao, anim = true, perguntaNota = true) {
  if (!x) return;
  pendente = false;
  const fazer = () => {
    const k = chave(x);
    const antiga = minha(x), prev = antiga ? { ...antiga } : null;
    fila = fila.filter(y => chave(y) !== k);
    if (acao === 'pular') fila.push(x);
    else {
      hist.push({ perfil: eu, x, prev }); hist = hist.slice(-30);
      const row = { perfil: eu, midia: x.midia, tmdb_id: x.id, status: acao, nota: acao === 'visto' ? (prev?.nota ?? null) : null, titulo: x.titulo, poster: x.poster, ano: x.ano, generos: x.generos, lingua: x.lingua || null, atualizado: new Date().toISOString() };
      marc.set(kRow(row), row);
      B.gravar(row).catch(falhou);
      if (acao !== 'visto' && rever[eu]?.has(k)) mudaRever(x, false);
    }
    assinatura = '';
    desenhaDeck();
    if (fila.length < 5) encher();
    if (aba !== 'descobrir') desenhaAba();
    if (acao === 'visto' && perguntaNota) abreNota(x);
  };
  const t = topo();
  if (anim && aba === 'descobrir' && t && t.dataset.k === chave(x)) voa(DIR[acao], fazer); else fazer();
}
const topoItem = () => fila[0];
$('bQuero').onclick = () => agir(topoItem(), 'quero');
$('bVisto').onclick = () => agir(topoItem(), 'visto');
$('bFora').onclick = () => agir(topoItem(), 'fora');
$('bPular').onclick = () => agir(topoItem(), 'pular');
$('bDesfazer').onclick = () => {
  const i = hist.map(h => h.perfil).lastIndexOf(eu);
  if (i < 0) { toast('Nada para desfazer.'); return; }
  const h = hist.splice(i, 1)[0], k = eu + '|' + h.x.midia + '|' + h.x.id;
  if (h.prev) { marc.set(k, h.prev); B.gravar(h.prev).catch(falhou); }
  else { marc.delete(k); B.apagar(eu, h.x.midia, h.x.id).catch(falhou); }
  fila = fila.filter(y => chave(y) !== chave(h.x)); fila.unshift(h.x); vistos.add(chave(h.x));
  assinatura = '';
  if (aba !== 'descobrir') vaiPara('descobrir'); else desenhaDeck();
};
addEventListener('keydown', e => {
  if (!$('fundo').hidden) { if (e.key === 'Escape') fecha(); return; }
  if ($('telaApp').hidden || aba !== 'descobrir' || e.target.closest('input')) return;
  const a = { ArrowRight: 'quero', ArrowLeft: 'visto', ArrowUp: 'pular', Delete: 'fora', Backspace: 'fora' }[e.key];
  if (a) { e.preventDefault(); agir(topoItem(), a); }
});

// ---------- Folhas: ficha, nota, perfis
let voltaFoco = null;
function abre(html) { voltaFoco = document.activeElement; $('sheet').className = 'sheet'; $('sheet').innerHTML = html; $('fundo').hidden = false; $('sheet').scrollTop = 0; setTimeout(() => $('sheet').querySelector('button')?.focus(), 30); }
function fecha() { $('fundo').hidden = true; $('sheet').className = 'sheet'; $('sheet').innerHTML = ''; pilhaTelas = []; telaAtual = null; fichaAtual = null; iaFoco = null; voltaFoco?.focus?.(); }
// Ficha → semelhante → diretor → filme… o botão ‹ volta pela mesma trilha.
let pilhaTelas = [], telaAtual = null;
function empilha(nova, voltando) {
  if (!voltando && telaAtual && !$('fundo').hidden) pilhaTelas.push(telaAtual);
  telaAtual = nova;
}
function voltaTela() {
  const v = pilhaTelas.pop();
  if (!v) return fecha();
  telaAtual = null;
  if (v.ficha) abreFicha(v.ficha, true); else if (v.pessoa) abrePessoa(v.pessoa.id, v.pessoa.nome, v.pessoa.papel, true);
  else if (v.noite) abreNoite();
}
const BOTAO_VOLTA = () => pilhaTelas.length ? '<button class="fechar volta" id="fVolta" aria-label="Voltar"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>' : '';
$('fundo').addEventListener('click', e => { if (e.target === $('fundo')) fecha(); });

// País de origem: a bandeira (imagem, para aparecer em qualquer navegador) e, se for um só, o nome.
const nomesPais = (() => { try { return new Intl.DisplayNames(['pt-BR'], { type: 'region' }); } catch (e) { return null; } })();
function paisesDe(d) {
  const origem = Array.isArray(d.origin_country) && d.origin_country.length ? d.origin_country
    : (d.production_countries || []).map(p => p.iso_3166_1);
  return [...new Set(origem.filter(c => /^[A-Z]{2}$/.test(c || '')))].slice(0, 3);
}
function bandeirasHTML(d) {
  const paises = paisesDe(d);
  if (!paises.length) return '';
  const nome = c => { try { return nomesPais?.of(c) || c; } catch (e) { return c; } };
  const imgs = paises.map(c => `<img class="bandeira" src="bandeiras/${c.toLowerCase()}.svg" width="20" height="15" alt="${esc(nome(c))}" title="${esc(nome(c))}" loading="lazy">`).join('');
  return `<span class="bandeiras">${imgs}${paises.length === 1 ? ' ' + esc(nome(paises[0])) : ''}</span>`;
}
const duracao = d => {
  if (d.runtime) { const h = Math.floor(d.runtime / 60), m = d.runtime % 60; return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`; }
  if (d.number_of_seasons) return d.number_of_seasons + (d.number_of_seasons > 1 ? ' temporadas' : ' temporada');
  return '';
};
const linhaCasa = x => {
  const quem = perfis.map(p => [p.id, marc.get(p.id + '|' + x.midia + '|' + x.id)]).filter(([, v]) => v);
  if (!quem.length) return 'Ninguém da casa marcou este título ainda.';
  const notas = quem.map(([, v]) => v.nota).filter(Boolean);
  const media = notas.length ? ' · média da casa ' + (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1).replace('.', ',') : '';
  return esc(quem.map(([p, v]) => nome(p) + ' ' + (v.status === 'quero' ? 'quer ver' : v.status === 'visto' ? (v.nota ? 'deu ' + v.nota : 'já viu') + (reveria(p, kx(x)) ? ' e veria de novo' : '') : 'não tem interesse')).join(' · ') + media);
};
// Trilha sonora: o Spotify abre o álbum/lista; o YouTube, os vídeos das músicas.
function trilhaHTML(x) {
  const q = encodeURIComponent(((x.orig || x.titulo) + ' soundtrack').trim());
  const qy = encodeURIComponent(((x.orig || x.titulo) + ' ' + (x.ano || '') + ' soundtrack').replace(/\s+/g, ' ').trim());
  return `<div class="trilha"><span>Trilha sonora</span>
    <a class="spotify" href="https://open.spotify.com/search/${q}" target="_blank" rel="noopener" aria-label="Trilha sonora no Spotify"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1ed760"/><path d="M6.2 9.4c3.9-1.1 8.2-.8 11.6 1.1M6.8 12.6c3.2-.9 6.8-.6 9.6.9M7.4 15.5c2.6-.7 5.3-.5 7.5.7" stroke="#000" stroke-width="1.7" stroke-linecap="round" fill="none"/></svg>Spotify</a>
    <a class="youtube" href="https://www.youtube.com/results?search_query=${qy}" target="_blank" rel="noopener" aria-label="Trilha sonora no YouTube"><svg width="24" height="18" viewBox="0 0 24 17" aria-hidden="true"><rect width="24" height="17" rx="4.5" fill="#ff0033"/><path d="M9.6 4.6v7.8l6.4-3.9z" fill="#fff"/></svg>YouTube</a></div>`;
}
function abreFicha(x, voltando = false) {
  empilha({ ficha: { ...x } }, voltando);
  const meu = minha(x);
  const yt = 'https://www.youtube.com/results?search_query=' + encodeURIComponent((x.orig || x.titulo) + ' ' + (x.ano || '') + ' trailer');
  abre(`<div class="capa" id="fCapa">${capaHTML(x, 'w500', true)}<div class="sombra"></div>${BOTAO_VOLTA()}<button class="fechar" id="fx" aria-label="Fechar"><svg width="20" height="20" viewBox="0 0 24 24" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <div class="cap"><h2>${esc(x.titulo)}</h2><p class="meta" id="fMeta">${meta(x)}</p><p class="ext" data-k="${esc(chave(x))}" data-todas="1"></p></div></div>
    <div class="corpo">
      <p class="orig" id="fOrig">${x.orig && x.orig !== x.titulo ? 'Título original: ' + esc(x.orig) : ''}</p>
      <div class="tags" id="fTags">${x.generos.map(g => GEN[g] ? `<span>${esc(GEN[g])}</span>` : '').join('')}</div>
      <p class="sin" id="fSin">${esc(x.sinopse) || '<span style="color:var(--mut)">Carregando…</span>'}</p>
      <div id="fMais"></div>
      ${botoesNuvio(x.midia, 'tmdb:' + x.id)}
      <a class="trailer" id="fTrailer" href="${yt}" target="_blank" rel="noopener"><svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg>Ver trailer no YouTube</a>
      ${trilhaHTML(x)}
      <div class="acoes"><button class="v" data-a="visto" aria-pressed="${meu?.status === 'visto'}">Já vi</button><button class="q" data-a="quero" aria-pressed="${meu?.status === 'quero'}">Quero ver</button><button class="f" data-a="fora" aria-pressed="${meu?.status === 'fora'}">Sem interesse</button></div>
      <p class="chipsFicha">${meu?.status === 'quero' ? `<button class="chip" id="meuProx" aria-pressed="${proximos[eu] === x.midia + '|' + x.id}" style="${proximos[eu] === x.midia + '|' + x.id ? '' : 'color:var(--star)'}">${proximos[eu] === x.midia + '|' + x.id ? '⭐ É o seu próximo na TV' : '⭐ Meu próximo'}</button>` : ''}${meu?.status === 'visto' ? `<button class="chip" id="mudaNota" style="color:var(--star)">${meu.nota ? 'Sua nota: ' + meu.nota + ' de 5' + (reveria(eu, kx(x)) ? ' · veria de novo' : '') + '. Mudar' : reveria(eu, kx(x)) ? 'Veria de novo. Dar uma nota' : 'Dar uma nota'}</button>` : ''}</p>
      <div id="fIA" class="fichaIA" hidden></div>
      <p class="nacasa">${linhaCasa(x)}</p>
      <div id="fEps"></div>
      <div id="fSemelhantes"></div>
    </div>`);
  fichaAtual = { ...x };
  $('fx').onclick = fecha;
  document.querySelectorAll('[data-player]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('pipoca.player.usar', b.dataset.player); } catch (_) {}
    abreFicha({ ...x }, true);
  });
  if ($('fVolta')) $('fVolta').onclick = voltaTela;
  const mn = $('mudaNota'); if (mn) mn.onclick = () => abreNota(x);
  montaPerguntaFicha(x);
  const mp = $('meuProx'); if (mp) mp.onclick = async () => {
    const v = x.midia + '|' + x.id;
    try {
      await B.gravarConfig('proximo:' + eu, v); proximos[eu] = v;
      mp.setAttribute('aria-pressed', 'true'); mp.style.color = ''; mp.textContent = '⭐ É o seu próximo na TV';
      toast('Pronto: ' + x.titulo + ' é o seu próximo na TV.');
      if (aba === 'lista') desenhaLista();
    } catch (e) { toast('Não consegui salvar agora. Tente de novo.'); }
  };
  $('sheet').querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    const a = b.dataset.a, naFrente = fila[0] && chave(fila[0]) === chave(x) && aba === 'descobrir';
    // Aberta pela noite de filme: marca e volta para a votação (Já vi e Sem interesse contam como "Passo").
    if (pilhaTelas.some(v => v.noite)) { fecha(); agir(x, a, false, false); abreNoite(); return; }
    fecha();
    if (naFrente) agir(x, a); else { agir(x, a, false); }
  });
  carregaDetalhes(x);
  preencheExt(x, true);
}
// "Perguntar" na ficha: perguntas sobre o filme ou a série, com a resposta ali mesmo.
const ICO_MIC = '<svg class="icoia" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
// "Perguntar" na ficha: o mesmo assistente da busca, com a mesma conversa (continua dela) e o
// microfone do modo ao vivo. As perguntas sem nome falam deste título.
function montaPerguntaFicha(x) {
  const box = $('fIA'); if (!box) return;
  if (!IA_CHAVE) { box.hidden = true; return; }
  box.hidden = false;
  const sobre = [x.orig && x.orig !== x.titulo ? `${x.titulo} (${x.orig})` : x.titulo, tipo(x), x.ano ? 'de ' + x.ano : ''].filter(Boolean).join(', ');
  iaFoco = { k: chave(x), sobre };
  // Só a barra para escrever e o microfone; a conversa aparece embaixo quando perguntam.
  box.innerHTML = `<form id="fIAf" class="busca fichaBusca">${ICO_IA}<input id="fIAq" type="text" enterkeyhint="send" autocomplete="off" placeholder="Pergunte ao Pipoca sobre ${x.midia === 'tv' ? 'esta série' : 'este filme'}" aria-label="Pergunta sobre ${esc(x.titulo)}"><button class="perguntar mic" id="fIAmic" type="button" aria-label="Conversar ao vivo com o Pipoca" title="Ao vivo">${ICO_MIC}</button></form>`;
  const ativa = () => {
    if ($('fIAr')) return;
    box.insertAdjacentHTML('beforeend', '<div id="fIAr" class="ia fichaConversa"></div>');
    $('fIAr').addEventListener('click', iaClique);
  };
  $('fIAf').onsubmit = e => { e.preventDefault(); if (!$('fIAq').value.trim()) return; ativa(); perguntarNaBusca($('fIAq').value, true); };
  $('fIAmic').onclick = () => { ativa(); abreAoVivo(); };
  // A conversa ao vivo que já estava aberta continua aparecendo aqui.
  if (aoVivo) { ativa(); desenhaIA(); }
}
async function carregaDetalhes(x) {
  const k = chave(x);
  try {
    const d = await tmdb(`/${x.midia}/${x.id}`, { append_to_response: 'credits,videos,external_ids', include_video_language: 'en,null' });
    const imdb = d.imdb_id || d.external_ids?.imdb_id;
    if (imdb && $('fNuvio')) $('fNuvio').href = linkTocar(x.midia, imdb);
    if (imdb && $('fNuvioWeb')) $('fNuvioWeb').href = linkNuvio(x.midia, imdb);
    if ($('fundo').hidden || !$('fSin')) return;
    const n = norm(d, x.midia);
    if (!x.fundo && n.fundo) { x.fundo = n.fundo; $('fCapa').firstElementChild.outerHTML = capaHTML(x, 'w500', true); }
    if (!x.orig) x.orig = n.orig;
    if (!x.nota) x.nota = n.nota;
    const partesMeta = [x.ano, duracao(d), tipo(x), nota10(x.nota)].filter(Boolean).map(v => esc(String(v)));
    const bandeiras = bandeirasHTML(d);
    if (bandeiras) partesMeta.splice(x.ano ? 1 : 0, 0, bandeiras);
    $('fMeta').innerHTML = partesMeta.join(' · ');
    $('fOrig').textContent = x.orig && x.orig !== x.titulo ? 'Título original: ' + x.orig : '';
    $('fTags').innerHTML = (d.genres || []).map(g => `<span>${esc(g.name)}</span>`).join('');
    const sin = d.overview;
    if (!$('fSin')) return;
    $('fSin').textContent = sin || 'Sem sinopse no TMDB.';
    x.sinopse = sin || '';
    const dir = x.midia === 'movie' ? (d.credits?.crew || []).filter(c => c.job === 'Director') : (d.created_by || []);
    const elenco = (d.credits?.cast || []).slice(0, 12);
    $('fMais').innerHTML = (dir.length ? `<h4>${x.midia === 'movie' ? 'Direção' : 'Criação'}</h4><p class="pessoas">${dir.map(c => `<button class="pessoa-l" data-pessoa="${+c.id}" data-papel="${x.midia === 'movie' ? 'dir' : 'cria'}">${esc(c.name)}</button>`).join('<span>, </span>')}</p>` : '')
      + (elenco.length ? `<h4>${tem(x, 16) ? 'Vozes' : 'Elenco'}</h4><div class="elenco">${elenco.map(c => {
        const f = img(c.profile_path, 'w185');
        const ini = esc(String(c.name || '').split(' ').map(s => s[0]).slice(0, 2).join(''));
        return `<button class="ator" data-pessoa="${+c.id}" data-papel="ator"><span class="ft">${f ? `<img src="${f}" alt="" loading="lazy">` : ini}</span>${esc(c.name)}<small>${esc(c.character || '')}</small></button>`;
      }).join('')}</div>` : '');
    const vids = (d.videos?.results || []).filter(v => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key) && (v.type === 'Trailer' || v.type === 'Teaser'));
    vids.sort((a, b) => (a.iso_639_1 === 'en' ? 0 : 1) - (b.iso_639_1 === 'en' ? 0 : 1) || (a.type === 'Trailer' ? 0 : 1) - (b.type === 'Trailer' ? 0 : 1));
    if (vids[0] && $('fTrailer')) $('fTrailer').href = 'https://www.youtube.com/watch?v=' + vids[0].key;
    $('fMais').querySelectorAll('[data-pessoa]').forEach(b => b.onclick = () => abrePessoa(+b.dataset.pessoa, b.dataset.papel === 'ator' ? (b.childNodes[1]?.textContent || b.textContent) : b.textContent, b.dataset.papel));
    if (x.midia === 'tv') episodiosFicha(x, d, imdb).catch(() => {});
    else if (imdb && (!IOS || usaPlayer())) continuarFilme(imdb);
    semelhantesFicha(x).catch(() => {});
  } catch (e) {
    if (chave(x) === k && $('fSin') && !x.sinopse) $('fSin').textContent = 'Não consegui carregar os detalhes agora.';
  }
}
// ---------- Na ficha: episódios, continuar, semelhantes e filmes do diretor
// Série: temporadas e episódios do TMDB, com o que já foi visto (ou está pela metade) na conta
// do Nuvio. Cada episódio é um Play direto no Nuvio; o botão principal continua de onde parou.
async function episodiosFicha(x, d, imdb) {
  const box = $('fEps'); if (!box) return;
  const temps = (d.seasons || []).filter(t => t.season_number > 0 && t.episode_count > 0);
  if (!temps.length) return;
  let linhas = [];
  if (imdb) { try { linhas = (await linhasNuvio()).filter(l => String(l.content_id) === imdb && l.season != null); } catch (_) {} }
  if (!$('fEps') || chave(fichaAtual || {}) !== chave(x)) return;
  const prog = new Map(linhas.map(l => [`${+l.season}:${+l.episode}`, l]));
  const fracDe = l => l && Number(l.duration) > 0 ? Math.min(1, Number(l.position) / Number(l.duration)) : 0;
  const ult = linhas.slice().sort((a, b) => Number(b.last_watched) - Number(a.last_watched))[0];
  let alvo = null;
  if (ult) {
    alvo = fracDe(ult) < 0.9
      ? { t: +ult.season, e: +ult.episode, pos: Number(ult.position) || 0 }
      : { t: +ult.season, e: +ult.episode + 1, prox: true };
    const ts = temps.find(t => t.season_number === alvo.t);
    if (alvo.prox && ts && alvo.e > ts.episode_count) {
      const nt = temps.find(t => t.season_number > alvo.t);
      alvo = nt ? { t: nt.season_number, e: 1, prox: true } : null;
    }
  }
  const principal = alvo || { t: temps[0].season_number, e: 1 };
  if (imdb && (!IOS || usaPlayer()) && $('fNuvio')) {
    $('fNuvio').href = linkTocar('tv', imdb, principal.t, principal.e, principal.pos || 0);
    $('fNuvio').innerHTML = PLAY + (alvo && !alvo.prox ? 'Continuar ' : 'Assistir ') + sxe(principal.t, principal.e);
  }
  if (imdb && $('fNuvioWeb')) $('fNuvioWeb').href = linkNuvio('tv', imdb, principal.t, principal.e, principal.pos || 0);
  let mostrando = principal.t;
  const desenha = async tn => {
    mostrando = tn;
    box.innerHTML = `<h4>Episódios</h4><div class="fil temps">${temps.map(t => `<button class="chip" data-t="${t.season_number}" aria-pressed="${t.season_number === tn}">Temporada ${t.season_number}</button>`).join('')}</div><div class="eps"><p class="sub">Carregando…</p></div>`;
    box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => desenha(+b.dataset.t));
    const temp = await nuvioTemporada(x.id, tn);
    if (!$('fEps') || mostrando !== tn || chave(fichaAtual || {}) !== chave(x)) return;
    const hoje = new Date().toISOString().slice(0, 10);
    const eps = temp?.episodes || [];
    box.querySelector('.eps').innerHTML = eps.length ? eps.map(ep => {
      const p = prog.get(`${tn}:${ep.episode_number}`), fr = fracDe(p), visto = fr >= 0.9;
      const futuro = !ep.air_date || ep.air_date > hoje;
      const ehAlvo = alvo && alvo.t === tn && alvo.e === ep.episode_number;
      const foto = img(ep.still_path, 'w300');
      const info = futuro ? (ep.air_date ? 'Estreia ' + ep.air_date.slice(8, 10) + '/' + ep.air_date.slice(5, 7) : 'Sem data')
        : [ehAlvo ? (alvo.prox ? 'Próximo' : 'Continuar') : '', ep.runtime ? ep.runtime + ' min' : ''].filter(Boolean).join(' · ');
      const corpo = `<span class="epi">${foto ? `<img src="${foto}" alt="" loading="lazy">` : ''}${fr > 0 && !visto ? `<i style="width:${Math.max(4, Math.round(fr * 100))}%"></i>` : ''}${visto ? '<em aria-label="visto">✓</em>' : ''}</span><span class="ept"><b>${ep.episode_number}. ${esc(ep.name || '')}</b><small>${esc(info)}</small></span>`;
      if (futuro || !imdb) return `<div class="ep fut">${corpo}</div>`;
      const href = linkTocar('tv', imdb, tn, ep.episode_number, fr > 0 && !visto ? Number(p.position) : 0, { ...infoFicha(), ep: ep.name || '' });
      return `<a class="ep${ehAlvo ? ' alvo' : ''}" href="${esc(href)}">${corpo}</a>`;
    }).join('') : '<p class="sub">Sem episódios no TMDB.</p>';
  };
  await desenha(mostrando);
}
// Filme pela metade na conta: o Play continua de onde parou.
async function continuarFilme(imdb) {
  let l = null;
  try { l = (await linhasNuvio()).find(r => String(r.content_id) === imdb && r.season == null); } catch (_) {}
  const pos = Number(l?.position) || 0, dur = Number(l?.duration) || 0;
  if (!l || !pos || (dur && pos / dur >= 0.92) || !$('fNuvio')) return;
  $('fNuvio').href = linkTocar('movie', imdb, null, null, pos);
  const falta = dur ? Math.round((dur - pos) / 60000) : 0;
  $('fNuvio').innerHTML = PLAY + 'Continuar' + (falta ? ` (faltam ${falta >= 60 ? Math.floor(falta / 60) + 'h' + String(falta % 60).padStart(2, '0') : falta + ' min'})` : '');
}
async function semelhantesFicha(x) {
  const lista = async caminho => ((await tmdb(caminho).catch(() => null))?.results || []).map(i => norm(i, x.midia)).filter(Boolean);
  let it = await lista(`/${x.midia}/${x.id}/recommendations`);
  if (it.length < 6) it = it.concat(await lista(`/${x.midia}/${x.id}/similar`));
  const ja = new Set();
  it = it.filter(i => i.poster && i.id !== x.id && !ja.has(i.id) && ja.add(i.id)).slice(0, 15);
  if (!it.length || !$('fSemelhantes') || chave(fichaAtual || {}) !== chave(x)) return;
  $('fSemelhantes').innerHTML = `<h4>Títulos semelhantes</h4><div class="fil">${it.map((i, n) => `<button class="pc" data-sem="${n}"><span class="th">${capaHTML(i, 'w185')}</span><b>${esc(i.titulo)}</b><small>${[i.ano, tipo(i)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')}</div>`;
  $('fSemelhantes').querySelectorAll('[data-sem]').forEach(b => b.onclick = () => abreFicha({ ...it[+b.dataset.sem] }));
}
// Toque no nome do diretor (ou de quem criou a série): a lista de trabalhos dele.
async function abrePessoa(id, nomePessoa, papel, voltando = false) {
  empilha({ pessoa: { id, nome: nomePessoa, papel } }, voltando);
  fichaAtual = null;
  abre(`<div class="box pessoa-box" style="position:relative">${BOTAO_VOLTA().replace('fechar volta', 'fechar volta solta')}<h3>${esc(nomePessoa)}</h3><p>${papel === 'ator' ? 'Filmes e séries em que atuou' : papel === 'dir' ? 'Filmes e séries que dirigiu' : 'Séries e filmes que criou ou dirigiu'}</p><div class="grade" id="pGrade"><p class="sub">Carregando…</p></div><div class="lin"><button id="pFecha">Fechar</button></div></div>`);
  if ($('fVolta')) $('fVolta').onclick = voltaTela;
  $('pFecha').onclick = fecha;
  let c = null;
  try { c = await tmdb(`/person/${id}/combined_credits`); } catch (_) {}
  if (!$('pGrade') || telaAtual?.pessoa?.id !== id) return;
  const funcoes = papel === 'dir' ? ['Director'] : ['Creator', 'Director'];
  const ja = new Set();
  // Atuação: sem programas de entrevista, jornal e reality, nem aparições como ele mesmo
  const SEM = [10763, 10764, 10767];
  const lista = papel === 'ator'
    ? (c?.cast || []).filter(k => !(k.genre_ids || []).some(g => SEM.includes(g)) && !/\b(self|himself|herself|themselves)\b/i.test(k.character || ''))
    : (c?.crew || []).filter(k => funcoes.includes(k.job));
  const it = lista
    .map(k => norm(k, k.media_type)).filter(i => i && !ja.has(chave(i)) && ja.add(chave(i)))
    .sort((a, b) => (b.ano || 0) - (a.ano || 0));
  $('pGrade').innerHTML = it.length ? it.map((i, n) => `<button class="pc" data-tr="${n}"><span class="th">${capaHTML(i, 'w185')}</span><b>${esc(i.titulo)}</b><small>${[i.ano, tipo(i)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')
    : '<p class="sub">Não achei os trabalhos no TMDB.</p>';
  $('pGrade').querySelectorAll('[data-tr]').forEach(b => b.onclick = () => abreFicha({ ...it[+b.dataset.tr] }));
}

async function mudaRever(x, quer) {
  const k = kx(x), antes = new Set(rever[eu] || []);
  const novo = new Set(antes); quer ? novo.add(k) : novo.delete(k);
  rever[eu] = novo;
  try { await B.gravarRever(eu, novo); }
  catch (e) { rever[eu] = antes; toast('Não consegui salvar agora. Tente de novo.'); }
  if (aba !== 'descobrir') desenhaAba();
}
const ICO_REVER = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg>';
function abreNota(x) {
  const atual = minha(x)?.nota || 0;
  abre(`<div class="box"><h3>${esc(x.titulo)}</h3><p>Que nota você dá, ${esc(nome(eu))}?</p>
    <div class="estrelas" id="estr">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}" class="${n <= atual ? 'on' : ''}" aria-label="${n} de 5"><svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.2l-5.9 3.3 1.3-6.6L2.5 9.3l6.6-.8z"/></svg></button>`).join('')}</div>
    <button class="rever" id="bRever" aria-pressed="${!!rever[eu]?.has(kx(x))}">${ICO_REVER}<span>Veria de novo</span></button>
    <p class="dica">Quando todo mundo da casa marcar o mesmo, ele vai para "Pra rever juntos".</p>
    <div class="lin"><button id="semNota">${atual ? 'Pronto' : 'Sem nota'}</button></div></div>`);
  $('estr').querySelectorAll('button').forEach(b => b.onclick = () => {
    const n = +b.dataset.n, row = minha(x);
    if (row) { row.nota = n; row.atualizado = new Date().toISOString(); B.gravar({ ...row }).catch(falhou); }
    $('estr').querySelectorAll('button').forEach(o => o.classList.toggle('on', +o.dataset.n <= n));
    $('semNota').textContent = 'Pronto';
  });
  $('bRever').onclick = () => {
    const quer = $('bRever').getAttribute('aria-pressed') !== 'true';
    $('bRever').setAttribute('aria-pressed', String(quer));
    mudaRever(x, quer);
  };
  $('semNota').onclick = () => { fecha(); desenhaAba(); };
}
// ---------- Modo visita: convites com prazo (a visita entra pelo link ou pelo QR, sem a conta da casa)
const quando = iso => {
  const d = new Date(iso), hoje = new Date(), amanha = new Date(Date.now() + 864e5);
  const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === hoje.toDateString()) return 'hoje, ' + h;
  if (d.toDateString() === amanha.toDateString()) return 'amanhã, ' + h;
  return d.toLocaleDateString('pt-BR', { weekday: 'long' }) + ', ' + h;
};
const linkVisita = codigo => new URL('visita/?c=' + codigo, location.origin + location.pathname.replace(/[^/]*$/, '')).href;
function listaVisitasHTML() {
  if (!visitasAtivas.length) return '<p style="opacity:.75">Nenhuma visita agora.</p>';
  return visitasAtivas.map(v => {
    const gente = (v.pessoas || []).map(p => p.nome).filter(Boolean);
    return `<div class="perf visitaLinha"><span class="av" style="background:#8d7f86">${esc(((v.nome || gente[0] || 'V')[0] || 'V').toUpperCase())}</span><div style="flex:1;min-width:0"><b>${esc(v.nome || (gente.length ? gente.join(', ') : 'Convite'))}</b><small style="display:block;opacity:.75">Até ${esc(quando(v.expira))} · ${gente.length} de ${v.max_pessoas >= 50 ? '∞' : v.max_pessoas} entraram</small></div><button class="chip" data-vmostra="${esc(v.codigo)}">Convite</button><button class="chip" data-vfim="${esc(v.codigo)}">Encerrar</button></div>`;
  }).join('');
}
function ligaListaVisitas() {
  $('sheet').querySelectorAll('[data-vmostra]').forEach(b => b.onclick = () => { const v = visitasAtivas.find(x => x.codigo === b.dataset.vmostra); if (v) abreConvite(v); });
  $('sheet').querySelectorAll('[data-vfim]').forEach(b => b.onclick = async () => {
    try { await B.encerrarVisita(b.dataset.vfim); } catch (e) { toast('Não consegui encerrar agora. Tente de novo.'); return; }
    visitasAtivas = visitasAtivas.filter(v => v.codigo !== b.dataset.vfim);
    $('listaVisitas').innerHTML = listaVisitasHTML(); ligaListaVisitas();
    toast('Visita encerrada: o link parou de funcionar.');
  });
}
// As fontes (add-ons do Nuvio deste aparelho) vão para o banco da casa, para a visita dar play.
async function publicaFontesVisita(forcar = false) {
  if (DEMO) return false;
  if (!forcar && (!visitasAtivas.length || Date.now() - (LS.get('pipoca.visita.fontesEm', 0) || 0) < 864e5)) return false;
  try {
    const conta = await import('./player/conta.js');
    if (!(await conta.token())) return false;
    const fontes = await conta.addons();
    if (!fontes.length) return false;
    await B.gravarConfig('visita:addons', JSON.stringify(fontes));
    LS.set('pipoca.visita.fontesEm', Date.now());
    return true;
  } catch (e) { return false; }
}
const codigoVisita = () => {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789', n = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(n, b => letras[b % letras.length]).join('');
};
function prazoVisita(op, data) {
  const d = new Date();
  if (op === '2h') return new Date(Date.now() + 2 * 3600e3);
  if (op === 'noite') { d.setHours(23, 59, 0, 0); return d - Date.now() < 3600e3 ? new Date(Date.now() + 3 * 3600e3) : d; }
  if (op === 'fds') { const falta = (7 - d.getDay()) % 7; d.setDate(d.getDate() + falta); d.setHours(23, 59, 0, 0); return d - Date.now() < 3600e3 ? new Date(Date.now() + 3 * 3600e3) : d; }
  const e = new Date(data); return isNaN(e) ? null : e;
}
function abreNovaVisita() {
  const prazos = [['2h', '2 horas'], ['noite', 'Até meia-noite'], ['fds', 'Fim de semana'], ['outro', 'Escolher…']];
  const vagas = [['1', '1'], ['4', 'Até 4'], ['50', 'Sem limite']];
  const pode = [['play', 'Buscar e dar play'], ['votar', 'Votar na noite de filme'], ['perguntar', 'Perguntar ao Pipoca']];
  abre(`<div class="box" style="text-align:left"><h3>Nova visita</h3>
    <p style="margin-bottom:6px">Nome (opcional)</p><div class="perf"><input id="vNome" maxlength="30" placeholder="Ex.: Ana, ou Galera do sábado" aria-label="Nome do convite"></div>
    <p style="margin:14px 0 6px">Vale por</p><div class="lin" style="justify-content:flex-start" id="vPrazo">${prazos.map(([v, t], i) => `<button class="chip" data-v="${v}" aria-pressed="${i === 1}">${t}</button>`).join('')}</div>
    <div class="perf" id="vData" hidden><input type="datetime-local" id="vQuando" aria-label="Vale até"></div>
    <p style="margin:14px 0 6px">Quantas pessoas podem entrar</p><div class="lin" style="justify-content:flex-start" id="vVagas">${vagas.map(([v, t], i) => `<button class="chip" data-v="${v}" aria-pressed="${i === 1}">${t}</button>`).join('')}</div>
    <p style="margin:14px 0 6px">A visita pode</p>${pode.map(([v, t]) => `<label class="perf visitaPode"><span style="flex:1">${t}</span><input type="checkbox" data-pode="${v}" checked></label>`).join('')}
    <p class="erro" id="vErro" role="status"></p>
    <div class="lin"><button id="vCancela">Cancelar</button><button class="forte" id="vCria">Criar convite</button></div></div>`);
  const escolhe = id => $(id).querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
    $(id).querySelectorAll('[data-v]').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    if (id === 'vPrazo') $('vData').hidden = b.dataset.v !== 'outro';
  });
  escolhe('vPrazo'); escolhe('vVagas');
  $('vCancela').onclick = abrePerfis;
  $('vCria').onclick = async () => {
    const op = $('vPrazo').querySelector('[aria-pressed="true"]').dataset.v;
    const expira = prazoVisita(op, $('vQuando').value);
    if (!expira || expira - Date.now() < 15 * 60e3) { $('vErro').textContent = 'Escolha um horário pelo menos 15 minutos pra frente.'; return; }
    if (expira - Date.now() > 14 * 864e5) { $('vErro').textContent = 'O convite pode valer no máximo 14 dias.'; return; }
    const podeV = {}; $('sheet').querySelectorAll('[data-pode]').forEach(c => { podeV[c.dataset.pode] = c.checked; });
    podeV.buscar = true;
    const row = { codigo: codigoVisita(), nome: $('vNome').value.trim().slice(0, 30), expira: expira.toISOString(),
      max_pessoas: +$('vVagas').querySelector('[aria-pressed="true"]').dataset.v, pode: podeV };
    $('vCria').disabled = true; $('vErro').textContent = 'Criando…';
    try { await B.criarVisita(row); }
    catch (e) {
      $('vCria').disabled = false;
      $('vErro').textContent = /visitas|relation|schema/i.test(String(e?.message || e)) ? 'O modo visita ainda não foi ativado no banco da casa (falta rodar o visitas.sql no Supabase).' : 'Não consegui criar agora. Confira a internet e tente de novo.';
      return;
    }
    let semPlay = false;
    if (podeV.play && !(await publicaFontesVisita(true)) && !DEMO && !(await B.lerConfig('visita:addons').catch(() => null))) semPlay = true;
    LS.set('pipoca.visita.usou', 1);
    await carregaVisitas();
    abreConvite(visitasAtivas.find(v => v.codigo === row.codigo) || { ...row, pessoas: [] }, semPlay);
  };
}
function qrSVG(texto) {
  if (!window.qrcode) return '';
  const q = qrcode(0, 'M'); q.addData(texto); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
function abreConvite(v, semPlay = false) {
  const link = linkVisita(v.codigo);
  const msg = `${nome(eu)} te convidou pro Pipoca da casa (vale até ${quando(v.expira)}). Entra aqui: ${link}`;
  abre(`<div class="box" style="text-align:left"><h3>Convite pronto</h3>
    <div class="convite"><div class="qr">${qrSVG(link)}</div><div><b>Pipoca da casa</b><small>${esc(v.nome ? v.nome + ' · ' : '')}até ${esc(quando(v.expira))}</small><small>${v.max_pessoas >= 50 ? 'Sem limite de pessoas' : v.max_pessoas === 1 ? '1 pessoa' : 'Até ' + v.max_pessoas + ' pessoas'}</small></div></div>
    ${semPlay ? '<p class="erro">Neste aparelho o Nuvio não está conectado, então a visita ainda não consegue dar play. Abra o Pipoca Player uma vez aqui e toque em Convite de novo.</p>' : ''}
    <p style="margin:14px 0 8px">Mandar por</p>
    <div class="lin mandar"><a class="chip" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp</a><a class="chip" href="sms:&body=${encodeURIComponent(msg)}">Mensagens</a><button class="chip" id="cCopia">Copiar link</button>${navigator.share ? '<button class="chip" id="cMais">Mais…</button>' : ''}</div>
    <div class="lin"><button id="cTV">${ICO_TV}<span>Mostrar o QR na TV</span></button><button class="forte" id="cOk">Pronto</button></div></div>`);
  $('cCopia').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado.'); } catch (e) { toast(link); } };
  if ($('cMais')) $('cMais').onclick = () => navigator.share({ title: 'Pipoca da casa', text: msg }).catch(() => {});
  $('cTV').onclick = async () => {
    try { await B.gravarConfig('tv:convite', JSON.stringify({ codigo: v.codigo, link, expira: v.expira, ate: new Date(Date.now() + 10 * 60e3).toISOString() })); toast('O QR aparece na TV por 10 minutos.'); }
    catch (e) { toast('Não consegui mandar pra TV agora.'); }
  };
  $('cOk').onclick = abrePerfis;
}
function abrePerfis() {
  abre(`<div class="box" style="text-align:left"><h3>Quem está escolhendo?</h3><p>Cada pessoa tem a própria lista e as próprias notas. Toque no nome para mudar, ou na bolinha para pôr uma foto.</p>
    ${perfis.map(p => `<div class="perf"><label class="poefoto" aria-label="Trocar a foto de ${esc(p.nome)}">${av(p.id)}<input type="file" accept="image/*" data-foto="${esc(p.id)}" hidden></label><input id="nome-${esc(p.id)}" data-id="${esc(p.id)}" value="${esc(p.nome)}" maxlength="20" aria-label="Nome do perfil"><button data-p="${esc(p.id)}" aria-pressed="${eu === p.id}">${eu === p.id ? 'Sou eu' : 'Escolher'}</button></div>`).join('')}
    <h3 style="font-size:24px;margin-top:20px">Assistindo junto agora?</h3><p>Marque quem está no sofá: some o que alguém já viu e as sugestões misturam o gosto de vocês.</p>
    <div class="lin" style="justify-content:flex-start">${perfis.filter(p => p.id !== eu).map(p => `<button class="chip" data-j="${esc(p.id)}" aria-pressed="${junto.includes(p.id)}">${esc(p.nome)}</button>`).join('')}</div>
    <h3 style="font-size:24px;margin-top:20px">Notas do IMDb e do Rotten Tomatoes</h3>
    ${MDB ? '<p>Ligado. As etiquetas aparecem nos cartazes e na ficha.</p>' : `<p>Cole a chave do MDBList (mdblist.com, Preferences, API Access). Basta uma vez para a casa toda.</p>
    <div class="perf"><input id="chaveMdb" type="password" autocomplete="off" spellcheck="false" aria-label="Chave do MDBList" placeholder="Chave do MDBList"><button id="salvaMdb">Salvar</button></div><p class="erro" id="erroMdb" role="status"></p>`}
    <h3 style="font-size:24px;margin-top:20px">Pedir ao Gemini (na TV)</h3>
    ${IA_OK ? '<p>Ligado. Toque em Perguntar (aqui no topo ou na TV) e peça, tipo “um suspense curto que a Carol ainda não viu”.</p>' : `<p>Cole uma chave da API do Gemini (aistudio.google.com, API Keys). Basta uma vez para a casa toda.</p>
    <div class="perf"><input id="chaveIA" type="password" autocomplete="off" spellcheck="false" aria-label="Chave da API do Gemini" placeholder="Chave da API do Gemini"><button id="salvaIA">Salvar</button></div><p class="erro" id="erroIA" role="status"></p>`}
    <h3 style="font-size:24px;margin-top:20px">Visitas</h3><p>Um convite com prazo para alguém usar o Pipoca da casa no próprio celular: buscar, dar play, votar na noite de filme e perguntar ao Pipoca. Listas, notas e ajustes ficam de fora.</p>
    <div id="listaVisitas">${listaVisitasHTML()}</div>
    <div class="lin" style="justify-content:flex-start"><button class="chip" id="bNovaVisita">＋ Nova visita</button></div>
    <h3 style="font-size:24px;margin-top:20px">Tema</h3><p>A cor de destaque deste aparelho. O fundo e os textos acompanham.</p>
    <div class="temas">${(window.PipocaTema ? PipocaTema.lista : []).map(t => `<button class="tema" data-tema="${t.id}" aria-pressed="${PipocaTema.atual() === t.id}"><span style="background:${t.quero}"></span>${t.nome}</button>`).join('')}</div>
    <div class="lin" style="margin-top:16px"><button id="bImdb">Importar do IMDb</button>${DEMO ? '' : '<button id="bSair">Sair da conta da casa</button>'}<button class="forte" id="okPerf">Pronto</button></div></div>`);
  $('bImdb').onclick = abreImdb;
  $('bNovaVisita').onclick = abreNovaVisita;
  ligaListaVisitas();
  carregaVisitas().then(() => { if ($('listaVisitas')) { $('listaVisitas').innerHTML = listaVisitasHTML(); ligaListaVisitas(); } });
  $('sheet').querySelectorAll('[data-tema]').forEach(b => b.onclick = () => {
    PipocaTema.escolher(b.dataset.tema);
    $('sheet').querySelectorAll('[data-tema]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  const sc = $('salvaIA');
  if (sc) sc.onclick = async () => {
    const v = $('chaveIA').value.trim(); if (!v) return;
    $('erroIA').textContent = 'Testando…';
    try {
      // Só pergunta quais modelos a chave enxerga: não gasta nada
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': v } });
      if (!r.ok) { $('erroIA').textContent = r.status === 400 || r.status === 401 || r.status === 403 ? 'O Gemini não aceitou essa chave. Se ela é antiga, crie uma nova no AI Studio.' : 'Não consegui testar agora (' + r.status + ').'; return; }
      await B.gravarConfig('gemini_key', v); IA_OK = true; IA_CHAVE = v; iaModelos = null;
      toast('Pedidos ao Gemini ligados na TV.'); abrePerfis();
    } catch (e) { $('erroIA').textContent = 'Não consegui testar agora. Confira a internet.'; }
  };
  const sm = $('salvaMdb');
  if (sm) sm.onclick = async () => {
    const v = $('chaveMdb').value.trim(); if (!v) return;
    $('erroMdb').textContent = 'Testando…';
    try {
      const r = await fetch('https://api.mdblist.com/tmdb/movie/157336?apikey=' + encodeURIComponent(v));
      if (!r.ok) { $('erroMdb').textContent = r.status === 401 || r.status === 403 ? 'O MDBList não aceitou essa chave.' : 'Não consegui testar agora.'; return; }
      await B.gravarConfig('mdblist_key', v); MDB = v; mdbParado = false;
      toast('Notas do IMDb e do Rotten Tomatoes ligadas.'); abrePerfis(); assinatura = ''; desenhaDeck();
    } catch (e) { $('erroMdb').textContent = 'Não consegui testar agora. Confira a internet.'; }
  };
  $('sheet').querySelectorAll('[data-foto]').forEach(i => i.addEventListener('change', async () => {
    const f = i.files[0], p = perfis.find(y => y.id === i.dataset.foto); if (!f || !p) return;
    try {
      const foto = await prepararFoto(f);
      await B.salvarFoto(p.id, foto); p.foto = foto;
      desenhaQuem(); abrePerfis(); toast('Foto salva.');
    } catch (e) { toast('Não consegui usar essa foto. Tente outra.'); }
  }));
  $('sheet').querySelectorAll('.perf input').forEach(i => i.addEventListener('change', () => {
    const p = perfis.find(y => y.id === i.dataset.id), v = i.value.trim().slice(0, 20);
    if (!p || !v || v === p.nome) return;
    p.nome = v; desenhaQuem(); B.renomear(p.id, v).catch(falhou);
  }));
  $('sheet').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { trocaPerfil(b.dataset.p); fecha(); });
  const juntoAntes = junto.join();
  $('sheet').querySelectorAll('[data-j]').forEach(b => b.onclick = () => {
    const id = b.dataset.j; junto = junto.includes(id) ? junto.filter(x => x !== id) : junto.concat(id);
    LS.set('pipoca.junto', junto); b.setAttribute('aria-pressed', junto.includes(id)); desenhaQuem();
  });
  $('okPerf').onclick = () => { fecha(); if (junto.join() !== juntoAntes) reiniciaFila(); desenhaAba(); };
  const s = $('bSair'); if (s) s.onclick = async () => { fecha(); await B.sair(); location.reload(); };
}
$('quem').onclick = abrePerfis;
function trocaPerfil(id) { eu = id; LS.set('pipoca.eu', id); iaVez++; iaPerguntando = false; iaFoco = null; iaChat = lerConversa(); setTimeout(desenhaBusca, 0); nuvioNuvem = null; nuvioNuvemEm = 0; nuvioLinhas = null; buscaNuvioNuvem(); junto = junto.filter(x => x !== id); LS.set('pipoca.junto', junto); hist = []; desenhaQuem(); reiniciaFila(); desenhaAba(); ligaParaVoce(); }
function desenhaQuem() { const p = perfil(eu); $('quemAv').innerHTML = avDentro(p); $('quemAv').style.background = p.cor; $('quemNome').textContent = grupo().map(nome).join(' + '); }

// ---------- Filtros e abas
function desenhaFiltros() { $('filtros').innerHTML = FILTROS.map(([k, t]) => `<button class="chip" data-f="${k}" aria-pressed="${filtro === k}">${t}</button>`).join(''); }
$('filtros').addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b || b.dataset.f === filtro) return;
  filtro = b.dataset.f; LS.set('pipoca.filtro', filtro); desenhaFiltros(); reiniciaFila();
});
function desenhaGeneros() { $('generos').innerHTML = GENEROS.map(([k, t]) => `<button class="chip" data-g="${k}" aria-pressed="${genero === k}">${t}</button>`).join(''); }
$('generos').addEventListener('click', e => {
  const b = e.target.closest('[data-g]'); if (!b) return;
  const novo = b.dataset.g === genero ? '' : b.dataset.g;
  genero = novo; LS.set('pipoca.genero', genero); desenhaGeneros(); reiniciaFila();
});
const ABAS = ['descobrir', 'buscar', 'lista', 'casa'];
function vaiPara(t) {
  aba = t;
  ABAS.forEach(a => { $('v-' + a).hidden = a !== t; $('t-' + a).setAttribute('aria-pressed', a === t); });
  $('filtros').hidden = t !== 'descobrir';
  $('generos').hidden = t !== 'descobrir';
  desenhaAba();
}
ABAS.forEach(a => $('t-' + a).onclick = () => vaiPara(a));
function desenhaAba() { if (aba === 'descobrir') { assinatura = ''; desenhaDeck(); } else if (aba === 'buscar') desenhaBusca(); else if (aba === 'lista') desenhaLista(); else desenhaCasa(); }

// ---------- Buscar: o filme que alguém sugeriu
let buscaTexto = '', buscaRes = null, buscaVez = 0, buscaEstado = '', buscaPessoas = [];
const papelDe = dep => dep === 'Directing' ? 'dir' : dep === 'Writing' || dep === 'Creator' ? 'cria' : 'ator';
const PAPEL_NOME = { ator: 'Atuação', dir: 'Direção', cria: 'Criação' };
const linhaPessoa = (p, n) => {
  const f = img(p.foto, 'w185');
  const ini = esc(String(p.nome || '').split(' ').map(s => s[0]).slice(0, 2).join(''));
  return `<div class="row pessoa-busca" data-pb="${n}" role="button" tabindex="0"><span class="th ft">${f ? `<img src="${f}" alt="" loading="lazy">` : ini}</span>
    <span style="flex:1;min-width:0"><h3>${esc(p.nome)}</h3><p>${PAPEL_NOME[p.papel]} · ver os filmes e séries</p></span></div>`;
};
$('qBusca').addEventListener('input', () => {
  clearTimeout(busca.t); busca.t = setTimeout(busca, 380);
  // Uma frase (4 palavras ou mais) vai para o assistente quando a pessoa para de digitar.
  const v = $('qBusca').value.trim();
  clearTimeout(perguntarNaBusca.t);
  // Sem conversa ainda, uma frase ditada vai sozinha; com a conversa aberta, só no Enter ou no Perguntar
  // (para não mandar uma mensagem pela metade enquanto a pessoa digita).
  if (IA_CHAVE && !iaTemConversa() && palavras(v) >= 4) perguntarNaBusca.t = setTimeout(() => perguntarNaBusca(v), 1400);
});
$('qBusca').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault(); clearTimeout(busca.t); clearTimeout(perguntarNaBusca.t);
  const v = $('qBusca').value.trim();
  if (IA_CHAVE && (palavras(v) >= 4 || (iaTemConversa() && palavras(v) >= 2))) perguntarNaBusca(v); else busca();
  $('qBusca').blur();
});
async function busca() {
  const q = $('qBusca').value.trim();
  if (q === buscaTexto && (buscaRes || buscaEstado)) return;
  buscaTexto = q; const vez = ++buscaVez;
  if (q.length < 2) { buscaRes = null; buscaEstado = ''; desenhaBusca(); return; }
  buscaEstado = 'buscando'; desenhaBusca();
  try {
    const j = await tmdb('/search/multi', { query: q, include_adult: false });
    if (vez !== buscaVez) return;
    const achados = [], vistos1 = new Set();
    const poe = x => { if (x && x.titulo && !vistos1.has(chave(x))) { vistos1.add(chave(x)); achados.push(x); } };
    buscaPessoas = [];
    for (const r of j.results || []) {
      if (r.media_type === 'person') {
        if (buscaPessoas.length < 4) buscaPessoas.push({ id: r.id, nome: r.name, foto: r.profile_path, papel: papelDe(r.known_for_department) });
        (r.known_for || []).forEach(k => poe(norm(k)));
      } else poe(norm(r));
    }
    buscaRes = achados.slice(0, 24); buscaEstado = '';
  } catch (e) {
    if (vez !== buscaVez) return;
    buscaRes = null; buscaEstado = 'erro';
  }
  desenhaBusca();
}
const estadoMeu = r => !r ? '' : r.status === 'quero' ? 'Na sua lista' : r.status === 'visto' ? (r.nota ? 'Você deu ' + r.nota : 'Você já viu') : 'Sem interesse';
const linhaBusca = x => {
  const r = minha(x), sn = sinais(x);
  return `<div class="row" data-b="${esc(chave(x))}" role="button" tabindex="0"><span class="th">${capaHTML(x, 'w154')}</span>
    <span style="flex:1;min-width:0"><h3>${esc(x.titulo)}</h3><p>${[x.ano, tipo(x)].filter(Boolean).map(esc).join(' · ')}</p>
    ${x.orig && x.orig !== x.titulo ? `<p style="font-size:13px">${esc(x.orig)}</p>` : ''}
    ${sn.length ? `<p style="color:var(--quero);font-size:13px">${esc(sn.join(' · '))}</p>` : ''}</span>
    ${r ? `<span class="add" aria-pressed="true">${esc(estadoMeu(r))}</span>` : `<button class="add" data-q="${esc(chave(x))}">+ Quero ver</button>`}</div>`;
};
// Explorar no Buscar, sem digitar: os mesmos tipos e gêneros da aba dos cartões
let bxTipo = 'tudo', bxGen = '', bxPais = '', bxRes = null, bxVez = 0;
function desenhaExplorar() {
  const el = $('explorar'); if (!el) return;
  const ativo = bxTipo !== 'tudo' || bxGen || bxPais;
  const bandeira = bxPais ? `<img class="bandeira" src="bandeiras/${bxPais.toLowerCase()}.svg" width="20" height="15" alt="">` : '<span aria-hidden="true">🌎</span>';
  el.innerHTML = `<div class="chips">${FILTROS.map(([k, t]) => `<button class="chip" data-bxt="${k}" aria-pressed="${bxTipo === k}">${t}</button>`).join('')}<label class="chip pais" aria-pressed="${!!bxPais}">${bandeira}<select id="bxPais" aria-label="País de origem">${PAISES.map(([c, n], i) => `${i === 3 ? '<option disabled>──────────</option>' : ''}<option value="${c}"${c === bxPais ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="chips">${GENEROS.map(([k, t]) => `<button class="chip" data-bxg="${k}" aria-pressed="${bxGen === k}">${t}</button>`).join('')}</div>
    ${!ativo ? '' : bxRes === null ? '<p class="nada">Carregando…</p>' : !bxRes.length ? `<p class="nada">Não achei títulos com esse tipo${bxPais ? ', gênero e país' : ' e gênero'}. Tente outro.</p>`
      : `<div class="grade">${bxRes.map((x, n) => `<button class="pc" data-bx="${n}"><span class="th">${capaHTML(x, 'w185')}</span><b>${esc(x.titulo)}</b><small>${[x.ano, tipo(x)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')}</div>`}`;
}
async function explora() {
  const vez = ++bxVez;
  if (bxTipo === 'tudo' && !bxGen && !bxPais) { bxRes = null; desenhaBusca(); return; }
  bxRes = null; desenhaBusca();
  const fontes = fontesPara(bxTipo, bxGen, bxPais).filter(f => f.path.startsWith('/discover/') || !bxGen);
  const achados = [], ja = new Set(), G = bxGen && GENERO[bxGen];
  const ok = x => x && x.titulo && (x.poster || DEMO) && (PRED[bxTipo] || PRED.tudo)(x) && (!G || (G[x.midia] && x.generos.includes(Number(G[x.midia]))));
  for (const pag of [1, 2]) {
    const respostas = await Promise.all(fontes.map(f => tmdb(f.path, { ...f.params, page: pag }).then(j => [f, j]).catch(() => [f, null])));
    if (vez !== bxVez) return;
    for (const [f, j] of respostas) for (const r of (j?.results || [])) {
      const x = norm(r, f.midia);
      if (ok(x) && !ja.has(chave(x))) { ja.add(chave(x)); achados.push(x); }
    }
    if (achados.length >= 36) break;
  }
  bxRes = achados.slice(0, 48);
  desenhaBusca();
}
function desenhaBusca() {
  const res = $('resBusca'), pv = $('paraVoce');
  const comIA = desenhaIA();
  const procurando = buscaTexto.length >= 2 || comIA;
  const ex = $('explorar');
  if (ex) { ex.hidden = procurando; if (!procurando) desenhaExplorar(); }
  // A conversa com o assistente fica em cima; a busca por nome, se houver texto, embaixo.
  if (buscaTexto.length < 2) res.innerHTML = '';
  else if (buscaEstado === 'buscando' && !buscaRes) res.innerHTML = '<p class="nada">Procurando…</p>';
  else if (buscaEstado === 'erro') res.innerHTML = '<p class="nada">Não consegui buscar agora. Confira a internet.</p>';
  else if (buscaRes && !buscaRes.length) res.innerHTML = `<p class="nada">Não achei nada com “${esc(buscaTexto)}”. Tente o nome em inglês ou o original.</p>`;
  else if (buscaRes) res.innerHTML = buscaPessoas.map(linhaPessoa).join('') + buscaRes.map(linhaBusca).join('');
  const explorando = bxTipo !== 'tudo' || !!bxGen || !!bxPais;
  pv.hidden = procurando || explorando;
  if (!procurando && !explorando) desenhaParaVoce();
}
const achaBusca = k => (buscaRes || []).find(x => chave(x) === k);
$('explorar').addEventListener('click', e => {
  const t = e.target.closest('[data-bxt]'), g = e.target.closest('[data-bxg]'), c = e.target.closest('[data-bx]');
  if (t) { bxTipo = t.dataset.bxt; explora(); }
  else if (g) { bxGen = g.dataset.bxg === bxGen ? '' : g.dataset.bxg; explora(); }
  else if (c && bxRes && bxRes[+c.dataset.bx]) abreFicha({ ...bxRes[+c.dataset.bx] });
});
$('explorar').addEventListener('change', e => {
  if (e.target.id === 'bxPais') { bxPais = e.target.value; explora(); }
});
$('resBusca').addEventListener('click', e => {
  const pb = e.target.closest('[data-pb]');
  if (pb) { const p = buscaPessoas[+pb.dataset.pb]; if (p) abrePessoa(p.id, p.nome, p.papel); return; }
  const q = e.target.closest('[data-q]');
  if (q) { const x = achaBusca(q.dataset.q); if (x) { agir(x, 'quero', false); toast(x.titulo + ' foi para a sua lista.'); } return; }
  const b = e.target.closest('[data-b]'); if (!b) return;
  const x = achaBusca(b.dataset.b); if (x) abreFicha(x);
});
$('resBusca').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-b]')) e.target.click(); });

// ---------- Assistente: pedidos e perguntas ao Gemini, com o gosto e a memória da casa.
// O mesmo da Apple TV: lista ("10 filmes de guerra mais aclamados"), pergunta ("quem dirigiu?"),
// memória ("adoramos esse, queremos mais desse diretor") e ações ("põe na lista da Carol",
// "toca o primeiro", "continua o filme francês").
// A TV, no traço dos ícones da roda do player.
const ICO_TV = '<svg class="icotv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="12.5" rx="3"/><path d="M8.5 20.5h7M12 17v3.5"/><path d="M10 8.6v4.8l4-2.4z" fill="currentColor" stroke="none"/></svg>';
const ICO_IA = '<svg class="icoia" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 2.5l1.9 5.6 5.6 1.9-5.6 1.9L10 17.5l-1.9-5.6L2.5 10l5.6-1.9z"/><path d="M18.5 13.5l1 2.9 2.9 1-2.9 1-1 2.9-1-2.9-2.9-1 2.9-1z"/></svg>';
// A conversa da busca com o assistente: as últimas trocas vão junto a cada pergunta.
// A conversa com o assistente fica guardada no aparelho por 6 horas: continua na busca, na ficha,
// no player (Perguntar) e ao reabrir o Pipoca.
// Cada pessoa tem a sua conversa, que só ela vê: fica guardada com o nome de quem está usando.
const chaveConversa = () => 'pipoca.ia.chat' + (eu ? '.' + eu : '');
function lerConversa() {
  let g = LS.get(chaveConversa(), null);
  // A conversa de antes, sem dono, fica com quem estava usando o aparelho.
  if (!g && eu) { g = LS.get('pipoca.ia.chat', null); try { localStorage.removeItem('pipoca.ia.chat'); } catch (_) {} }
  return g && Date.now() - g.t < 6 * 3600e3 && Array.isArray(g.chat) ? g.chat : [];
}
let iaChat = lerConversa();
// Conversa aberta na ficha de um título: as perguntas sem nome falam dele.
let iaFoco = null;
function guardaConversa() {
  const chat = iaChat.filter(t => t.texto != null || t.vivo).slice(-40).map(t => ({ pergunta: t.pergunta || '', texto: t.texto ?? '', vivo: !!t.vivo,
    itens: (t.itens || []).slice(0, 60).map(s => ({ x: s.x, motivo: s.motivo || '' })), feitos: t.feitos || [] }));
  LS.set(chaveConversa(), { t: Date.now(), chat });
}
const IA_TROCAS = 12;
const historicoIA = () => iaChat.filter(t => t.texto != null && t.pergunta && t.texto).slice(-IA_TROCAS).flatMap(t => [
  { role: 'user', parts: [{ text: t.pergunta }] },
  { role: 'model', parts: [{ text: JSON.stringify({ texto: t.texto, titulos: t.itens.map(s => ({ titulo: s.x.titulo, ano: s.x.ano || null })) }) }] }
]);
const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const palavras = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;

// Os modelos do Gemini mudam de nome todo mês (os velhos são desligados): a lista vem da própria
// API, a Flash estável mais nova primeiro, e os apelidos "latest" de reserva.
let iaModelos = null, iaErro = '';
async function modelosIA() {
  if (iaModelos) return iaModelos;
  let nomes = [];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': IA_CHAVE } });
    if (r.ok) nomes = ((await r.json()).models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
  } catch (e) {}
  const versao = n => Number((/^gemini-(\d+(?:\.\d+)?)/.exec(n) || [])[1]) || 0;
  const estaveis = nomes.filter(n => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n)).sort((a, b) => versao(b) - versao(a));
  const cheios = estaveis.filter(n => !n.endsWith('-lite')), leves = estaveis.filter(n => n.endsWith('-lite'));
  const principal = cheios[0] || 'gemini-flash-latest';
  // Primeiro a Flash mais nova (com pesquisa no Google e sem); depois modelos diferentes, para o caso de
  // aquela estar sobrecarregada: a Lite mais nova, a Flash anterior e os apelidos "latest".
  const lista = [[principal, 'low', true], [principal, 'low', false]];
  for (const m of [leves[0], cheios[1], 'gemini-flash-latest', 'gemini-flash-lite-latest', leves[1], cheios[2]])
    if (m && !lista.some(l => l[0] === m)) lista.push([m, null, false]);
  if (nomes.length) iaModelos = lista;
  return lista;
}

// historico: as trocas anteriores da conversa, já no formato do Gemini ({role: 'user'|'model', parts}).
async function geminiTexto(sistema, mensagem, interno, historico = []) {
  iaErro = 'modelo';
  const fim = Date.now() + 70000, caidos = new Set(), espera = ms => new Promise(r => setTimeout(r, ms));
  // Duas voltas: se todos estiverem sobrecarregados (503), espera um pouco e tenta de novo uma vez.
  for (let volta = 0; volta < 2; volta++) {
    if (volta) { if (iaErro !== 'ocupado' || Date.now() > fim - 15000) break; caidos.clear(); await espera(2500); }
    for (const [modelo, pensar, pesquisar] of await modelosIA()) {
      if ((interno || volta) && pesquisar) continue;
      if (caidos.has(modelo) || Date.now() > fim) continue;
      const config = { maxOutputTokens: 8000 };
      // A busca do Google não anda junto com o modo "só JSON": aí o JSON vem no texto.
      if (!pesquisar) config.responseMimeType = 'application/json';
      if (pensar) config.thinkingConfig = { thinkingLevel: pensar };
      const corpo = { system_instruction: { parts: [{ text: sistema }] }, contents: [...historico, { role: 'user', parts: [{ text: mensagem }] }], generationConfig: config };
      if (pesquisar) corpo.tools = [{ google_search: {} }];
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), Math.min(pesquisar ? 35000 : 25000, Math.max(5000, fim - Date.now())));
      let resp;
      try {
        resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': IA_CHAVE }, body: JSON.stringify(corpo), signal: ctl.signal
        });
      } catch (e) { clearTimeout(t); iaErro = ctl.signal.aborted ? 'demora' : 'rede'; if (!pesquisar) caidos.add(modelo); continue; }
      clearTimeout(t);
      if (!resp.ok) {
        const msg = (await resp.json().catch(() => null))?.error?.message || '';
        // Chave recusada: não adianta outro modelo.
        if (resp.status === 401 || /API key/i.test(msg) || (resp.status === 403 && !pesquisar)) { iaErro = 'chave'; return null; }
        // A pesquisa no Google não deu (cota da pesquisa, por exemplo): o mesmo modelo sem ela.
        if (pesquisar && resp.status !== 503) continue;
        // Sobrecarregado, sem cota ou fora do ar: pula as outras variações dele e vai para outro modelo.
        iaErro = resp.status === 503 || resp.status === 500 ? 'ocupado' : resp.status === 429 ? 'cota' : 'modelo:' + resp.status;
        caidos.add(modelo);
        if (resp.status === 503 || resp.status === 429) await espera(700);
        continue;
      }
      const j = await resp.json().catch(() => null);
      const texto = (j?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      // Sem o JSON na resposta (às vezes acontece com a pesquisa): tenta o próximo.
      if (texto.includes('{')) { iaErro = ''; return texto; }
      iaErro = 'formato';
    }
  }
  return null;
}
const IA_ERROS = {
  chave: 'O Gemini recusou a chave. Confira a chave em Perfis.',
  cota: 'A cota grátis do Gemini acabou por agora. Tente de novo daqui a pouco.',
  rede: 'Não consegui falar com o Gemini. Confira a internet e tente de novo.',
  ocupado: 'O Gemini está sobrecarregado agora (é do lado do Google). Tente de novo daqui a um minutinho.',
  demora: 'O Gemini demorou demais para responder. Tente de novo.',
  formato: 'O Gemini respondeu de um jeito que eu não entendi. Tente de novo.'
};
const textoErroIA = () => IA_ERROS[iaErro] || `Não consegui responder agora${iaErro.startsWith('modelo:') ? ` (o Gemini deu erro ${iaErro.slice(7)})` : ''}. Tente de novo.`;

async function iaAcharNoTMDB(item) {
  const serie = /^s/i.test(String(item.tipo || '')), midia = serie ? 'tv' : 'movie';
  const p = { query: String(item.titulo || ''), include_adult: false };
  if (!p.query) return null;
  let j = null;
  if (item.ano) j = await tmdb('/search/' + midia, { ...p, [serie ? 'first_air_date_year' : 'year']: item.ano }).catch(() => null);
  if (!j?.results?.length) j = await tmdb('/search/' + midia, p).catch(() => null);
  const r = j?.results?.[0]; if (!r) return null;
  const x = norm(r, midia);
  return x && x.titulo ? { x, motivo: String(item.motivo || '') } : null;
}

async function iaMudarMemoria(lembrar, esquecer) {
  const tirar = new Set(esquecer.map(t => String(t).toLowerCase()));
  let nova = iaMemoria.filter(t => !tirar.has(t.toLowerCase()));
  for (const n of lembrar) {
    const limpa = String(n || '').trim();
    if (limpa && !nova.some(t => t.toLowerCase() === limpa.toLowerCase())) nova.push(limpa);
  }
  nova = nova.slice(-40);
  if (JSON.stringify(nova) === JSON.stringify(iaMemoria)) return;
  try { await B.gravarConfig('ia:memoria', JSON.stringify(nova)); iaMemoria = nova; iaFileira = null; LS.set('pipoca.ia.fileira', null); } catch (e) {}
}

// interno: a fileira "O Pipoca acha que vocês vão curtir" (sem conversa, sem ações, sem pesquisa).
// ficha: o título da ficha aberta, para perguntas sobre ele ("vale a pena?", "precisa ver o primeiro?").
// conversa: manda o histórico da conversa da busca (as últimas trocas) junto.
// O que o assistente sabe da casa: o gosto de cada um, a memória, o último que viram e o que estão vendo.
function contextoIA() {
  const rows = [...marc.values()];
  const ano = r => r.ano ? ` (${r.ano})` : '';
  const gosto = perfis.map(p => {
    const dela = rows.filter(r => r.perfil === p.id);
    const notas = dela.filter(r => r.status === 'visto' && r.nota).slice(0, 30).map(r => `${r.titulo}${ano(r)}: ${r.nota}/5`);
    const viu = dela.filter(r => r.status === 'visto' && !r.nota).slice(0, 30).map(r => r.titulo);
    const quer = dela.filter(r => r.status === 'quero').slice(0, 20).map(r => r.titulo + ano(r));
    const fora = dela.filter(r => r.status === 'fora').slice(0, 12).map(r => r.titulo);
    return `${p.nome}:\n- notas que deu: ${notas.join('; ')}\n- já viu: ${viu.join('; ')}\n- quer ver: ${quer.join('; ')}\n- não quer: ${fora.join('; ')}`;
  });
  const nomeDe = k => rows.find(r => kr(r) === k)?.titulo;
  const juntos = Object.keys(assistidos).map(nomeDe).filter(Boolean).slice(0, 20);
  let ultimo = null;
  const ult = Object.entries(assistidoEm).sort((a, b) => (a[1] < b[1] ? 1 : -1))[0];
  if (ult && nomeDe(ult[0])) ultimo = `${nomeDe(ult[0])} (em ${String(ult[1]).slice(0, 10)}, com ${(assistidos[ult[0]] || []).map(nome).join(', ')})`;
  const vendoAgora = (nuvioNuvem || continuarCopia() || []).slice(0, 30);
  const vendo = vendoAgora.map((c, i) => `[${i}] ${c.nome}${c.ep ? ' (' + c.ep + ')' : ''}`);
  const contexto = `Quem vai assistir: ${grupo().map(nome).join(', ')}.\n` +
    `Anotações sobre a casa: ${iaMemoria.length ? iaMemoria.join(' | ') : 'nenhuma ainda'}.\n` +
    `Último que viram pelo Pipoca: ${ultimo || 'nenhum ainda'}.\n` +
    `Vendo agora (para continuar): ${vendo.length ? vendo.join('; ') : 'nada'}.\n` +
    (tvAgora ? `Na TV agora: ${tvAgoraTexto()}.\n` : '') +
    `Viram juntos pelo Pipoca: ${juntos.join('; ')}.\nGosto da casa:\n${gosto.join('\n')}`;
  return { contexto, vendoAgora };
}

async function perguntarIA(pedido, interno = false, ficha = null, conversa = false) {
  if (!IA_CHAVE) return null;
  const { contexto, vendoAgora } = contextoIA();
  const sistema = `Você é o Pipoca, o assistente de filmes e séries de uma casa (eles falam português do Brasil e moram no Reino Unido). ` +
    `Você conversa com eles como um amigo que entende muito de cinema: responda do jeito que a pergunta pedir, curto ou ` +
    `longo, com listas no texto quando ajudar (quem dirigiu, se vale a pena, curiosidades, os mais aclamados, os 100% no ` +
    `Rotten Tomatoes, em que ordem ver uma franquia, o que combina com o momento). É uma conversa: use o que já foi dito ` +
    `antes nela. Ponha títulos em "titulos" (eles viram capas na tela) quando a pessoa pede uma lista, sugestões ou as ` +
    `capas, ou quando mostrar os títulos ajuda; se ela só está conversando ou perguntando algo, deixe "titulos" vazio. ` +
    `Quando ela pedir uma quantidade ("10 filmes", "os 40 melhores"), traga exatamente essa quantidade, até 60. Sem ` +
    `quantidade, traga de 6 a 10. Se pedir "a lista" ou "as capas" de algo que você acabou de falar, traga todos os ` +
    `títulos que você citou. Com capas na tela, o texto não precisa repetir a lista inteira. Para listas objetivas (os mais aclamados, os premiados, uma ` +
    `franquia, um diretor), siga o pedido ao pé da letra, mesmo com títulos que a casa já viu. Para sugestões do que ver ` +
    `agora, use o gosto de quem vai assistir: as notas de 1 a 5 e o que viram juntos pelo Pipoca contam mais, e evite o ` +
    `que alguém já viu ou não quer, a não ser que peçam para rever. Só títulos que existem de verdade. Se for só uma ` +
    `pergunta sem títulos para mostrar, a lista pode vir vazia. Para coisas recentes ou que mudam (lançamentos, notas ` +
    `do Rotten Tomatoes, bilheteria, prêmios), pesquise antes de responder; hoje é ${hojeISO()}. O pedido pode vir de um ` +
    `ditado, que às vezes sai em inglês: se ele parecer um monte de palavras em inglês sem sentido, é português falado e ` +
    `escrito como se fosse inglês. Entenda pelo som (por exemplo, "Kerry oom fill me day tear ore" é "quero um filme de terror"). ` +
    `Quando vier "Ficha aberta", a pergunta é sobre esse título: responda direto, em até 4 frases, sem contar o que ` +
    `acontece na história além da sinopse, a não ser que peçam. Se pedirem para pôr esse título na lista ou dar play, ` +
    `traga ele como título número 0. ` +
    `Você tem uma memória da casa: as anotações abaixo. Quando a pessoa contar algo que vale para as próximas vezes ` +
    `(que amaram um filme e querem mais daquele tipo ou daquele diretor, que alguém não curte violência, que gostam de ` +
    `filmes curtos em dia de semana), anote em "lembrar" frases curtas e completas, com nomes de pessoas, títulos e ` +
    `diretores. "Esse filme", sem nome, é o último que viram pelo Pipoca. Se pedirem para esquecer algo, ponha em ` +
    `"esquecer" o texto exato da anotação. Não anote o que já está nas anotações. Você também pode agir, mas só quando ` +
    `pedirem: "acoes" com {"tipo": "quero", "item": 0, "quem": ["Carol"]} para pôr o título número 0 da sua lista no ` +
    `Quero ver de alguém (sem "quem", de quem está escolhendo), {"tipo": "tocar", "item": 0} para dar play e ` +
    `{"tipo": "abrir", "item": 0} para abrir a ficha. Se pedirem na TV ("coloca Duna na TV", "abre na TV"), acrescente ` +
    `"onde": "tv". Para uma cena ("a cena do Paul montando no verme em Duna Parte Dois"), use "tocar" com "cena" (a cena ` +
    `descrita em poucas palavras, com os nomes) e "minuto" (em que minuto do filme ela começa, pelo que você sabe ou pesquisou); ` +
    `numa série, também "temporada" e "episodio". Para mostrar na TV as capas da resposta, use {"tipo": "mostrar", "onde": "tv"}. Para marcar como já visto, com a nota de 1 a 5 se disserem ` +
    `("já vi esses, dá 5 pra todos"), use {"tipo": "visto", "item": 0, "nota": 5, "quem": ["Dutra"]} (um por título; sem ` +
    `"nota" fica sem nota) e, para "não tenho interesse", {"tipo": "fora", "item": 0}. O título da ação precisa estar em ` +
    `"titulos". Uma série que não está na lista "Vendo agora" ("continua Breaking Bad"): use "tocar" com ela, que o ` +
    `Pipoca sabe o episódio onde pararam. Para continuar algo que estavam vendo ("continua o filme francês ` +
    `que eu via com a Carol"), use {"tipo": "continuar", "vendo": 0} com o número da lista "Vendo agora". ` +
    `Para mudar o jeito da legenda do player ("deixa a legenda amarela e em itálico", "aumenta a legenda", "põe um fundo na ` +
    `legenda", "volta a legenda ao normal"), mande "legenda" com só o que pedirem: {"cor": "amarelo" ou "#RRGGBB", "italico": true, ` +
    `"negrito": false, "tamanho": "maior", "menor" ou um número de 50 a 250 (%), "fundo": true, "contorno": true, "fonte": "padrao", ` +
    `"serifa" ou "maquina", "padrao": true para voltar ao normal}; ela muda aqui e na TV. ` +
    `Para mexer no filme que está passando na TV ("começa esse filme do começo", "volta 30 segundos", "avança 2 minutos", ` +
    `"vai pro minuto 40", "pula pra cena do julgamento"), mande "player": {"acao": "inicio"}, {"acao": "voltar", "segundos": 30}, ` +
    `{"acao": "avancar", "segundos": 120}, {"acao": "ir", "minuto": 40} ou {"acao": "cena", "cena": "a cena descrita com os ` +
    `nomes", "minuto": em que minuto ela começa}. Para o áudio e a legenda do filme da TV ("tira a dublagem", "põe o áudio ` +
    `original", "áudio em inglês", "põe legenda em português", "tira a legenda"): {"acao": "audio", "idioma": "original", "en", ` +
    `"pt"…} (ou "faixa": o número da lista "Na TV agora") e {"acao": "faixa_legenda", "idioma": "pt", "en" ou "desligar"} (ou ` +
    `"faixa"; -1 desliga). "pausa" {"acao": "pausar"}; "continua" {"acao": "continuar"}. Se o que pedirem não estiver nas ` +
    `faixas de "Na TV agora", diga que o arquivo não tem. Nunca diga que fez algo que não mandou em "acoes", "legenda" ou "player". ` +
    `Responda somente com JSON, neste formato: ` +
    `{"texto": "a sua resposta, em texto livre, do tamanho que a pergunta pedir (pode ter quebras de linha)", ` +
    `"titulos": [{"titulo": "título original", "ano": 2014, "tipo": "filme" ou "serie", ` +
    `"motivo": "por que está na lista, em até 12 palavras"}], "lembrar": [], "esquecer": [], "acoes": []}\n\n` +
    // O contexto da casa vai aqui (e não em cada mensagem), para a conversa não repetir tudo a cada troca.
    contexto;
  const mensagem = (ficha ? `Ficha aberta: ${ficha}\n` : '') + pedido;
  const texto = await geminiTexto(sistema, mensagem, interno, conversa && !interno ? historicoIA() : []);
  if (!texto) return null;
  const a = texto.indexOf('{'), b = texto.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let lido; try { lido = JSON.parse(texto.slice(a, b + 1)); } catch (e) { iaErro = 'formato'; return null; }
  // Os títulos no TMDB, de 8 em 8 (até 60), para não travar.
  const pedidos = (Array.isArray(lido.titulos) ? lido.titulos : []).slice(0, 60);
  const achados = [];
  for (let i = 0; i < pedidos.length; i += 8)
    achados.push(...await Promise.all(pedidos.slice(i, i + 8).map(item => iaAcharNoTMDB(item).catch(() => null))));
  const itens = [], ja = new Set();
  for (const s of achados) if (s && !ja.has(chave(s.x))) { ja.add(chave(s.x)); itens.push(s); }
  const frase = String(lido.texto ?? lido.frase ?? '').trim();
  if (!itens.length && !frase) return null;
  if (interno) return { pedido, frase, itens, acoes: [] };
  const lembrar = Array.isArray(lido.lembrar) ? lido.lembrar : [], esquecer = Array.isArray(lido.esquecer) ? lido.esquecer : [];
  if (lembrar.length || esquecer.length) await iaMudarMemoria(lembrar, esquecer);
  const acoes = [];
  for (const ac of (Array.isArray(lido.acoes) ? lido.acoes : [])) {
    const tipoA = String(ac?.tipo || '').toLowerCase();
    if (tipoA === 'continuar') {
      const v = Number.isInteger(ac.vendo) ? ac.vendo : ac.item;
      if (Number.isInteger(v) && vendoAgora[v]?.link) acoes.push({ tipo: 'continuar', link: vendoAgora[v].link });
      continue;
    }
    if (tipoA === 'mostrar') {
      if (ac.onde === 'tv') acoes.push({ tipo: 'mostrar', onde: 'tv', texto: frase, itens });
      continue;
    }
    const s = Number.isInteger(ac?.item) ? achados[ac.item] : null;
    if (!s) continue;
    if (tipoA === 'quero') {
      const nomes = Array.isArray(ac.quem) ? ac.quem.map(n => String(n).toLowerCase()) : [];
      const ids = nomes.length ? perfis.filter(p => nomes.some(n => n.split(' ')[0] === p.nome.toLowerCase().split(' ')[0])).map(p => p.id) : grupo();
      if (ids.length) acoes.push({ tipo: 'quero', x: s.x, ids });
    } else if (tipoA === 'tocar' || tipoA === 'abrir') {
      acoes.push({ tipo: tipoA, x: s.x, onde: ac.onde === 'tv' ? 'tv' : '', cena: String(ac.cena || '').slice(0, 200),
        minuto: Number(ac.minuto) || null, temporada: Number(ac.temporada) || null, episodio: Number(ac.episodio) || null });
      continue;
    } else if (tipoA === 'visto' || tipoA === 'fora') {
      const ids = iaQuem(ac.quem);
      if (ids.length) acoes.push({ tipo: tipoA, x: s.x, ids, nota: Number(ac.nota) || null });
    } else if (tipoA === 'tocar' || tipoA === 'abrir') acoes.push({ tipo: tipoA, x: s.x });
  }
  if (lido.legenda) { const l = await legendaPedida(lido.legenda).catch(() => null); if (l) acoes.push(l); }
  if (lido.player) { const p = playerPedido(lido.player); if (p) acoes.push({ tipo: 'player', p }); }
  return { pedido, frase, texto: frase, itens, acoes };
}

// ---------- O celular manda na TV: "coloca Duna na TV", a cena pedida, as capas da conversa.
// Vai pelo banco da casa (config "tv:pedido"); a TV confere a cada poucos segundos e faz.
const resumoTitulo = x => ({ midia: x.midia, id: x.id, titulo: x.titulo, ano: x.ano || null, poster: x.poster || null, fundo: x.fundo || null });
// A TV lê um pedido de cada vez (a cada 3 s): dois seguidos esperam a vez, senão o segundo apaga o primeiro.
let tvFila = Promise.resolve(), tvUltimo = 0;
function mandaPraTV(pedido, aviso = true) {
  const vez = tvFila.then(async () => {
    const falta = tvAoVivoOk ? 0 : tvUltimo + (['player', 'legenda'].includes(pedido.acao) ? 2400 : 3600) - Date.now();
    if (falta > 0) await new Promise(r => setTimeout(r, falta));
    const ok = await mandaPraTVJa(pedido, aviso);
    tvUltimo = Date.now();
    return ok;
  });
  tvFila = vez.catch(() => {});
  return vez;
}
async function mandaPraTVJa(pedido, aviso) {
  try {
    const completo = { ...pedido, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), quando: new Date().toISOString() };
    // Na hora pelo canal ao vivo; o banco vai junto, de reserva (a TV faz um pedido uma vez só).
    if (tvAoVivoOk) { try { tvAoVivo.enviar('pedido', completo); } catch (_) {} }
    const banco = B.gravarConfig('tv:pedido', JSON.stringify(completo));
    if (!tvAoVivoOk) await banco; else banco.catch(() => {});
    const hms = v => `${Math.floor(v / 3600)}:${String(Math.floor(v % 3600 / 60)).padStart(2, '0')}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
    if (aviso) toast(pedido.acao === 'tocar' ? `Mandei pra TV: ${pedido.titulo?.titulo || ''}${pedido.segundos ? ' (a cena em ' + hms(pedido.segundos) + ')' : ''}.` : pedido.acao === 'abrir' ? `Abri na TV: ${pedido.titulo?.titulo || ''}.` : pedido.acao === 'legenda' ? 'Mudei a legenda da TV.' : pedido.acao === 'player' ? 'Mandei pro filme da TV.' : 'Mostrando na TV.');
    return true;
  } catch (e) { toast('Não consegui mandar pra TV agora.'); return false; }
}
// O jeito da legenda ("deixa a legenda amarela e em itálico"): no player deste aparelho, ou na TV.
async function legendaPedida(l) {
  const Est = await import('./player/estilo.js');
  const p = Est.pedidoLegenda(l);
  return p ? { tipo: 'legenda', p, onde: /tv/i.test(String(l?.onde || '')) ? 'tv' : '', texto: Est.descrever(p) } : null;
}
async function legendaAqui(p, tambemNaTV = false) {
  const Est = await import('./player/estilo.js');
  Est.salvar(Est.comPedido(Est.ler(), p));
  toast(`Legenda ${Est.descrever(p)}${tambemNaTV ? ', aqui e na TV' : ', no player deste aparelho'}.`);
}
// "Começa do começo na TV", "volta 30 segundos", "vai pra cena tal": o filme que está passando na TV.
function playerPedido(l) {
  const acao = String(l?.acao || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!['inicio', 'voltar', 'avancar', 'ir', 'cena', 'audio', 'faixa_legenda', 'pausar', 'continuar'].includes(acao)) return null;
  const p = { acao };
  if (l.idioma) p.idioma = String(l.idioma).slice(0, 20);
  if (l.faixa !== undefined && l.faixa !== null && l.faixa !== '' && !isNaN(Number(l.faixa))) p.faixa = Number(l.faixa);
  if (acao === 'audio' && p.faixa === undefined && !p.idioma) p.idioma = 'original';
  if (acao === 'faixa_legenda' && p.faixa === undefined && !p.idioma) return null;
  if (Number(l.segundos)) p.segundos = Math.abs(Number(l.segundos));
  if (Number(l.minuto)) p.minuto = Number(l.minuto);
  if (l.cena) p.cena = String(l.cena).slice(0, 200);
  if (acao === 'cena' && !p.cena) return null;
  if (acao === 'ir' && !p.minuto && !p.segundos) return null;
  return p;
}
async function imdbDe(x) {
  const d = await tmdb(`/${x.midia}/${x.id}/external_ids`).catch(() => null);
  return d?.imdb_id || null;
}
// Acha o segundo em que a cena começa: o Gemini lê a legenda do filme (cada fala com o tempo dela).
// Sem legenda, fica a estimativa ("minuto") que o assistente já deu.
async function acharCena(x, imdb, t, e, cena, minuto) {
  const estimativa = minuto ? Math.max(0, minuto * 60 - 20) : null;
  if (!cena || !imdb) return estimativa;
  try {
    const L = await import('./player/legendas.js'), A = await import('./player/addons.js');
    const tipoV = x.midia === 'tv' ? 'series' : 'movie', videoId = x.midia === 'tv' && t && e ? `${imdb}:${t}:${e}` : imdb;
    const lista = await A.buscarLegendas([{ url: 'https://opensubtitles-v3.strem.io/manifest.json', nome: 'OpenSubtitles' }], { tipo: tipoV, videoId });
    const pref = s => /^(eng|en)\b/i.test(s.lang || '') ? 0 : /^(por|pob|pt)/i.test(s.lang || '') ? 1 : 2;
    let falas = null;
    for (const sub of lista.sort((a, b) => pref(a) - pref(b)).slice(0, 3)) { try { falas = await L.baixarLegenda(sub.url); break; } catch (err) {} }
    if (!falas?.length) return estimativa;
    const mmss = v => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
    const texto = falas.map(f => `[${mmss(f.ini)}] ${f.texto.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')}`).join('\n').slice(0, 200000);
    const resp = await geminiTexto('Você acha cenas de filmes e séries pela legenda. Responda somente com JSON: ' +
      '{"fala": "a primeira fala da cena, copiada exatamente da legenda", "tempo": "m:ss dessa fala", "antes": 0, "segundos": 0, "certeza": "alta, media ou baixa"}. ' +
      '"antes" é quantos segundos a cena começa antes dessa fala (0 se começa nela); "segundos" é o começo da cena.',
      `${x.titulo}${x.ano ? ' (' + x.ano + ')' : ''}${t && e ? `, temporada ${t}, episódio ${e}` : ''}. Cena pedida: ${cena}.` +
      (minuto ? ` Pela memória, ela é por volta do minuto ${minuto} (pode estar errado: confie na legenda).` : '') +
      `\nAche na legenda onde essa cena acontece, pelas falas e pelo que se passa entre elas (nomes, lugares, o que dizem), e diga ` +
      `a primeira fala dela. Numa cena sem fala, use a última fala antes dela e diga em "antes" um número negativo (segundos depois dessa fala). ` +
      `Legenda (minuto:segundo e fala):\n${texto}`, true);
    const j = JSON.parse(resp.slice(resp.indexOf('{'), resp.lastIndexOf('}') + 1));
    // O tempo vem da própria legenda (a fala que ele citou), não de um número que ele chutou.
    const limpa = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const alvo = limpa(j.fala).slice(0, 40);
    let seg = null;
    if (alvo.length >= 4) {
      const achadas = falas.filter(f => limpa(f.texto).includes(alvo));
      if (achadas.length) {
        const [mm, ss] = String(j.tempo || '').split(':').map(Number);
        const perto = Number.isFinite(mm) && Number.isFinite(ss) ? mm * 60 + ss : null;
        const f = perto == null ? achadas[0] : achadas.reduce((a, b) => Math.abs(b.ini - perto) < Math.abs(a.ini - perto) ? b : a);
        seg = f.ini - (Number(j.antes) || 0);
      }
    }
    if (seg == null) seg = Number(j.segundos);
    // Sem certeza (cena sem fala, por exemplo): começa um pouco antes; cair antes é melhor que depois.
    const folga = String(j.certeza || '').toLowerCase().startsWith('alta') ? 8 : 40;
    return Number.isFinite(seg) && seg > 0 ? Math.max(0, seg - folga) : estimativa;
  } catch (err) { return estimativa; }
}
// Dar play (aqui ou na TV), numa cena quando pediram uma.
async function tocarPedido(a) {
  const x = a.x, serie = x.midia === 'tv';
  let segundos = null;
  if (a.cena || a.minuto) {
    toast('Procurando a cena…');
    const imdb = await imdbDe(x);
    segundos = await acharCena(x, imdb, a.temporada, a.episodio, a.cena, a.minuto);
  }
  if (a.onde === 'tv' || modoTVAtivo()) {
    await mandaPraTV({ acao: 'tocar', titulo: resumoTitulo(x), temporada: a.temporada || null, episodio: a.episodio || null, segundos });
    return;
  }
  // Aqui: série sem episódio abre a ficha, que já sabe o episódio certo.
  if (serie && !(a.temporada && a.episodio)) { abreFicha({ ...x }); return; }
  const imdb = await imdbDe(x);
  if (!imdb) { abreFicha({ ...x }); return; }
  location.href = linkTocar(x.midia, imdb, serie ? a.temporada : null, serie ? a.episodio : null, (segundos || 0) * 1000, { nome: x.titulo, fundo: img(x.fundo, 'w1280') });
}
// "📺 Na TV" na conversa: cada resposta (escrita ou falada) aparece também na TV.
let iaNaTV = !!LS.get('pipoca.ia.natv', false);
function espelhaNaTV(t) {
  if (!iaNaTV || !t || (!t.texto && !(t.itens || []).length)) return;
  mandaPraTV({ acao: 'mostrar', pergunta: t.pergunta && t.pergunta !== '🎙' ? t.pergunta : '', texto: t.texto || '', titulos: (t.itens || []).slice(0, 60).map(s => resumoTitulo(s.x)) }, false);
}
// Os perfis citados pelo nome ("Carol", "eu e o Gabriel" vira ["Dutra", "Gabriel"]); sem nome, quem está escolhendo.
function iaQuem(quem) {
  const nomes = Array.isArray(quem) ? quem.map(n => String(n).toLowerCase()) : [];
  return nomes.length ? perfis.filter(p => nomes.some(n => n.split(' ')[0] === p.nome.toLowerCase().split(' ')[0])).map(p => p.id) : grupo();
}
// Marca como já visto (com a nota de 1 a 5, se disseram) ou sem interesse, para quem pediram.
function iaMarcar(x, pid, status, nota) {
  const antiga = mk(pid, x);
  let n = null;
  if (status === 'visto') n = nota >= 1 && nota <= 5 ? Math.round(nota) : antiga?.status === 'visto' ? antiga.nota ?? null : null;
  const row = { perfil: pid, midia: x.midia, tmdb_id: x.id, status, nota: n, titulo: x.titulo, poster: x.poster, ano: x.ano, generos: x.generos, lingua: x.lingua || null, atualizado: new Date().toISOString() };
  marc.set(kRow(row), row);
  B.gravar(row).catch(falhou);
  if (pid !== eu) return;
  const k = chave(x);
  fila = fila.filter(y => chave(y) !== k);
  if (status !== 'visto' && rever[eu]?.has(k)) mudaRever(x, false);
  assinatura = '';
  desenhaDeck();
  if (fila.length < 5) encher();
  if (aba !== 'descobrir') desenhaAba();
  // Com a ficha desse título aberta, os botões dela já mostram a marca nova.
  if (fichaAtual && chave(fichaAtual) === k) $('sheet').querySelectorAll('[data-a]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.a === status)));
}
// Põe no "Quero ver" de outra pessoa (a de quem está escolhendo vai pelo caminho normal).
function iaQuero(x, pid) {
  if (pid === eu) { if (!minha(x)) agir(x, 'quero', false); return; }
  if (mk(pid, x)) return;
  const row = { perfil: pid, midia: x.midia, tmdb_id: x.id, status: 'quero', nota: null, titulo: x.titulo, poster: x.poster, ano: x.ano, generos: x.generos, lingua: x.lingua || null, atualizado: new Date().toISOString() };
  marc.set(kRow(row), row);
  B.gravar(row).catch(falhou);
}
function iaExecutar(acoes) {
  // As marcas (já visto, sem interesse) saem num aviso só, mesmo quando são vários títulos.
  const marcados = []; let marcadosComo = '';
  // O que foi mandado para a TV vira uma lista de confirmações embaixo da resposta.
  const feitos = [];
  const anota = () => { const t = iaChat[iaChat.length - 1]; if (feitos.length && t) { t.feitos = feitos; guardaConversa(); desenhaBusca(); } };
  const avisa = () => { if (marcados.length) toast(`${marcadosComo}: ${marcados.join(', ')}.`); };
  for (const a of acoes) {
    if (a.tipo === 'quero') { a.ids.forEach(pid => iaQuero(a.x, pid)); toast(`${a.x.titulo} foi para a lista de ${a.ids.map(nome).join(' e ')}.`); }
    else if (a.tipo === 'visto' || a.tipo === 'fora') {
      a.ids.forEach(pid => iaMarcar(a.x, pid, a.tipo, a.nota));
      const n = a.tipo === 'visto' && a.nota >= 1 && a.nota <= 5 ? ` (${Math.round(a.nota)} de 5)` : '';
      marcados.push(`${a.x.titulo}${n}`);
      marcadosComo = `${a.tipo === 'visto' ? 'Já visto' : 'Sem interesse'} para ${a.ids.map(nome).join(' e ')}`;
    }
    else if (a.tipo === 'mostrar') mandaPraTV({ acao: 'mostrar', texto: a.texto || '', titulos: (a.itens || []).map(s => resumoTitulo(s.x)) });
    else if (a.tipo === 'abrir') { if (a.onde === 'tv') mandaPraTV({ acao: 'abrir', titulo: resumoTitulo(a.x) }); else abreFicha({ ...a.x }); }
    else if (a.tipo === 'tocar') { if (a.onde === 'tv' || modoTVAtivo()) { feitos.push('Tocando na TV: ' + a.x.titulo); anota(); } avisa(); tocarPedido(a); return; }
    else if (a.tipo === 'continuar') { location.href = a.link; return; }
    // A legenda muda aqui e na TV (quem pede no celular quase sempre está vendo na TV).
    else if (a.tipo === 'legenda') { legendaAqui(a.p, true); mandaPraTV({ acao: 'legenda', legenda: a.p }, false); feitos.push('Legenda ' + (a.texto || 'ajustada')); }
    else if (a.tipo === 'player') { mandaPraTV({ acao: 'player', player: a.p }, false); feitos.push(textoPedidoTV(a.p)); }
  }
  avisa(); anota();
}

// Na busca: a resposta do assistente fica no lugar da busca por nome.
let iaPerguntando = false, iaVez = 0;
const iaTemConversa = () => iaChat.length > 0;
async function perguntarNaBusca(pedido, daFicha = false) {
  pedido = String(pedido || '').trim();
  if (!pedido) return;
  const campo = daFicha ? $('fIAq') : $('qBusca');
  if (aoVivo?.ws?.readyState === 1) {
    // Com a conversa ao vivo aberta, o que for escrito vai para ela.
    aoVivo.ws.send(JSON.stringify({ realtimeInput: { text: pedido } }));
    if (!aoVivo.troca || aoVivo.troca.fechada) iaChat.push(aoVivo.troca = { pergunta: '', texto: '', itens: [], vivo: true });
    aoVivo.troca.pergunta += pedido;
    if (campo) campo.value = ''; desenhaBusca(); return;
  }
  if (!IA_CHAVE) { toast(DEMO ? 'O assistente não funciona no modo demonstração.' : 'Para perguntar, coloque a chave do Gemini em Perfis.'); return; }
  if (iaPerguntando) return;
  const ultima = iaChat[iaChat.length - 1];
  if (ultima && ultima.pergunta === pedido && ultima.texto != null) return;
  const vez = ++iaVez;
  // O campo fica livre para a próxima mensagem; a pergunta vira uma bolha.
  if (campo && campo.value.trim() === pedido) campo.value = '';
  if (!daFicha) { clearTimeout(busca.t); buscaTexto = ''; buscaRes = null; buscaEstado = ''; }
  const troca = { pergunta: pedido, texto: null, itens: [], erro: '' };
  iaChat.push(troca);
  iaPerguntando = true; desenhaBusca(); rolaConversa();
  const r = await perguntarIA(pedido, false, daFicha && iaFoco ? iaFoco.sobre : null, true).catch(() => null);
  if (vez !== iaVez) return;
  iaPerguntando = false;
  if (r) { troca.texto = r.texto ?? r.frase; troca.itens = r.itens; } else troca.erro = textoErroIA();
  iaChat = iaChat.slice(-40);
  guardaConversa();
  espelhaNaTV(iaChat[iaChat.length - 1]);
  desenhaBusca(); rolaConversa();
  if (r && r.acoes.length) iaExecutar(r.acoes);
}
function iaLimpa() { iaVez++; iaChat = []; iaPerguntando = false; guardaConversa(); }
function rolaConversa() {
  const fr = $('fIAr');
  if (fr && !fr.closest('[hidden]')) { fr.scrollTop = fr.scrollHeight; return; }
  const ultima = document.querySelector('#resIA .bolha.eu:last-of-type');
  ultima?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
}
// No modo TV, o filme da TV fica preso no topo da conversa, com atalhos do que mais se pede.
function cartaoTVConversa(comSugs = true) {
  const a = tvAgora; if (!modoTVAtivo()) return '';
  if (!a.titulo) {
    const sugs = ['O que a gente assiste hoje?', 'Continua a série na TV', 'Uma comédia na TV'];
    return `<div class="iaTV" data-tvconv><button class="iaTV-abre" data-tvc="abre"><span class="tvb-img tvb-logo">${ICO_TV}</span>
        <span class="tvb-txt"><small class="iaTV-onde">${ICO_TV}NA TV DA SALA</small><b>Pipoca aberto · nada tocando</b></span></button></div>
      ${comSugs ? `<div class="sugs">${sugs.map(t => `<button class="chip" data-sug="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}`;
  }
  const pos = posicaoTV(a), prog = a.duracao > 0 ? Math.min(100, pos / a.duracao * 100) : 0, fundo = imagemTV(a);
  const sugs = ['O que eu perdi?', 'Legenda maior', a.pausado ? 'Continua' : 'Pausa', 'Quem é esse?'];
  return `<div class="iaTV" data-tvconv><button class="iaTV-abre" data-tvc="abre"><span class="tvb-img"${fundo ? ` style="background-image:url('${esc(fundo)}')"` : ''}></span>
      <span class="tvb-txt"><small class="iaTV-onde">${ICO_TV}NA TV DA SALA</small><b>${esc(a.titulo)}${a.temporada && a.episodio ? ' · ' + sxe(a.temporada, a.episodio) : ''} · <span data-tvrel>${relogioTV(pos)}</span></b></span></button>
      <button class="tvb-play" data-tvc="pausa" aria-label="${a.pausado ? 'Continuar na TV' : 'Pausar a TV'}">${a.pausado ? ICO_PLAYTV : ICO_PAUSA}</button>
      <i class="tvb-prog" data-tvprog style="width:${prog.toFixed(1)}%"></i></div>
    ${comSugs ? `<div class="sugs">${sugs.map(t => `<button class="chip" data-sug="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}`;
}
const vivoHTML = () => aoVivo ? `<div class="aoVivo" data-estado="${aoVivo.estado}"><span class="ponto"></span><b>Ao vivo</b><span>${
    aoVivo.estado === 'conectando' ? 'conectando…' : aoVivo.estado === 'falando' ? 'o Pipoca está falando' : 'pode falar'}</span><button class="chip" id="iaEncerra">Encerrar</button></div>` : '';
function desenhaIA() {
  desenhaConversa();
  const el = $('resIA'); if (!el) return false;
  const naFicha = $('fIAr');
  if (!iaChat.length && !aoVivo) { el.innerHTML = cartaoTVConversa(); if (naFicha) naFicha.innerHTML = ''; return false; }
  el.innerHTML = cartaoTVConversa() + `<div class="iaTopo">${ICO_IA}<span class="iaQuem">Conversa com o Pipoca<small>${ICO_CADEADO}Só você vê esta conversa</small></span><button class="chip" id="iaTV" aria-pressed="${iaNaTV}" title="Cada resposta aparece também na TV">${ICO_TV}<span>Na TV</span></button><button class="chip" id="iaNova">Nova conversa</button></div>` + vivoHTML() + bolhasIA();
  // A mesma conversa aparece na ficha, quando o Perguntar dela está aberto.
  if (naFicha) { naFicha.innerHTML = el.innerHTML; naFicha.scrollTop = naFicha.scrollHeight; }
  return true;
}
function bolhasIA() {
  return iaChat.map((t, i) => (t.pergunta ? `<div class="bolha eu">${t.vivo ? '🎙 ' : ''}${esc(t.pergunta)}</div>` : '') + (
      t.vivo && !t.texto && !t.itens.length ? ''
      : t.texto != null
        ? `<div class="bolha pipoca">${ICO_IA}<span class="txt">${esc(t.texto)}</span></div>` + (t.feitos?.length
          ? `<div class="feitos"><small>Na TV da sala</small>${t.feitos.map(f => `<span>${ICO_CHECK}${esc(f)}</span>`).join('')}</div>` : '') + (t.itens.length
          ? `<div class="grade iagrade">${t.itens.map((s, n) => `<button class="pc" data-ia="${i}:${n}"><span class="th">${capaHTML(s.x, 'w185')}</span><b>${esc(s.x.titulo)}</b><small>${esc(s.motivo || [s.x.ano, tipo(s.x)].filter(Boolean).join(' · '))}</small></button>`).join('')}</div>` : '')
        : t.erro ? `<div class="bolha pipoca erro">${esc(t.erro)}</div>`
        : `<p class="iapensa">${ICO_IA}Pensando…</p>`)).join('');
}

// ---------- A conversa com o Pipoca, numa tela só: a TV presa no topo, as mensagens, e embaixo os
// atalhos, o campo e o microfone (o ao vivo fica ali mesmo, embaixo).
function abreConversa(vivo = false) {
  const p = perfil(eu);
  abre(`<div class="conv" data-conversa>
    <div class="conv-topo"><button class="ctv-x" data-conv="fecha" aria-label="Fechar a conversa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      <span class="conv-av" style="background:${esc(p.cor || 'var(--quero)')}">${avDentro(p)}</span>
      <span class="iaQuem"><b>Você e o Pipoca</b><small>${ICO_CADEADO}Só você vê esta conversa</small></span>
      <button class="chip" data-conv="nova">Nova</button></div>
    <div class="conv-msgs" id="convMsgs"></div>
    <div class="conv-base"><div id="convVivo"></div><div class="sugs" id="convSugs"></div>
      <form class="conv-campo" id="convForm"><label for="convQ" class="sr">Pergunte ou mande na TV</label>
        <input id="convQ" placeholder="${modoTVAtivo() ? 'Pergunte ou mande na TV…' : 'Pergunte ao Pipoca…'}" enterkeyhint="send" autocomplete="off" autocorrect="on">
        <button type="button" class="conv-mic" id="convMic" aria-label="Conversar ao vivo">${ICO_MICTV}</button></form></div>
  </div>`);
  $('sheet').classList.add('convsheet');
  $('convForm').onsubmit = e => { e.preventDefault(); const q = $('convQ').value.trim(); if (!q) return; $('convQ').value = ''; $('convQ').blur(); perguntarNaBusca(q); };
  $('convMic').onclick = () => abreAoVivo();
  desenhaConversa();
  if (vivo && !aoVivo) abreAoVivo();
  else if (!vivo) setTimeout(() => $('convQ')?.focus(), 80);
}
function desenhaConversa() {
  const msgs = $('convMsgs'); if (!msgs) return;
  const tv = cartaoTVConversa(false);
  msgs.innerHTML = tv + (iaChat.length ? bolhasIA()
    : `<div class="conv-vazio">${ICO_IA}<b>Oi, ${esc(nome(eu))}!</b><span>${modoTVAtivo() ? 'Pergunte do filme, peça para pausar, voltar, trocar a legenda ou colocar outro título na TV.' : 'Peça uma sugestão, pergunte de um filme ou mande algo para a TV.'}</span></div>`);
  msgs.scrollTop = msgs.scrollHeight;
  $('convVivo').innerHTML = vivoHTML();
  const a = tvAgora;
  const sugs = modoTVAtivo() && a.titulo ? ['O que eu perdi?', 'Legenda maior', a.pausado ? 'Continua' : 'Pausa', 'Quem é esse?']
    : modoTVAtivo() ? ['O que a gente assiste hoje?', 'Continua a série na TV', 'Uma comédia na TV']
    : ['O que a gente assiste hoje?', 'Um filme curto pra hoje', 'Algo parecido com o último'];
  $('convSugs').innerHTML = iaChat.length > 6 ? '' : sugs.map(t => `<button class="chip" data-sug="${esc(t)}">${esc(t)}</button>`).join('');
  const mic = $('convMic');
  if (mic) { mic.classList.toggle('vivo', !!aoVivo); mic.setAttribute('aria-label', aoVivo ? 'Encerrar o ao vivo' : 'Conversar ao vivo'); }
}
$('sheet').addEventListener('click', e => {
  const box = e.target.closest('[data-conversa]'); if (!box) return;
  const b = e.target.closest('[data-conv]');
  if (b?.dataset.conv === 'fecha') { fecha(); return; }
  if (b?.dataset.conv === 'nova') { encerraAoVivo(); iaLimpa(); desenhaBusca(); desenhaIA(); return; }
  if (e.target.closest('#convMsgs, #convSugs, #convVivo')) iaClique(e);
});
function iaClique(e) {
  if (e.target.closest('#iaEncerra')) { encerraAoVivo(); return; }
  const tvc = e.target.closest('[data-tvc]');
  if (tvc) { if (tvc.dataset.tvc === 'pausa') pausaTV(); else abreControleTV(); return; }
  const sug = e.target.closest('[data-sug]');
  if (sug) { perguntarNaBusca(sug.dataset.sug); return; }
  if (e.target.closest('#iaTV')) {
    iaNaTV = !iaNaTV; LS.set('pipoca.ia.natv', iaNaTV); desenhaIA();
    if (iaNaTV) { const ult = [...iaChat].reverse().find(t => t.texto || t.itens?.length); if (ult) espelhaNaTV(ult); toast('As respostas aparecem também na TV.'); }
    return;
  }
  if (e.target.closest('#iaNova')) { encerraAoVivo(); iaLimpa(); desenhaBusca(); desenhaIA(); ($('fIAq') || $('qBusca')).focus(); return; }
  const b = e.target.closest('[data-ia]'); if (!b) return;
  const [i, n] = b.dataset.ia.split(':').map(Number);
  const s = iaChat[i]?.itens[n]; if (s) abreFicha({ ...s.x });
}
$('resIA').addEventListener('click', iaClique);
$('bAoVivo').addEventListener('click', e => { e.preventDefault(); abreConversa(true); });

$('perguntarTopo').addEventListener('click', () => abreConversa());

// ---------- Ao vivo: conversa por voz em tempo real com o assistente (Gemini Live API).
// O microfone vai em áudio de 16 kHz pelo WebSocket; a voz do Pipoca volta em 24 kHz e toca aqui.
// O que cada um fala vira texto na conversa, e os títulos que ele citar viram capas (pela função
// mostrar_titulos). A memória da casa, o gosto de cada um e as ações (lista, ficha, play) continuam valendo.
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
let aoVivo = null, liveModelos = null;
async function modelosLive() {
  if (liveModelos) return liveModelos;
  let nomes = [];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': IA_CHAVE } });
    if (r.ok) nomes = ((await r.json()).models || []).filter(m => (m.supportedGenerationMethods || []).includes('bidiGenerateContent'))
      .map(m => String(m.name).replace(/^models\//, ''));
  } catch (e) {}
  const versao = n => Number((/^gemini-(\d+(?:\.\d+)?)/.exec(n) || [])[1]) || 0;
  // Os de voz ao vivo, os mais novos primeiro (estáveis antes dos "preview").
  const vivos = nomes.filter(n => /live|native-audio/.test(n))
    .sort((a, b) => versao(b) - versao(a) || (/preview/.test(a) ? 1 : 0) - (/preview/.test(b) ? 1 : 0));
  const lista = [...new Set([...vivos, 'gemini-3.8-live', 'gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-preview-12-2025'])];
  if (nomes.length) liveModelos = lista;
  return lista;
}

const LIVE_FUNCOES = [{
  name: 'mostrar_titulos',
  description: 'Mostra na tela as capas dos filmes e séries que você citou, recomendou ou que pediram em lista. Chame sempre que falar de títulos específicos ou quando pedirem a lista ou as capas.',
  parameters: { type: 'OBJECT', properties: { titulos: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    titulo: { type: 'STRING', description: 'título original' }, ano: { type: 'INTEGER' }, tipo: { type: 'STRING', enum: ['filme', 'serie'] },
    motivo: { type: 'STRING', description: 'por que está na lista, em até 12 palavras' } }, required: ['titulo'] } } }, required: ['titulos'] }
}, {
  name: 'anotar_na_memoria',
  description: 'Guarda (ou apaga) anotações sobre a casa que valem para as próximas vezes: que amaram um filme e querem mais daquele tipo ou diretor, que alguém não curte violência... Para esquecer, use o texto exato da anotação.',
  parameters: { type: 'OBJECT', properties: { lembrar: { type: 'ARRAY', items: { type: 'STRING' } }, esquecer: { type: 'ARRAY', items: { type: 'STRING' } } } }
}, {
  name: 'agir',
  description: 'Faz algo no Pipoca, só quando pedirem, um título por chamada: "quero" põe o título no Quero ver de alguém; "visto" marca como já visto, com "nota" de 1 a 5 se disserem; "fora" marca como sem interesse (sem "quem", vale para quem está escolhendo); "abrir" abre a ficha; "tocar" dá play; "continuar" continua o número da lista "Vendo agora"; "mostrar" mostra na TV as capas desta conversa. Com onde "tv", abre ou toca na TV da sala ("coloca Duna na TV"). Para uma cena ("a cena do verme em Duna"), "tocar" com "cena" (descrita com os nomes) e "minuto" (onde ela começa, pelo que você sabe); numa série, também "temporada" e "episodio". Responde ok: true quando deu certo.',
  parameters: { type: 'OBJECT', properties: { acao: { type: 'STRING', enum: ['quero', 'visto', 'fora', 'abrir', 'tocar', 'continuar', 'mostrar'] },
    onde: { type: 'STRING', enum: ['aqui', 'tv'] }, cena: { type: 'STRING' }, minuto: { type: 'INTEGER' }, temporada: { type: 'INTEGER' }, episodio: { type: 'INTEGER' },
    nota: { type: 'INTEGER', description: 'de 1 a 5, só com "visto"' },
    titulo: { type: 'STRING' }, ano: { type: 'INTEGER' }, tipo: { type: 'STRING', enum: ['filme', 'serie'] },
    quem: { type: 'ARRAY', items: { type: 'STRING' } }, vendo: { type: 'INTEGER' } }, required: ['acao'] }
}, {
  name: 'controlar_tv',
  description: 'Mexe no filme que está passando na TV da sala: "inicio" (do começo), "voltar" ou "avancar" com "segundos", "ir" para um "minuto", "cena" (descrita com os nomes, com o "minuto" onde ela começa), "audio" (com "idioma": "original", "en", "pt"… ou "faixa": o número em "Na TV agora"), "faixa_legenda" (com "idioma" ou "desligar", ou "faixa"; -1 desliga), "pausar" ou "continuar". Responde ok: true quando mandou.',
  parameters: { type: 'OBJECT', properties: { acao: { type: 'STRING', enum: ['inicio', 'voltar', 'avancar', 'ir', 'cena', 'audio', 'faixa_legenda', 'pausar', 'continuar'] },
    segundos: { type: 'INTEGER' }, minuto: { type: 'NUMBER' }, cena: { type: 'STRING' }, idioma: { type: 'STRING' }, faixa: { type: 'INTEGER' } }, required: ['acao'] }
}, {
  name: 'mudar_legenda',
  description: 'Muda o jeito da legenda do player, só com o que pedirem ("deixa a legenda amarela e em itálico", "aumenta a legenda", "volta ao normal"), aqui e na TV da sala. Responde ok: true quando deu certo.',
  parameters: { type: 'OBJECT', properties: { cor: { type: 'STRING', description: 'nome da cor em português ou #RRGGBB' },
    italico: { type: 'BOOLEAN' }, negrito: { type: 'BOOLEAN' }, tamanho: { type: 'STRING', description: '"maior", "menor" ou de 50 a 250 (%)' },
    fundo: { type: 'BOOLEAN' }, contorno: { type: 'BOOLEAN' }, fonte: { type: 'STRING', enum: ['padrao', 'serifa', 'maquina'] },
    padrao: { type: 'BOOLEAN', description: 'volta tudo ao normal' }, onde: { type: 'STRING', enum: ['aqui', 'tv'] } } }
}];

// O que já foi conversado (escrito ou falado), para ele lembrar quando o microfone abre de novo.
function liveHistorico() {
  const trocas = iaChat.filter(t => (t.pergunta && t.pergunta !== '🎙') || t.texto).slice(-12);
  if (!trocas.length) return '';
  return '\n\nA conversa até agora (continue dela, sem repetir o que já disse):\n' + trocas.map(t => {
    const titulos = (t.itens || []).slice(0, 30).map(s => s.x.titulo).join('; ');
    return `Pessoa: ${t.pergunta && t.pergunta !== '🎙' ? t.pergunta : '(falou)'}\nPipoca: ${t.texto || ''}${titulos ? `\n(Capas na tela: ${titulos})` : ''}`;
  }).join('\n');
}
function liveSistema(contexto) {
  return `Você é o Pipoca, o assistente de filmes e séries de uma casa (eles falam português do Brasil e moram no Reino Unido). ` +
    `Esta é uma conversa por voz, ao vivo: fale sempre em português do Brasil, de um jeito natural, simpático e direto, como um ` +
    `amigo que entende muito de cinema. Respostas faladas curtas, a não ser que peçam detalhes; não leia listas longas em voz alta: ` +
    `diga alguns e mostre o resto na tela. Sempre que citar, recomendar ou listar títulos, chame mostrar_titulos com eles (pode ` +
    `ser muitos, até 60), para as capas aparecerem. Para listas objetivas (os mais aclamados, os 100% no Rotten Tomatoes), siga ` +
    `o pedido ao pé da letra; para sugestões do que ver agora, use o gosto de quem vai assistir e evite o que alguém já viu ou não ` +
    `quer. Só títulos que existem de verdade: chame mostrar_titulos antes ou junto de falar deles, e o que ele disser que não ` +
    `existe no catálogo, não cite. Para coisas recentes (lançamentos, notas, prêmios), pesquise no Google; hoje é ${hojeISO()}. ` +
    `Quando contarem algo que vale para as próximas vezes, chame anotar_na_memoria. Só chame agir quando pedirem para pôr na ` +
    `lista, marcar como visto (com nota) ou sem interesse, abrir, dar play ou continuar algo; para vários títulos, uma chamada ` +
    `para cada. "Na TV" (coloca na TV, abre na TV, mostra na TV) é a TV da sala: use onde "tv"; a conversa continua aqui. ` +
    `Uma cena pedida ("a cena do Muad'Dib no verme") vai em "cena" e "minuto"; diga que está procurando a cena. ` +
    `Para mudar o jeito da legenda (cor, itálico, tamanho, fundo), chame mudar_legenda (muda aqui e na TV). Para mexer no filme ` +
    `que está passando na TV (do começo, voltar, avançar, ir a um minuto, uma cena, trocar o áudio ou a legenda, pausar), chame controlar_tv; as faixas estão em "Na TV agora". ` +
    `Nunca diga que fez algo antes de agir responder ok: true; se não der certo, diga que não conseguiu. "Esse filme", sem nome, é o último que viram pelo Pipoca.\n\n${contexto}${liveHistorico()}`;
}

function liveB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
// Float32 do microfone (na taxa do aparelho) → PCM 16 bits, 16 kHz, little-endian.
function livePcm16(float32, deTaxa) {
  const passo = deTaxa / 16000, n = Math.floor(float32.length / passo), out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, float32[Math.floor(i * passo)]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return new Uint8Array(out.buffer);
}

async function abreAoVivo() {
  if (aoVivo) return encerraAoVivo();
  if (!IA_CHAVE) { toast(DEMO ? 'O assistente não funciona no modo demonstração.' : 'Para conversar, coloque a chave do Gemini em Perfis.'); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.WebSocket || !(window.AudioContext || window.webkitAudioContext)) {
    toast('Este navegador não deixa usar o microfone aqui. No iPhone, abra o Pipoca no Safari.'); return;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const sessao = { estado: 'conectando', troca: null, fila: [], tocando: new Set(), proximo: 0, ws: null };
  aoVivo = sessao;
  if (!iaChat.length || iaChat[iaChat.length - 1].texto != null) iaChat.push(sessao.troca = { pergunta: '', texto: '', itens: [], vivo: true });
  else sessao.troca = iaChat[iaChat.length - 1];
  desenhaBusca();
  try {
    sessao.mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    aoVivo = null; iaChat = iaChat.filter(t => !(t.vivo && !t.pergunta && !t.texto)); desenhaBusca();
    toast('Não consegui usar o microfone. Confira a permissão do navegador.'); return;
  }
  sessao.saida = new Ctx();
  sessao.entrada = new Ctx();
  const ctx = contextoIA();
  const contexto = ctx.contexto + (iaFoco ? `\nFicha aberta: ${iaFoco.sobre} (perguntas sem nome falam deste título; não conte nada da história além da sinopse, a não ser que peçam).` : '');
  sessao.vendoAgora = ctx.vendoAgora;
  const setup = modelo => ({ setup: {
    model: 'models/' + modelo,
    generationConfig: { responseModalities: ['AUDIO'] },
    systemInstruction: { parts: [{ text: liveSistema(contexto) }] },
    tools: [{ functionDeclarations: LIVE_FUNCOES }, { googleSearch: {} }],
    inputAudioTranscription: {}, outputAudioTranscription: {},
    // Retomada: se a conexão cair, volta para a mesma conversa (com o "handle" que o servidor manda).
    sessionResumption: sessao.handle ? { handle: sessao.handle } : {},
    // Janela deslizante: a conversa pode ir longe sem estourar o limite.
    contextWindowCompression: { slidingWindow: {} }
  } });
  sessao.setup = setup;
  // Tenta os modelos ao vivo do mais novo para o mais velho, até um aceitar.
  for (const modelo of await modelosLive()) {
    if (aoVivo !== sessao) return;
    if (await liveConecta(sessao, modelo)) break;
  }
  if (aoVivo !== sessao) return;
  if (!sessao.ws) { encerraAoVivo('falhou'); return; }
  sessao.estado = 'ouvindo';
  liveMicrofone(sessao);
  // Por segurança (microfone aberto esquecido), encerra sozinha depois de 30 minutos.
  sessao.limite = setTimeout(() => { if (aoVivo === sessao) encerraAoVivo('tempo'); }, 30 * 60000);
  desenhaBusca();
}
// Abre o WebSocket e manda o setup; resolve true quando o servidor confirma.
function liveConecta(sessao, modelo) {
  return new Promise(resolve => {
    let ws;
    try { ws = new WebSocket(LIVE_URL + '?key=' + encodeURIComponent(IA_CHAVE)); } catch (e) { resolve(false); return; }
    ws.binaryType = 'arraybuffer';
    const tempo = setTimeout(() => { try { ws.close(); } catch (e) {} resolve(false); }, 12000);
    ws.onopen = () => ws.send(JSON.stringify(sessao.setup(modelo)));
    ws.onmessage = ev => {
      const msg = liveLe(ev.data);
      if (msg?.sessionResumptionUpdate) liveHandle(sessao, msg.sessionResumptionUpdate);
      if (!msg?.setupComplete) return;
      clearTimeout(tempo);
      sessao.ws = ws; sessao.modelo = modelo;
      ws.onmessage = e2 => liveMensagem(sessao, liveLe(e2.data));
      ws.onclose = e2 => { if (aoVivo === sessao && sessao.ws === ws) liveCaiu(sessao, e2); };
      resolve(true);
    };
    ws.onerror = () => {};
    ws.onclose = e => { clearTimeout(tempo); sessao.ultimoFecho = e; resolve(false); };
  });
}
function liveHandle(sessao, u) {
  if (u.resumable !== false && u.newHandle) sessao.handle = u.newHandle;
}
// A conexão caiu (ou o servidor avisou que vai fechar): reconecta sozinha, na mesma conversa.
async function liveCaiu(sessao, fecho) {
  if (aoVivo !== sessao || sessao.reconectando) return;
  console.warn('Pipoca ao vivo: conexão fechou', fecho?.code, fecho?.reason);
  sessao.reconectando = true;
  const velho = sessao.ws; sessao.ws = null;
  if (velho) { velho.onclose = null; velho.onmessage = null; try { velho.close(); } catch (e) {} }
  sessao.estado = 'conectando'; desenhaConversaViva();
  let ok = false;
  for (let tentativa = 0; tentativa < 3 && !ok && aoVivo === sessao; tentativa++) {
    if (tentativa) await new Promise(r => setTimeout(r, 800 * tentativa));
    ok = await liveConecta(sessao, sessao.modelo);
    // A retomada não deu (o "handle" venceu): conexão nova, com a conversa até agora nas instruções.
    if (!ok && sessao.handle) { sessao.handle = null; ok = await liveConecta(sessao, sessao.modelo); }
  }
  sessao.reconectando = false;
  if (aoVivo !== sessao) return;
  if (!ok) {
    const f = sessao.ultimoFecho || fecho;
    encerraAoVivo('caiu', f?.reason || (f?.code ? 'código ' + f.code : ''));
    return;
  }
  sessao.estado = 'ouvindo'; desenhaConversaViva();
}
function liveLe(dados) {
  try { return JSON.parse(typeof dados === 'string' ? dados : new TextDecoder().decode(dados)); } catch (e) { return null; }
}
function liveMicrofone(sessao) {
  const ctx = sessao.entrada, fonte = ctx.createMediaStreamSource(sessao.mic);
  const envia = float32 => {
    if (aoVivo !== sessao || sessao.ws?.readyState !== 1) return;
    sessao.ws.send(JSON.stringify({ realtimeInput: { audio: { data: liveB64(livePcm16(float32, ctx.sampleRate)), mimeType: 'audio/pcm;rate=16000' } } }));
  };
  // ScriptProcessor funciona em todo lugar (Safari incluído); ~85 ms por pedaço.
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  proc.onaudioprocess = e => envia(new Float32Array(e.inputBuffer.getChannelData(0)));
  const mudo = ctx.createGain(); mudo.gain.value = 0;
  fonte.connect(proc); proc.connect(mudo); mudo.connect(ctx.destination);
  sessao.proc = proc; sessao.fonte = fonte;
  ctx.resume?.(); sessao.saida.resume?.();
}
// A voz do Pipoca: PCM 16 bits a 24 kHz, um pedaço atrás do outro.
function liveToca(sessao, b64) {
  const bin = atob(b64), n = bin.length >> 1, dados = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); dados[i] = (v >= 0x8000 ? v - 0x10000 : v) / 0x8000; }
  const ctx = sessao.saida, buf = ctx.createBuffer(1, n, 24000);
  buf.copyToChannel ? buf.copyToChannel(dados, 0) : buf.getChannelData(0).set(dados);
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
  const quando = Math.max(ctx.currentTime + 0.03, sessao.proximo);
  src.start(quando); sessao.proximo = quando + buf.duration;
  sessao.tocando.add(src); src.onended = () => sessao.tocando.delete(src);
}
function liveCala(sessao) {
  for (const src of sessao.tocando) { try { src.stop(); } catch (e) {} }
  sessao.tocando.clear(); sessao.proximo = 0;
}
async function liveMensagem(sessao, msg) {
  if (!msg || aoVivo !== sessao) return;
  const sc = msg.serverContent;
  if (sc) {
    // Uma troca nova começa quando a pessoa volta a falar depois de uma resposta.
    const troca = () => {
      if (!sessao.troca || sessao.troca.fechada) iaChat.push(sessao.troca = { pergunta: '', texto: '', itens: [], vivo: true });
      return sessao.troca;
    };
    if (sc.interrupted) liveCala(sessao);
    if (sc.inputTranscription?.text) { troca().pergunta += sc.inputTranscription.text; sessao.estado = 'ouvindo'; }
    if (sc.outputTranscription?.text) { troca().texto += sc.outputTranscription.text; sessao.estado = 'falando'; }
    for (const parte of sc.modelTurn?.parts || []) if (parte.inlineData?.data) liveToca(sessao, parte.inlineData.data);
    if (sc.turnComplete && sessao.troca) {
      sessao.troca.fechada = true; sessao.estado = 'ouvindo';
      const t = sessao.troca;
      if (t.pergunta || t.texto) { t.pergunta = t.pergunta.trim() || '🎙'; t.texto = t.texto.trim(); }
      guardaConversa();
      espelhaNaTV(t);
    }
    desenhaConversaViva();
  }
  if (msg.toolCall?.functionCalls?.length) {
    const respostas = [];
    for (const f of msg.toolCall.functionCalls) respostas.push({ id: f.id, name: f.name, response: await liveFuncao(sessao, f.name, f.args || {}) });
    if (aoVivo === sessao && sessao.ws?.readyState === 1) sessao.ws.send(JSON.stringify({ toolResponse: { functionResponses: respostas } }));
    desenhaConversaViva();
  }
  if (msg.sessionResumptionUpdate) liveHandle(sessao, msg.sessionResumptionUpdate);
  // O servidor avisa um pouco antes de fechar: já reconecta na mesma conversa.
  if (msg.goAway) liveCaiu(sessao, { reason: 'goAway' });
}
async function liveFuncao(sessao, nomeF, args) {
  try {
    if (nomeF === 'mostrar_titulos') {
      const pedidos = (Array.isArray(args.titulos) ? args.titulos : []).slice(0, 60), achados = [];
      for (let i = 0; i < pedidos.length; i += 8) achados.push(...await Promise.all(pedidos.slice(i, i + 8).map(it => iaAcharNoTMDB(it).catch(() => null))));
      const t = sessao.troca && !sessao.troca.fechada ? sessao.troca : (iaChat.push(sessao.troca = { pergunta: '', texto: '', itens: [], vivo: true }), sessao.troca);
      const ja = new Set(t.itens.map(s => chave(s.x)));
      for (const s of achados) if (s && !ja.has(chave(s.x))) { ja.add(chave(s.x)); t.itens.push(s); }
      // Os que não existem no catálogo voltam para ele, para não falar de filme inventado.
      const naoAchados = pedidos.filter((_, i) => !achados[i]).map(it => it.titulo);
      return naoAchados.length ? { mostrados: achados.filter(Boolean).length, nao_existem_no_catalogo: naoAchados,
        aviso: 'Esses títulos não existem no catálogo: não fale deles e, se já falou, corrija.' } : { mostrados: achados.filter(Boolean).length };
    }
    if (nomeF === 'mudar_legenda') {
      const l = await legendaPedida(args);
      if (!l) return { ok: false, motivo: 'nada para mudar' };
      await legendaAqui(l.p, true);
      return { ok: await mandaPraTV({ acao: 'legenda', legenda: l.p }, false), aqui_e_na_tv: true, mudou: l.texto };
    }
    if (nomeF === 'controlar_tv') {
      const p = playerPedido(args);
      if (!p) return { ok: false, motivo: 'pedido incompleto' };
      return { ok: await mandaPraTV({ acao: 'player', player: p }), na_tv: true };
    }
    if (nomeF === 'anotar_na_memoria') {
      await iaMudarMemoria(Array.isArray(args.lembrar) ? args.lembrar : [], Array.isArray(args.esquecer) ? args.esquecer : []);
      return { ok: true };
    }
    if (nomeF === 'agir') {
      if (args.acao === 'continuar') {
        const c = sessao.vendoAgora?.[args.vendo];
        if (!c?.link) return { ok: false, motivo: 'não achei na lista Vendo agora' };
        setTimeout(() => { encerraAoVivo(); location.href = c.link; }, 1500);
        return { ok: true };
      }
      if (args.acao === 'mostrar') {
        const t = sessao.troca && !sessao.troca.fechada ? sessao.troca : [...iaChat].reverse().find(x => x.itens?.length);
        if (!t?.itens?.length) return { ok: false, motivo: 'não há capas na conversa para mostrar' };
        const ok = await mandaPraTV({ acao: 'mostrar', texto: t.texto || '', titulos: t.itens.map(x => resumoTitulo(x.x)) });
        return { ok };
      }
      const s = await iaAcharNoTMDB({ titulo: args.titulo, ano: args.ano, tipo: args.tipo });
      if (!s) return { ok: false, motivo: 'não achei esse título' };
      // Na TV: a conversa continua aqui no celular.
      if (args.onde === 'tv' && (args.acao === 'tocar' || args.acao === 'abrir')) {
        const a = { tipo: args.acao, x: s.x, onde: 'tv', cena: String(args.cena || ''), minuto: Number(args.minuto) || null,
          temporada: Number(args.temporada) || null, episodio: Number(args.episodio) || null };
        if (args.acao === 'abrir') return { ok: await mandaPraTV({ acao: 'abrir', titulo: resumoTitulo(s.x) }), titulo: s.x.titulo };
        await tocarPedido(a);
        return { ok: true, titulo: s.x.titulo, ano: s.x.ano, na_tv: true, cena: !!a.cena };
      }
      if (args.acao === 'quero') {
        const nomes = Array.isArray(args.quem) ? args.quem.map(n => String(n).toLowerCase()) : [];
        const ids = nomes.length ? perfis.filter(p => nomes.some(n => n.split(' ')[0] === p.nome.toLowerCase().split(' ')[0])).map(p => p.id) : grupo();
        iaExecutar([{ tipo: 'quero', x: s.x, ids }]);
        return { ok: true, quem: ids.map(nome) };
      }
      if (args.acao === 'visto' || args.acao === 'fora') {
        const ids = iaQuem(args.quem);
        if (!ids.length) return { ok: false, motivo: 'não achei essa pessoa' };
        iaExecutar([{ tipo: args.acao, x: s.x, ids, nota: Number(args.nota) || null }]);
        return { ok: true, titulo: s.x.titulo, ano: s.x.ano, quem: ids.map(nome), nota: args.acao === 'visto' ? Number(args.nota) || null : null };
      }
      const aqui = { tipo: args.acao, x: s.x, cena: String(args.cena || ''), minuto: Number(args.minuto) || null,
        temporada: Number(args.temporada) || null, episodio: Number(args.episodio) || null };
      setTimeout(() => { encerraAoVivo(); iaExecutar([aqui]); }, 1500);
      return { ok: true };
    }
  } catch (e) { return { ok: false }; }
  return { ok: false, motivo: 'função desconhecida' };
}
function encerraAoVivo(motivo, detalhe) {
  const sessao = aoVivo; if (!sessao) return;
  aoVivo = null;
  clearTimeout(sessao.limite);
  try { sessao.ws?.close(); } catch (e) {}
  try { sessao.proc?.disconnect(); sessao.fonte?.disconnect(); } catch (e) {}
  sessao.mic?.getTracks().forEach(t => t.stop());
  liveCala(sessao);
  try { sessao.entrada?.close(); sessao.saida?.close(); } catch (e) {}
  // As trocas faladas ficam na conversa como texto (as vazias saem).
  for (const t of iaChat) if (t.vivo) { t.fechada = true; t.pergunta = (t.pergunta || '').trim() || '🎙'; t.texto = (t.texto || '').trim(); }
  iaChat = iaChat.filter(t => !(t.vivo && t.pergunta === '🎙' && !t.texto && !t.itens.length));
  guardaConversa();
  if (motivo === 'falhou') toast('Não consegui abrir a conversa ao vivo agora. Tente de novo daqui a pouco.');
  else if (motivo === 'caiu') toast(`A conversa ao vivo caiu${detalhe ? ' (' + String(detalhe).slice(0, 80) + ')' : ''}. Toque no microfone para voltar: ele continua de onde parou.`);
  else if (motivo === 'tempo') toast('A conversa ao vivo terminou (tempo máximo). Toque no microfone para continuar.');
  desenhaBusca();
}
// Redesenha só a conversa (sem mexer na busca), várias vezes por segundo enquanto fala.
let liveDesenho = 0;
function desenhaConversaViva() {
  if (liveDesenho) return;
  liveDesenho = requestAnimationFrame(() => { liveDesenho = 0; desenhaIA(); });
}
document.addEventListener('visibilitychange', () => { if (document.hidden && aoVivo) encerraAoVivo(); });

// A fileira do topo do "Para você": o que o assistente acha, com a memória da casa.
let iaFileira = LS.get('pipoca.ia.fileira', null), iaFileiraPromessa = null;
const PEDIDO_FILEIRA = 'Monte uma lista de 10 filmes ou séries para a casa ver em seguida, a partir das anotações sobre a casa e do gosto de cada um. Nada que alguém já viu ou não quer. A frase diz em poucas palavras o porquê da lista.';
function ligaFileiraIA(forcar) {
  if (!IA_CHAVE || iaFileiraPromessa) return;
  if (!forcar && iaFileira && Date.now() - iaFileira.t < 6 * 3600e3) return;
  iaFileiraPromessa = perguntarIA(PEDIDO_FILEIRA, true).then(r => {
    const itens = (r?.itens || []).map(s => s.x).filter(temCapa);
    if (itens.length >= 4) {
      iaFileira = { t: Date.now(), frase: r.frase, itens };
      LS.set('pipoca.ia.fileira', iaFileira);
      if (aba === 'buscar') desenhaBusca();
    }
  }).catch(() => {}).finally(() => { iaFileiraPromessa = null; });
}

// ---------- Para você: porque gostou de X, do mesmo diretor, com o mesmo ator, história parecida
let pvCache = null, pvPromessa = null;
const PV_TTL = 12 * 3600e3;
const forcaSemente = r => r.status === 'visto' ? (r.nota || 0) + (reveria(r.perfil, kr(r)) ? 2 : 0) + bonusAssistido(r) * 2 : r.status === 'quero' ? 3 : 0;
function sementes() {
  return [...marc.values()].filter(r => r.perfil === eu && forcaSemente(r) >= 3)
    .sort((a, b) => forcaSemente(b) - forcaSemente(a) || String(b.atualizado).localeCompare(String(a.atualizado)))
    .slice(0, 6);
}
const SEM_PROGRAMA = [10763, 10764, 10767];
const temCapa = x => !!x && !!x.titulo && !!(x.poster || DEMO);
const daPessoa = (lista, filtro1) => lista.filter(c => (c.media_type === 'movie' || c.media_type === 'tv') && filtro1(c))
  .filter(c => !(c.genre_ids || []).some(g => SEM_PROGRAMA.includes(g)))
  .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0)).map(c => norm(c)).filter(temCapa);
async function montaParaVoce(forcar) {
  const seeds = sementes();
  const valido = c => c && c.eu === eu && c.lingua === LINGUA && Date.now() - c.t < PV_TTL && (c.fileiras.length || seeds.length <= (c.sementesN || 0));
  if (!forcar && valido(pvCache)) return pvCache;
  const salvo = LS.get('pipoca.pv.' + eu, null);
  if (!forcar && valido(salvo)) { pvCache = salvo; return pvCache; }
  if (pvPromessa) return pvPromessa;
  pvPromessa = (async () => {
    const det = [];
    await Promise.all(seeds.map(async (r, i) => {
      try { det.push({ i, r, d: await tmdb(`/${r.midia}/${r.tmdb_id}`, { append_to_response: 'credits,keywords' }) }); } catch (e) {}
    }));
    det.sort((a, b) => a.i - b.i);
    const fileiras = [];
    const tenta = async (fn) => { try { await fn(); } catch (e) {} };
    // 1. Porque gostou de X
    for (const { r } of det.slice(0, 2)) await tenta(async () => {
      const j = await tmdb(`/${r.midia}/${r.tmdb_id}/recommendations`);
      fileiras.push({ titulo: r.status === 'quero' ? 'Parecidos com ' + r.titulo : reveria(eu, kr(r)) ? 'Porque você veria ' + r.titulo + ' de novo' : 'Porque você gostou de ' + r.titulo, sub: '', itens: (j.results || []).map(z => norm(z, z.media_type || r.midia)).filter(temCapa) });
    });
    // 2. Do mesmo diretor (ou criador, nas séries)
    const dirs = new Map();
    for (const { r, d } of det) {
      const ds = r.midia === 'movie' ? (d.credits?.crew || []).filter(c => c.job === 'Director') : (d.created_by || []);
      for (const c of ds.slice(0, 2)) { const o = dirs.get(c.id) || { id: c.id, nome: c.name, n: 0, peso: 0, de: r.titulo, ordem: dirs.size }; o.n++; o.peso += forcaSemente(r); dirs.set(c.id, o); }
    }
    const dir = [...dirs.values()].sort((a, b) => b.peso - a.peso || a.ordem - b.ordem)[0];
    if (dir) await tenta(async () => {
      const j = await tmdb(`/person/${dir.id}/combined_credits`);
      fileiras.push({ titulo: 'Mais de ' + dir.nome, sub: (dir.n > 1 ? 'Dirigiu ' + dir.n + ' dos seus favoritos' : 'Quem dirigiu ' + dir.de), itens: daPessoa(j.crew || [], c => c.job === 'Director' || c.job === 'Creator') });
    });
    // 3. Com o mesmo ator (os que mais aparecem nos seus favoritos)
    const atores = new Map();
    for (const { r, d } of det) for (const [k, c] of (d.credits?.cast || []).slice(0, 5).entries()) {
      const o = atores.get(c.id) || { id: c.id, nome: c.name, n: 0, de: r.titulo, ordem: atores.size + k }; o.n++; atores.set(c.id, o);
    }
    for (const a of [...atores.values()].sort((x, y) => y.n - x.n || x.ordem - y.ordem).slice(0, 2)) await tenta(async () => {
      const j = await tmdb(`/person/${a.id}/combined_credits`);
      fileiras.push({ titulo: 'Com ' + a.nome, sub: a.n > 1 ? 'Está em ' + a.n + ' dos seus favoritos' : 'De ' + a.de, itens: daPessoa(j.cast || [], c => !/\b(self|himself|herself|themselves)\b/i.test(c.character || '')) });
    });
    // 4. História parecida (palavras-chave do enredo no TMDB)
    for (const { r, d } of det.slice(0, 2)) {
      const kws = (d.keywords?.keywords || d.keywords?.results || []).slice(0, 5).map(k => k.id);
      if (kws.length < 2) continue;
      await tenta(async () => {
        const j = await tmdb('/discover/' + r.midia, { with_keywords: kws.join('|'), sort_by: 'vote_count.desc', 'vote_count.gte': r.midia === 'movie' ? 80 : 40 });
        fileiras.push({ titulo: 'História parecida com ' + r.titulo, sub: '', itens: (j.results || []).map(z => norm(z, z.media_type || r.midia)).filter(temCapa) });
      });
    }
    // 5. Com a nota que você curte: Rotten Tomatoes perto da dos seus favoritos (vistos com 4 ou 5)
    await tenta(async () => {
      const rts = (await Promise.all(seeds.filter(r => r.status === 'visto' && (r.nota || 0) >= 4).map(r => notasExt(deRow(r))))).map(n => n && n.rt).filter(Boolean);
      if (rts.length < 2) return;
      const alvo = rts.reduce((a, b) => a + b, 0) / rts.length;
      const vistosRT = new Set(), cand = [];
      for (let i = 0; cand.length < 30 && fileiras.some(f => i < f.itens.length); i++)
        for (const f of fileiras) { const x = f.itens[i]; if (x && !minha(x) && !vistosRT.has(chave(x))) { vistosRT.add(chave(x)); cand.push(x); } }
      const com = (await Promise.all(cand.slice(0, 30).map(async x => ({ x, rt: (await notasExt(x))?.rt })))).filter(o => o.rt && o.rt >= alvo - 8);
      if (com.length < 3) return;
      fileiras.splice(Math.min(1, fileiras.length), 0, { titulo: 'Com a nota que você curte', sub: 'No Rotten Tomatoes, perto de ' + Math.round(alvo) + '%, como os seus favoritos', itens: com.sort((a, b) => Math.abs(a.rt - alvo) - Math.abs(b.rt - alvo)).map(o => o.x) });
    });
    // sem repetir títulos entre as fileiras, nem as próprias sementes
    const usados = new Set(seeds.map(r => r.midia + '|' + r.tmdb_id));
    for (const f of fileiras) f.itens = f.itens.filter(x => !usados.has(chave(x)) && (usados.add(chave(x)), true)).slice(0, 18);
    const c = { eu, lingua: LINGUA, t: Date.now(), sementesN: seeds.length, fileiras: fileiras.filter(f => f.itens.length >= 3) };
    pvCache = c; LS.set('pipoca.pv.' + eu, c);
    return c;
  })().finally(() => { pvPromessa = null; });
  return pvPromessa;
}
// itens das fileiras que entram no baralho, com o motivo escrito no cartão
function daParaVoce(ctx) {
  if (!pvCache || pvCache.eu !== eu) return [];
  const novos = [];
  for (const f of pvCache.fileiras) for (const x0 of f.itens.slice(0, 5)) {
    const x = { ...x0 };
    if (vistos.has(chave(x)) || !passa(x) || !livre(x)) continue;
    vistos.add(chave(x)); x._por = f.titulo; x._bonus = 1.5; x._p = pontua(x, ctx); novos.push(x);
  }
  return novos;
}
function ligaParaVoce(forcar) {
  return montaParaVoce(forcar).then(() => {
    const novos = daParaVoce(contexto());
    if (novos.length) {
      fila.push(...novos);
      fila = fila.slice(0, 3).concat(fila.slice(3).sort((a, b) => (b._p || 0) - (a._p || 0)));
      assinatura = ''; desenhaDeck();
    }
    if (aba === 'buscar') desenhaParaVoce();
  }).catch(() => {});
}
function desenhaParaVoce() {
  const pv = $('paraVoce');
  if (!pvCache || pvCache.eu !== eu || (!pvCache.fileiras.length && sementes().length > (pvCache.sementesN || 0))) {
    pv.innerHTML = '<h3 class="tpv">Para você</h3><p class="nada">Montando suas recomendações…</p>';
    ligaParaVoce();
    return;
  }
  ligaFileiraIA();
  const fia = iaFileira ? iaFileira.itens.filter(x => !minha(x)) : [];
  const htmlIA = fia.length >= 3 ? `<h4 class="fpv fia">${ICO_IA}O Pipoca acha que vocês vão curtir</h4>${iaFileira.frase ? `<p class="sub">${esc(iaFileira.frase)}</p>` : ''}
    <div class="fil">${fia.map(x => `<button class="pc" data-pvia="${esc(chave(x))}"><span class="th">${capaHTML(x, 'w185')}</span><b>${esc(x.titulo)}</b><small>${[x.ano, tipo(x)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')}</div>` : '';
  const fil = pvCache.fileiras.map((f, i) => [f, i, f.itens.filter(x => !minha(x))]).filter(([, , it]) => it.length >= 3);
  pv.innerHTML = '<h3 class="tpv">Para você</h3>' + htmlIA + (fil.length ? fil.map(([f, i, it]) => `<h4 class="fpv">${esc(f.titulo)}</h4>${f.sub ? `<p class="sub">${esc(f.sub)}</p>` : ''}
    <div class="fil">${it.map(x => `<button class="pc" data-pv="${i}|${esc(chave(x))}"><span class="th">${capaHTML(x, 'w185')}</span><b>${esc(x.titulo)}</b><small>${[x.ano, tipo(x)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')}</div>`).join('')
    + `<p style="text-align:center;margin:14px 0 0"><button class="chip" id="pvAtualizar">Atualizar recomendações</button></p>`
    : '<p class="nada">Dê nota 4 ou 5 ao que você já viu, ou marque "Quero ver", e as recomendações aparecem aqui.</p>');
  const at = $('pvAtualizar'); if (at) at.onclick = () => { ligaFileiraIA(true); pvCache = null; LS.set('pipoca.pv.' + eu, null); pv.innerHTML = '<h3 class="tpv">Para você</h3><p class="nada">Montando suas recomendações…</p>'; ligaParaVoce(true); };
}
$('paraVoce').addEventListener('click', e => {
  const bi = e.target.closest('[data-pvia]');
  if (bi) { const x = (iaFileira?.itens || []).find(y => chave(y) === bi.dataset.pvia); if (x) abreFicha({ ...x }); return; }
  const b = e.target.closest('[data-pv]'); if (!b || !pvCache) return;
  const [i, ...k] = b.dataset.pv.split('|'), x = (pvCache.fileiras[+i]?.itens || []).find(y => chave(y) === k.join('|'));
  if (x) abreFicha({ ...x });
});

// a lista de "veria de novo" dos outros chega quando o app volta para a tela
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !eu) return;
  try { const [r, p] = await Promise.all([B.rever(), B.proximos()]); rever = r; proximos = p; if (aba === 'casa' || aba === 'lista') desenhaAba(); } catch (e) {}
});

// ---------- Títulos já marcados: passam para o inglês uma vez (vale para a casa toda)
async function titulosEmIngles() {
  if (DEMO || titulosEmIngles.rodando) return;
  titulosEmIngles.rodando = true;
  try {
    if ((await B.lerConfig('titulos_lingua')) === LINGUA) return;
    const porTitulo = new Map();
    for (const r of marc.values()) { const k = r.midia + '|' + r.tmdb_id; if (!porTitulo.has(k)) porTitulo.set(k, []); porTitulo.get(k).push(r); }
    const novos = [], fila1 = [...porTitulo.keys()];
    const um = async k => {
      const [m, id] = k.split('|');
      try {
        const n = norm(await tmdb(`/${m}/${id}`), m);
        if (!n || !n.titulo) return;
        for (const r of porTitulo.get(k)) if (r.titulo !== n.titulo || (n.poster && r.poster !== n.poster)) novos.push({ ...r, titulo: n.titulo, poster: n.poster || r.poster });
      } catch (e) { if (e.chave) throw e; }
    };
    await Promise.all([0, 1, 2, 3].map(async () => { while (fila1.length) await um(fila1.shift()); }));
    if (novos.length) { await B.gravarVarios(novos); novos.forEach(r => marc.set(kRow(r), r)); }
    await B.gravarConfig('titulos_lingua', LINGUA);
    if (novos.length) desenhaAba();
  } catch (e) {} finally { titulosEmIngles.rodando = false; }
}

// ---------- Minha lista
const SEGS = [['quero', 'Quero ver'], ['visto', 'Já vi'], ['fora', 'Sem interesse']];
const linhaItem = (r, extra) => { const x = deRow(r); return `<button class="row" data-k="${esc(kRow(r))}"><span class="th">${capaHTML(x, 'w154')}</span><span style="flex:1"><h3>${esc(x.titulo)}</h3><p>${[x.ano, tipo(x)].filter(Boolean).map(esc).join(' · ')}</p>${extra || ''}</span></button>`; };
const estrelas = n => '★'.repeat(n) + '<span style="opacity:.25">' + '★'.repeat(5 - n) + '</span>';
function desenhaLista() {
  const meus = [...marc.values()].filter(r => r.perfil === eu);
  $('seg').innerHTML = SEGS.map(([k, t]) => `<button data-s="${k}" aria-pressed="${seg === k}">${t} (${meus.filter(r => r.status === k).length})</button>`).join('');
  const it = meus.filter(r => r.status === seg).sort((a, b) => String(b.atualizado).localeCompare(String(a.atualizado)));
  $('lista').innerHTML = it.length ? it.map(r => linhaItem(r, seg === 'quero' && proximos[eu] === r.midia + '|' + r.tmdb_id ? '<p class="stars" style="letter-spacing:0">⭐ Seu próximo na TV</p>' : seg === 'visto' ? `<p class="stars">${r.nota ? estrelas(r.nota) : '<span style="color:var(--mut);letter-spacing:0">Sem nota ainda</span>'}${reveria(eu, kr(r)) ? '<span class="rv">↻ veria de novo</span>' : ''}</p>` : '')).join('')
    : `<p class="nada">${seg === 'quero' ? 'Arraste um cartaz para a direita para guardar aqui.' : seg === 'visto' ? 'Arraste para a esquerda o que você já viu e dê sua nota.' : 'O que for para a lixeira aparece aqui, caso mude de ideia.'}</p>`;
}
$('seg').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; seg = b.dataset.s; desenhaLista(); });
const abrePorLinha = e => { const b = e.target.closest('[data-k]'); if (!b) return; const r = marc.get(b.dataset.k); if (r) abreFicha(deRow(r)); };
$('lista').addEventListener('click', abrePorLinha);

// ---------- Casa
// ---------- Nuvio no navegador (no mesmo site do Pipoca, em nuvio/)
// O Pipoca escolhe; o Nuvio é o player: abre direto na lista de fontes do filme
// (na série, do próximo episódio). No iPhone continua dentro do app do Pipoca.
const NUVIO = 'nuvio/';
function linkNuvio(midia, id, temporada = null, episodio = null, posicaoMs = 0) {
  return NUVIO + '?abrir=' + encodeURIComponent(`nuvio://detail/${midia === 'tv' ? 'series' : 'movie'}/${id}`) + '&tocar=1'
    + (midia === 'tv' && temporada != null && episodio ? `&ep=${+temporada}:${+episodio}` : '')
    + (posicaoMs > 0 ? `&pos=${Math.round(posicaoMs)}` : '');
}
// ---------- Pipoca Player (teste): o Pipoca toca sozinho, com os add-ons da conta do Nuvio.
// Liga e desliga na ficha ("Tocar no"); fica guardado neste aparelho.
const PLAYER = 'player/';
// O Pipoca Player é o padrão; o Nuvio fica para quem escolher "Tocar no: Nuvio" na ficha.
// No app Pipoca do iPhone (sem o Nuvio) é sempre o Pipoca Player.
function usaPlayer() {
  if (/PipocaApp/.test(navigator.userAgent)) return true;
  try { return localStorage.getItem('pipoca.player.usar') !== '0'; } catch (_) { return true; }
}
function linkPlayer(midia, id, temporada = null, episodio = null, posicaoMs = 0, info = {}) {
  const q = new URLSearchParams({ tipo: midia === 'tv' ? 'series' : 'movie', id });
  if (midia === 'tv' && temporada != null && episodio) { q.set('s', +temporada); q.set('e', +episodio); }
  if (posicaoMs > 0) q.set('pos', Math.round(posicaoMs));
  if (info.nome) q.set('nome', info.nome);
  if (info.ep) q.set('ep', info.ep);
  if (info.fundo && /^https:\/\/image\.tmdb\.org\//.test(info.fundo)) q.set('fundo', info.fundo);
  return PLAYER + '?' + q.toString();
}
const infoFicha = () => fichaAtual ? { nome: fichaAtual.titulo, fundo: img(fichaAtual.fundo, 'w1280'), tmdb: fichaAtual.id, poster: fichaAtual.poster || null, ano: fichaAtual.ano || null } : {};
// Cada link de tocar lembra o título, o episódio e o ponto: no modo TV o toque manda isso para a TV.
const tocarInfo = new Map();
// O que o botão de tocar abre: o Pipoca Player (se ligado), o app do Nuvio no iPhone, ou o Nuvio do navegador.
function linkTocar(midia, id, temporada = null, episodio = null, posicaoMs = 0, info = infoFicha()) {
  const href = usaPlayer() ? linkPlayer(midia, id, temporada, episodio, posicaoMs, info)
    : IOS ? linkApp(midia, id) : linkNuvio(midia, id, temporada, episodio, posicaoMs);
  tocarInfo.set(href, { midia, temporada, episodio, posMs: posicaoMs, tmdb: info.tmdb || null, titulo: info.nome || '', poster: info.poster || null, ano: info.ano || null });
  if (tocarInfo.size > 400) tocarInfo.delete(tocarInfo.keys().next().value);
  return href;
}
// Antes de ir para o Nuvio (ou o Pipoca Player), o Pipoca guarda onde estava; quando volta
// (?voltou=1), ele reabre a mesma aba e a mesma ficha.
let fichaAtual = null;
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href]');
  const destino = a ? String(a.getAttribute('href')) : '';
  if (!a || !(destino.startsWith(NUVIO) || destino.startsWith(PLAYER))) return;
  try { sessionStorage.setItem('pipoca.volta', JSON.stringify({ aba, ficha: $('fundo').hidden ? null : fichaAtual })); } catch (_) {}
}, true);
function voltouDoNuvio() {
  if (!new URLSearchParams(location.search).has('voltou')) return null;
  try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (_) {}
  try { const v = JSON.parse(sessionStorage.getItem('pipoca.volta') || 'null'); sessionStorage.removeItem('pipoca.volta'); return v || {}; } catch (_) { return {}; }
}
// No iPhone o Nuvio é o app de verdade: o botão abre o título nele (nuvio://).
// O Nuvio do navegador fica como segunda opção, para quem ainda não tem o app.
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Tela cheia em tela grande (Tesla, computador). O navegador do Tesla não deixa a página pedir
// tela cheia; ele só esconde a barra quando a página é aberta pelo link de saída do YouTube
// (youtube.com/redirect). O botão tenta o pedido normal e, se o navegador recusar, vai por lá.
(() => {
  const b = $('telaCheia');
  if (!b) return;
  const cheia = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement) || window.innerHeight >= (screen.height || 0) - 4;
  const ver = () => { b.hidden = !(window.matchMedia('(min-width:1000px) and (min-aspect-ratio:5/4)').matches && !cheia()); };
  ver();
  window.addEventListener('resize', ver);
  document.addEventListener('fullscreenchange', ver);
  const peloYoutube = () => {
    location.href = 'https://www.youtube.com/redirect?q=' + encodeURIComponent(new URL('./', location.href).href);
  };
  b.onclick = () => {
    const el = document.documentElement;
    if (/Tesla|QtCarBrowser/i.test(navigator.userAgent) || !el.requestFullscreen) return peloYoutube();
    // Alguns navegadores (o do Tesla) dizem que sim e não mudam nada: confere se a página
    // cresceu mesmo; se não, desfaz e vai pelo YouTube.
    const antes = window.innerHeight;
    el.requestFullscreen().catch(() => {});
    setTimeout(() => {
      if (window.innerHeight > antes + 40) return;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      peloYoutube();
    }, 900);
  };
})();
function linkApp(midia, id) {
  return `nuvio://meta?type=${midia === 'tv' ? 'series' : 'movie'}&id=${encodeURIComponent(id)}`;
}
const PLAY = '<svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg>';
function botoesNuvio(midia, id) {
  // No app do iPhone não tem Nuvio: só o Assistir, sem a escolha "Tocar no".
  if (/PipocaApp/.test(navigator.userAgent)) return `<a class="nuvio" id="fNuvio" href="${esc(linkPlayer(midia, id))}">${PLAY}Assistir</a>`;
  const qual = `<div class="qualplayer"><span>Tocar no</span><button data-player="0" aria-pressed="${!usaPlayer()}">Nuvio</button><button data-player="1" aria-pressed="${usaPlayer()}">Pipoca Player</button></div>`;
  if (usaPlayer()) return `<a class="nuvio" id="fNuvio" href="${esc(linkPlayer(midia, id))}">${PLAY}Assistir</a>` + qual;
  if (!IOS) return `<a class="nuvio" id="fNuvio" href="${esc(linkNuvio(midia, id))}">${PLAY}Assistir no Nuvio</a>` + qual;
  return `<a class="nuvio" id="fNuvio" href="${esc(linkApp(midia, id))}">${PLAY}Assistir no app do Nuvio</a>`
    + `<a class="nuvioweb" id="fNuvioWeb" href="${esc(linkNuvio(midia, id))}">ou no Nuvio do navegador</a>` + qual;
}
// ---------- Continuar no Nuvio
// Vem da conta do Nuvio, na nuvem: o que foi visto na TV, no iPhone ou no carro aparece aqui
// na hora. Usa o login do Nuvio do navegador, que mora neste mesmo endereço (nuvio/). Série
// com o episódio terminado mostra o próximo (ou quando ele estreia). Sem esse login, cai na
// cópia que o Nuvio do navegador guardou aqui da última vez que foi aberto.
function continuarCopia() {
  try {
    const loja = JSON.parse(localStorage.getItem('homeContinueWatchingDisplaySnapshot') || '{}') || {};
    const ultimo = Object.values(loja).filter(e => e && Array.isArray(e.items))
      .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
    if (!ultimo) return [];
    return ultimo.items.map(i => {
      const id = String(i.contentId || i.id || '').trim();
      const nome = String(i.name || i.title || '').trim();
      if (!id || !nome) return null;
      const t = String(i.contentType || i.apiType || i.type || '').toLowerCase();
      const serie = /series|tv|show/.test(t) || (i.season != null && i.episode != null);
      const ep = i.season != null && i.episode != null ? sxe(i.season, i.episode) : '';
      const prog = Number(i.durationMs) > 0 ? Math.min(1, Number(i.positionMs || 0) / Number(i.durationMs)) : 0;
      const imagem = i.landscapePoster || i.background || i.backdrop || i.episodeThumbnail || i.thumbnail || i.poster || '';
      return { id, nome, ep, prog, imagem: /^https:\/\//.test(imagem) ? imagem : '', link: (IOS ? linkApp : linkNuvio)(serie ? 'tv' : 'movie', id) };
    }).filter(Boolean).filter(i => !tiradosCont[i.id]).slice(0, 3);
  } catch (e) { return []; }
}
const sxe = (t, e) => `S${String(t).padStart(2, '0')}E${String(e).padStart(2, '0')}`;

let nuvioNuvem = null, nuvioNuvemEm = 0, nuvioLinhas = null;
const nuvioTmdb = new Map();

async function nuvioConfig() {
  if (nuvioConfig.v) return nuvioConfig.v;
  const t = await (await fetch(NUVIO + 'nuvio.env.js', { cache: 'no-cache' })).text();
  const url = /NUVIO_SUPABASE_URL:"([^"]+)"/.exec(t)?.[1], chave = /NUVIO_SUPABASE_ANON_KEY:"([^"]+)"/.exec(t)?.[1];
  if (!url || !chave) throw new Error('config do Nuvio');
  return (nuvioConfig.v = { url, chave });
}
function expiraEm(jwt) {
  try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; } catch (e) { return 0; }
}
// O login do Nuvio do navegador. Quando vence, renova e grava de volta no mesmo lugar,
// porque é a mesma sessão que o Nuvio do navegador usa.
async function nuvioLogin(cfg) {
  const ok = v => v && v !== 'null' && v !== 'undefined';
  const at = localStorage.getItem('access_token'), rt = localStorage.getItem('refresh_token');
  if (!ok(at) || localStorage.getItem('is_anonymous_session') === '1') return null;
  if (expiraEm(at) - Date.now() > 120000) return at;
  if (!ok(rt)) return null;
  const r = await fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.chave }, body: JSON.stringify({ refresh_token: rt })
  });
  if (!r.ok) return null;
  const s = await r.json();
  if (!s.access_token) return null;
  localStorage.setItem('access_token', s.access_token);
  if (s.refresh_token) localStorage.setItem('refresh_token', s.refresh_token);
  return s.access_token;
}
function perfilNuvio() {
  try { return Number(JSON.parse(localStorage.getItem('activeProfileId') || '"1"')) || 1; } catch (e) { return 1; }
}
// Cada pessoa com o seu Continuar: quem escolhe no Pipoca (Rodrigo, Carol, Gabriel) entra no perfil do
// Nuvio com o mesmo nome, se existir (o mesmo que a TV faz). O player grava o progresso nele.
let nuvioPerfis = null;
const primeiroNome = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().split(/\s+/)[0].toLowerCase();
async function perfilNuvioDaPessoa(cfg, at) {
  try {
    if (!nuvioPerfis) {
      const r = await fetch(cfg.url + '/rest/v1/rpc/sync_pull_profiles', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.chave, Authorization: 'Bearer ' + at }, body: '{}'
      });
      nuvioPerfis = r.ok ? (await r.json()).map(p => ({ indice: Number(p.profile_index), nome: String(p.name || '') })).filter(p => p.indice) : [];
    }
    const dela = eu && nuvioPerfis.find(p => primeiroNome(p.nome) && primeiroNome(p.nome) === primeiroNome(nome(eu)));
    if (dela && dela.indice !== perfilNuvio()) localStorage.setItem('activeProfileId', JSON.stringify(String(dela.indice)));
  } catch (e) {}
  return perfilNuvio();
}
// id do Nuvio (tt… do IMDb ou tmdb:…) → título no TMDB
async function nuvioTitulo(idNuvio, serie) {
  const k = idNuvio + (serie ? '|tv' : '|movie');
  if (nuvioTmdb.has(k)) return nuvioTmdb.get(k);
  const p = (async () => {
    const m = serie ? 'tv' : 'movie';
    let id = /^tmdb:(\d+)/.exec(idNuvio)?.[1];
    if (!id && /^tt\d+$/.test(idNuvio)) {
      const f = await tmdb(`/find/${idNuvio}`, { external_source: 'imdb_id' });
      id = (serie ? f.tv_results : f.movie_results)?.[0]?.id;
    }
    if (!id) return null;
    const d = await tmdb(`/${m}/${id}`);
    return { id, nome: (serie ? d.name : d.title) || '', fundo: d.backdrop_path, poster: d.poster_path || null, temporadas: d.number_of_seasons || 0 };
  })().catch(() => { nuvioTmdb.delete(k); return null; });
  nuvioTmdb.set(k, p);
  return p;
}
async function nuvioTemporada(idTmdb, temporada) {
  const k = `t${idTmdb}|${temporada}`;
  if (!nuvioTmdb.has(k)) nuvioTmdb.set(k, tmdb(`/tv/${idTmdb}/season/${temporada}`).catch(() => { nuvioTmdb.delete(k); return null; }));
  return nuvioTmdb.get(k);
}
async function nuvioItem(r) {
  const idNuvio = String(r.content_id || '').trim();
  const serie = /series|tv|show/i.test(String(r.content_type || '')) || r.season != null;
  if (!idNuvio) return null;
  const pos = Number(r.position) || 0, dur = Number(r.duration) || 0;
  const frac = dur > 0 ? Math.min(1, pos / dur) : 0;
  const t = await nuvioTitulo(idNuvio, serie);
  if (!t || !t.nome) return null;
  // No navegador o link já pede o episódio e o ponto; o app do iPhone só aceita abrir o título.
  const liga = (temporada, episodio, posMs) => linkTocar(serie ? 'tv' : 'movie', idNuvio, temporada, episodio, posMs, { nome: t.nome, fundo: img(t.fundo, 'w1280'), tmdb: t.id, poster: t.poster || null });
  if (!serie) {
    if (frac >= 0.92) return null;                       // filme terminado
    return { nome: t.nome, ep: '', prog: frac, imagem: img(t.fundo, 'w500') || '', link: liga(null, null, pos) };
  }
  let s = Number(r.season), e = Number(r.episode);
  if (!(s >= 0 && e >= 1)) return { nome: t.nome, ep: '', prog: frac, imagem: img(t.fundo, 'w500') || '', link: liga() };
  let temp = await nuvioTemporada(t.id, s);
  if (frac < 0.9) {
    const atual = temp?.episodes?.find(x => x.episode_number === e);
    return { nome: t.nome, ep: sxe(s, e), prog: frac, imagem: img(atual?.still_path, 'w300') || img(t.fundo, 'w500') || '', link: liga(s, e, pos) };
  }
  // episódio terminado: o próximo
  let prox = temp?.episodes?.find(x => x.episode_number === e + 1);
  if (!prox && s + 1 <= t.temporadas) {
    s += 1; temp = await nuvioTemporada(t.id, s);
    prox = temp?.episodes?.find(x => x.episode_number === 1);
  }
  if (!prox) return null;                                // série vista até o fim
  const hoje = new Date().toISOString().slice(0, 10);
  const estreia = prox.air_date && prox.air_date > hoje
    ? ' · estreia ' + prox.air_date.slice(8, 10) + '/' + prox.air_date.slice(5, 7) : '';
  if (!prox.air_date && !estreia) return null;           // sem data: ainda não anunciado
  return { nome: t.nome, ep: 'Próximo: ' + sxe(s, prox.episode_number) + estreia, prog: 0,
    imagem: img(prox.still_path, 'w300') || img(t.fundo, 'w500') || '', link: liga(s, prox.episode_number) };
}
let nuvioPromessa = null;
function atualizaNuvioNuvem(forcar = false) {
  if (DEMO) return Promise.resolve();
  if (nuvioPromessa) return nuvioPromessa;
  if (!forcar && Date.now() - nuvioNuvemEm < 20000) return Promise.resolve();
  nuvioPromessa = buscaNuvioNuvem().finally(() => { nuvioPromessa = null; });
  return nuvioPromessa;
}
async function buscaNuvioNuvem() {
  try {
    const cfg = await nuvioConfig();
    const at = await nuvioLogin(cfg);
    if (!at) return;
    const r = await fetch(cfg.url + '/rest/v1/rpc/sync_pull_watch_progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.chave, Authorization: 'Bearer ' + at },
      body: JSON.stringify({ p_profile_id: await perfilNuvioDaPessoa(cfg, at) })
    });
    if (!r.ok) return;
    const linhas = await r.json();
    if (!Array.isArray(linhas)) return;
    nuvioLinhas = linhas;
    // o mais recente de cada título
    const porTitulo = new Map();
    for (const l of linhas) {
      const k = String(l.content_id || '');
      if (!k) continue;
      if (!porTitulo.has(k) || Number(l.last_watched) > Number(porTitulo.get(k).last_watched)) porTitulo.set(k, l);
    }
    // Sem o que a pessoa tirou do Continuar (a não ser que tenha assistido de novo depois).
    const tir = await lerTirados();
    const ordem = [...porTitulo.values()].filter(l => !(Number(tir[String(l.content_id)]) >= Number(l.last_watched)))
      .sort((a, b) => Number(b.last_watched) - Number(a.last_watched)).slice(0, 36);
    const itens = (await Promise.all(ordem.map(l => nuvioItem(l).then(i => i && { ...i, id: String(l.content_id) }).catch(() => null))))
      .filter(Boolean).slice(0, 30);
    nuvioNuvem = itens;
    nuvioNuvemEm = Date.now();
    if (aba === 'casa' && $('nuvioCont')) desenhaNuvio(false);
  } catch (e) {}
}
// As linhas da conta (progresso de cada título e episódio), buscando de novo se estiverem velhas.
async function linhasNuvio() {
  await atualizaNuvioNuvem();
  return nuvioLinhas || [];
}
function desenhaNuvio(buscar = true) {
  const itens = nuvioNuvem || continuarCopia();
  $('nuvioCont').innerHTML = `<div class="nvtopo"><h3 class="t">Continuar</h3><a class="chip" href="${IOS ? 'nuvio://' : NUVIO}">Abrir o Nuvio</a></div>`
    + (itens.length ? `<div class="fil nv">${itens.slice(0, 15).map(i => `<a class="nvc" draggable="false" data-cid="${esc(i.id || '')}" href="${esc(i.link)}"><span class="nvi">${i.imagem ? `<img src="${esc(i.imagem)}" alt="" loading="lazy">` : ''}${i.prog ? `<i style="width:${Math.max(4, Math.round(i.prog * 100))}%"></i>` : ''}</span><b>${esc(i.nome)}</b>${i.ep ? `<small>${esc(i.ep)}</small>` : ''}</a>`).join('')}</div>`
      : '<p class="sub">Abra o Nuvio aqui uma vez e entre com a sua conta: o que vocês estão vendo aparece nesta linha.</p>');
  if (buscar) atualizaNuvioNuvem();
}

// ---------- Tirar do Continuar: segurar o card (ou o botão direito no computador).
// Fica no banco da casa por pessoa (config "tirados:<pessoa>": título → quando, em ms), e a TV lê
// o mesmo. Se a pessoa assistir de novo depois, o título volta para o Continuar.
let tiradosCont = {};
async function lerTirados() {
  if (DEMO) return tiradosCont;
  try { tiradosCont = JSON.parse((await B.lerConfig('tirados:' + eu)) || '{}') || {}; } catch (e) {}
  return tiradosCont;
}
function perguntaTirar(id, nomeTitulo) {
  abre(`<div class="box"><h3>Tirar do Continuar?</h3><p>${esc(nomeTitulo)} sai da fileira Continuar no celular, no navegador e na TV. Se alguém assistir de novo, ele volta.</p>
    <div class="lin"><button class="forte" id="bTirar">Tirar do Continuar</button><button id="fTirar">Cancelar</button></div></div>`);
  $('fTirar').onclick = fecha;
  $('bTirar').onclick = () => { fecha(); tirarDoContinuar(id); };
}
async function tirarDoContinuar(id) {
  tiradosCont[id] = Date.now();
  if (nuvioNuvem) nuvioNuvem = nuvioNuvem.filter(i => i.id !== id);
  if ($('nuvioCont')) desenhaNuvio(false);
  if (DEMO) return;
  try {
    const atual = JSON.parse((await B.lerConfig('tirados:' + eu)) || '{}') || {};
    atual[id] = tiradosCont[id];
    await B.gravarConfig('tirados:' + eu, JSON.stringify(atual));
    tiradosCont = atual;
  } catch (e) { toast('Não deu para tirar do Continuar agora'); }
}
(function segurarContinuar() {
  const box = $('nuvioCont');
  if (!box) return;
  let timer = null, segurou = false, x0 = 0, y0 = 0;
  const cancela = () => { clearTimeout(timer); timer = null; };
  const card = ev => ev.target.closest?.('.nvc[data-cid]');
  const pergunta = a => { if (a.dataset.cid) perguntaTirar(a.dataset.cid, a.querySelector('b')?.textContent || 'Este título'); };
  box.addEventListener('pointerdown', ev => {
    const a = card(ev); if (!a) return;
    segurou = false; x0 = ev.clientX; y0 = ev.clientY; cancela();
    timer = setTimeout(() => { timer = null; segurou = true; navigator.vibrate?.(15); pergunta(a); }, 550);
  });
  box.addEventListener('pointermove', ev => { if (timer && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) cancela(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => box.addEventListener(t, cancela));
  // O toque que segurou não abre o filme.
  box.addEventListener('click', ev => { if (segurou) { ev.preventDefault(); ev.stopPropagation(); segurou = false; } }, true);
  box.addEventListener('contextmenu', ev => {
    const a = card(ev); if (!a) return;
    ev.preventDefault();
    if (segurou) return;          // o toque longo já perguntou
    cancela(); segurou = true; pergunta(a);
  });
})();

// ---------- Na TV agora: a TV publica o que está passando (config "tv:agora") e o celular vira o
// controle: pausar, voltar e avançar 10 s, trocar o áudio, a legenda e o jeito dela.
let tvAgora = null;
const hmsTV = v => { v = Math.max(0, Math.round(Number(v) || 0)); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60); return h ? `${h}:${String(m).padStart(2, '0')}` : `${m} min`; };
// O relógio do filme: 1:12:40.
const relogioTV = v => { v = Math.max(0, Math.floor(Number(v) || 0)); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), sg = v % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(sg).padStart(2, '0'); };
// Onde o filme está agora: entre uma leitura e outra (5 s), o tempo anda sozinho se estiver tocando.
const posicaoTV = a => Math.min(Number(a.duracao) || Infinity, (Number(a.posicao) || 0) + (a.pausado ? 0 : Math.max(0, (Date.now() - Number(a.quando)) / 1000)));
function tvAgoraTexto() {
  const a = tvAgora; if (!a) return '';
  if (!a.titulo) return 'O Pipoca está aberto na TV, sem nada tocando. No modo TV, o play do celular vai para a TV.';
  const ep = a.temporada && a.episodio ? ` ${sxe(a.temporada, a.episodio)}` : '';
  const faixas = (l, vazio) => l?.length ? l.map(f => `[${f.id}] ${f.nome}${f.sel ? ' (ligada)' : ''}`).join('; ') : vazio;
  return `${a.titulo}${ep}, ${a.pausado ? 'pausado' : 'tocando'} em ${hmsTV(a.posicao)} de ${hmsTV(a.duracao)}. ` +
    `Áudios: ${faixas(a.audios, 'nenhum listado')}. Legendas: ${faixas(a.legendas, 'nenhuma')}`;
}

// ---------- Modo TV: quando a TV começa a tocar, o Pipoca do celular vira o controle dela.
// Ligado, o play do celular (a ficha, os episódios, o Continuar, o assistente) vai para a TV.
// Para assistir no celular, sai do modo; ele volta sozinho quando a TV tocar outra coisa.
let modoTV = false, modoTVSaiu = LS.get('pipoca.modotv.saiu', '');
const chaveTV = a => a ? `${a.imdb || a.titulo}|${a.temporada || ''}|${a.episodio || ''}` : '';
const modoTVAtivo = () => modoTV && !!tvAgora;
function entraModoTV(sozinho) {
  if (modoTV) return;
  modoTV = true; modoTVSaiu = ''; LS.set('pipoca.modotv.saiu', '');
  document.body.classList.add('modotv');
  desenhaTVAgora(); desenhaBusca();
  if (sozinho) toast(tvAgora?.titulo ? 'A TV está tocando: o Pipoca virou o controle dela.' : 'O Pipoca está aberto na TV: o play daqui vai para lá.');
}
function saiModoTV(manual) {
  if (!modoTV) return;
  modoTV = false;
  if (manual) { modoTVSaiu = chaveTV(tvAgora); LS.set('pipoca.modotv.saiu', modoTVSaiu); toast('Modo TV desligado: o play volta a ser aqui no celular.'); }
  document.body.classList.remove('modotv');
  desenhaTVAgora(); desenhaBusca();
}
// O canal ao vivo com a TV (um segredo da casa no banco, "tv:canal").
let tvAoVivo = null, tvAoVivoOk = false, tvAoVivoUltimo = 0;
async function ligaAoVivoTV() {
  if (DEMO || !eu || tvAoVivo || !B.canal) return;
  const nome = await B.lerConfig('tv:canal').catch(() => null);
  if (!nome || tvAoVivo) return;
  tvAoVivo = B.canal(nome, (ev, a) => { if (ev === 'agora' && a) { tvAoVivoUltimo = Date.now(); aplicaTVAgora(a); } }, ok => { tvAoVivoOk = ok; });
}
// A TV conta o que está passando; com o Pipoca aberto e nada tocando, ela diz só que está ali ("aberto").
const tvFresco = a => a && !a.fim && Date.now() - Number(a.quando) < (a.aberto && !a.titulo ? 45000 : 20000);
function aplicaTVAgora(a) {
  // O filme acabou ou fecharam o player: o Pipoca continua aberto na TV, sem nada tocando.
  if (a && a.fim && Date.now() - Number(a.quando) < 20000) a = { quando: a.quando, aberto: true, titulo: '' };
  tvAgora = tvFresco(a) ? a : null;
  if (tvAgora && !modoTV && chaveTV(tvAgora) !== modoTVSaiu) entraModoTV(true);
  else if (!tvAgora && modoTV) { saiModoTV(false); }
  if (!tvAgora && modoTVSaiu) { modoTVSaiu = ''; LS.set('pipoca.modotv.saiu', ''); }
  desenhaTVAgora();
}
async function lerTVAgora() {
  if (DEMO || !eu) return;
  ligaAoVivoTV();
  // Com o canal recebendo, o banco não precisa ser lido a cada 5 s.
  if (tvAoVivoOk && Date.now() - tvAoVivoUltimo < 12000) return;
  let a = null;
  try { const v = await B.lerConfig('tv:agora'); a = v ? JSON.parse(v) : null; } catch (e) { a = null; }
  aplicaTVAgora(a);
}
const ICO_PAUSA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
const ICO_PLAYTV = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
const ICO_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
const ICO_CADEADO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICO_MICTV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const imagemTV = a => a?.imagem ? (/^https?:/.test(a.imagem) ? a.imagem : img(a.imagem, 'w780')) : '';
function desenhaTVAgora() {
  const el = $('tvAgora'), barra = $('tvBarra'), a = tvAgora;
  if (el) {
    el.hidden = !a;
    el.setAttribute('aria-pressed', String(modoTVAtivo()));
    if (a) el.innerHTML = `${ICO_TV}<span>Na TV</span>${a.titulo && !a.pausado ? '<i class="tvvivo"></i>' : ''}`;
  }
  if (barra) {
    barra.hidden = !modoTVAtivo();
    if (modoTVAtivo() && !a.titulo) {
      barra.innerHTML = `<button class="tvb-main" data-tvb="abre"><span class="tvb-img tvb-logo">${ICO_TV}</span>
        <span class="tvb-txt"><b>Pipoca aberto na TV</b><small>Modo TV · o play daqui vai pra lá</small></span></button>
        <button class="tvb-ia" data-tvb="ia" aria-label="Conversar com o Pipoca">${ICO_IA}</button>`;
    } else if (modoTVAtivo()) {
      const prog = a.duracao > 0 ? Math.min(100, posicaoTV(a) / a.duracao * 100) : 0;
      const fundo = imagemTV(a);
      barra.innerHTML = `<button class="tvb-main" data-tvb="abre"><span class="tvb-img"${fundo ? ` style="background-image:url('${esc(fundo)}')"` : ''}></span>
        <span class="tvb-txt"><b>${esc(a.titulo)}${a.temporada && a.episodio ? ' · ' + sxe(a.temporada, a.episodio) : ''}</b><small>${a.pausado ? '' : '<i class="tvvivo"></i>'}Modo TV · <span data-tvrel>${relogioTV(posicaoTV(a))}</span></small></span></button>
        <button class="tvb-ia" data-tvb="ia" aria-label="Conversar com o Pipoca">${ICO_IA}</button>
        <button class="tvb-play" data-tvb="pausa" aria-label="${a.pausado ? 'Continuar na TV' : 'Pausar a TV'}">${a.pausado ? ICO_PLAYTV : ICO_PAUSA}</button>
        <i class="tvb-prog" data-tvprog style="width:${prog.toFixed(1)}%"></i>`;
    }
  }
  if ($('sheet')?.querySelector('[data-controle-tv]')) {
    if (a) desenhaControleTV(); else fecha();
  }
  if ($('resIA')?.querySelector('[data-tvconv]') || modoTVAtivo()) desenhaIA();
}
function pedidoTV(player, texto) {
  mandaPraTV({ acao: 'player', player }, false).then(ok => { if (ok && texto) toast(texto); });
}
function pausaTV() {
  const a = tvAgora; if (!a || !a.titulo) return;
  const p = !a.pausado; a.posicao = posicaoTV(a); a.quando = Date.now(); a.pausado = p;
  pedidoTV({ acao: p ? 'pausar' : 'continuar' });
  desenhaTVAgora();
}
// Os idiomas das faixas ("English · ENG", "Surround · FRE", "Portuguese · POB") em português.
const LINGUAS_TV = { eng: 'Inglês', en: 'Inglês', english: 'Inglês', por: 'Português', pob: 'Português', pt: 'Português', portuguese: 'Português', brazilian: 'Português',
  fre: 'Francês', fra: 'Francês', fr: 'Francês', french: 'Francês', spa: 'Espanhol', es: 'Espanhol', spanish: 'Espanhol', lat: 'Espanhol', ita: 'Italiano', it: 'Italiano', italian: 'Italiano',
  ger: 'Alemão', deu: 'Alemão', de: 'Alemão', german: 'Alemão', jpn: 'Japonês', ja: 'Japonês', japanese: 'Japonês', kor: 'Coreano', ko: 'Coreano', korean: 'Coreano',
  hin: 'Hindi', hi: 'Hindi', hindi: 'Hindi', chi: 'Chinês', zho: 'Chinês', zh: 'Chinês', chinese: 'Chinês', rus: 'Russo', ru: 'Russo', russian: 'Russo', ara: 'Árabe', ar: 'Árabe', arabic: 'Árabe',
  dut: 'Holandês', nld: 'Holandês', nl: 'Holandês', dutch: 'Holandês', swe: 'Sueco', sv: 'Sueco', swedish: 'Sueco', dan: 'Dinamarquês', da: 'Dinamarquês', danish: 'Dinamarquês',
  nor: 'Norueguês', no: 'Norueguês', nob: 'Norueguês', norwegian: 'Norueguês', pol: 'Polonês', pl: 'Polonês', polish: 'Polonês', tur: 'Turco', tr: 'Turco', turkish: 'Turco',
  heb: 'Hebraico', he: 'Hebraico', hebrew: 'Hebraico', tha: 'Tailandês', th: 'Tailandês', thai: 'Tailandês', fin: 'Finlandês', fi: 'Finlandês', finnish: 'Finlandês',
  gre: 'Grego', ell: 'Grego', el: 'Grego', greek: 'Grego', hun: 'Húngaro', hu: 'Húngaro', cze: 'Tcheco', ces: 'Tcheco', cs: 'Tcheco', rum: 'Romeno', ron: 'Romeno', ro: 'Romeno',
  ukr: 'Ucraniano', uk: 'Ucraniano', ind: 'Indonésio', id: 'Indonésio', vie: 'Vietnamita', vi: 'Vietnamita', tam: 'Tâmil', ta: 'Tâmil', tel: 'Telugu', te: 'Telugu' };
function linguaDaFaixa(nome) {
  const partes = String(nome || '').toLowerCase().split(/[^a-zà-ú]+/).filter(Boolean);
  for (let i = partes.length - 1; i >= 0; i--) if (LINGUAS_TV[partes[i]]) return LINGUAS_TV[partes[i]];
  return '';
}
// As faixas por idioma: um botão por língua (a ligada, ou a primeira) e o resto em "Outras".
function faixasPorLingua(lista, primeiro = []) {
  const grupos = new Map(), soltas = [];
  for (const f of lista || []) {
    const l = /forçada/i.test(f.nome) ? '' : linguaDaFaixa(f.nome);
    if (!l) { soltas.push(f); continue; }
    if (!grupos.has(l)) grupos.set(l, []);
    grupos.get(l).push(f);
  }
  const ordem = l => { const i = primeiro.indexOf(l); return i < 0 ? primeiro.length : i; };
  return { grupos: [...grupos.entries()].sort((a, b) => ordem(a[0]) - ordem(b[0]))
    .map(([lingua, fs]) => ({ lingua, f: fs.find(x => x.sel) || fs[0], sel: fs.some(x => x.sel), n: fs.length })), soltas };
}
function textoPedidoTV(p) {
  const s = Number(p.segundos) || 0;
  const lingua = v => v === 'original' ? 'original' : (LINGUAS_TV[String(v || '').toLowerCase()] || v || '').toLowerCase();
  switch (p.acao) {
    case 'inicio': return 'Voltou ao começo';
    case 'voltar': return `Voltou ${s || 30} segundos`;
    case 'avancar': return `Avançou ${s || 30} segundos`;
    case 'ir': case 'cena': return 'Foi para a cena pedida';
    case 'pausar': return 'Pausou';
    case 'continuar': return 'Continuou';
    case 'audio': return p.idioma ? (p.idioma === 'original' ? 'Áudio original' : `Áudio em ${lingua(p.idioma)}`) : 'Trocou o áudio';
    case 'faixa_legenda': return Number(p.faixa) === -1 ? 'Legenda desligada' : p.idioma ? `Legenda em ${lingua(p.idioma)}` : 'Trocou a legenda';
    default: return 'Mandado para a TV';
  }
}
// O jeito da legenda: quatro, com a amostra de cada um. Os outros saem pelo assistente.
const JEITOS_TV = [['Normal', { padrao: true }, ''], ['Amarela', { cor: 'amarelo' }, 'color:#ffe14d'], ['Maior', { tamanho: 'maior' }, 'font-size:26px'], ['Com fundo', { fundo: true }, 'background:#000;padding:0 6px;border-radius:4px']];
let ctvTodas = { au: false, le: false }, ctvJeito = -1, ctvRelogio = 0;
// O controle do filme da TV: a capa, o tempo, pausar, voltar e avançar, o áudio e a legenda por
// idioma e o jeito da legenda.
function abreControleTV() {
  if (!tvAgora) return;
  if (!modoTV) entraModoTV(false);
  ctvTodas = { au: false, le: false };
  abre('<div data-controle-tv></div>');
  $('sheet').classList.add('ctvsheet');
  desenhaControleTV();
  clearInterval(ctvRelogio);
  ctvRelogio = setInterval(() => {
    const box = $('sheet')?.querySelector('[data-controle-tv]'), a = tvAgora;
    if (!box || !a) { clearInterval(ctvRelogio); return; }
    if (!a.titulo) return;
    const pos = posicaoTV(a);
    box.querySelectorAll('[data-tvrel]').forEach(e => e.textContent = relogioTV(pos));
    const fimEm = box.querySelector('[data-tvfim]'); if (fimEm) fimEm.textContent = terminaTV(a);
    box.querySelectorAll('[data-tvprog]').forEach(e => e.style.width = (a.duracao > 0 ? Math.min(100, pos / a.duracao * 100) : 0).toFixed(1) + '%');
  }, 1000);
}
// Na pausa, como na roda da TV: quem dirigiu (e os filmes dele) e os títulos semelhantes.
const pausaExtrasCache = new Map();
let ctvExtras = null;
function extrasDaPausaTV(a) {
  const k = a?.imdb || ''; if (!k) return Promise.resolve(null);
  if (pausaExtrasCache.has(k)) return pausaExtrasCache.get(k);
  const p = (async () => {
    const f = await tmdb(`/find/${k}`, { external_source: 'imdb_id' }).catch(() => null);
    const r = f?.movie_results?.[0] ? { ...f.movie_results[0], media_type: 'movie' } : f?.tv_results?.[0] ? { ...f.tv_results[0], media_type: 'tv' } : null;
    const x = r && norm(r, r.media_type); if (!x) return null;
    const [cred, det] = await Promise.all([tmdb(`/${x.midia}/${x.id}/credits`).catch(() => null), x.midia === 'tv' ? tmdb(`/tv/${x.id}`).catch(() => null) : null]);
    let d = (cred?.crew || []).find(c => c.job === 'Director'), papel = 'dir';
    if (!d && det?.created_by?.length) { d = det.created_by[0]; papel = 'criador'; }
    const lista = async c => ((await tmdb(c).catch(() => null))?.results || []).map(i => norm(i, x.midia)).filter(Boolean);
    let sem = await lista(`/${x.midia}/${x.id}/recommendations`);
    if (sem.length < 6) sem = sem.concat(await lista(`/${x.midia}/${x.id}/similar`));
    const ja = new Set();
    sem = sem.filter(i => i.poster && i.id !== x.id && !ja.has(i.id) && ja.add(i.id)).slice(0, 12);
    return { x, dir: d ? { id: d.id, nome: d.name, foto: d.profile_path || null, papel } : null, sem };
  })();
  pausaExtrasCache.set(k, p);
  return p;
}
function desenhaPausaTV(box, a) {
  const el = box.querySelector('[data-ctvpausa]'); if (!el) return;
  extrasDaPausaTV(a).then(e => {
    if (!el.isConnected) return;
    ctvExtras = e;
    if (!e || (!e.dir && !e.sem.length)) { el.remove(); return; }
    el.innerHTML = (e.dir ? `<button class="ctv-dir" data-ctvdir>${e.dir.foto ? `<span class="ctv-dirfoto" style="background-image:url('${esc(img(e.dir.foto, 'w185'))}')"></span>` : `<span class="ctv-dirfoto">${esc(e.dir.nome.slice(0, 1))}</span>`}
        <span class="ctv-dirtxt"><small>${e.dir.papel === 'dir' ? 'Direção' : 'Criação'}</small><b>${esc(e.dir.nome)}</b><i>Ver os filmes</i></span></button>` : '')
      + (e.sem.length ? `<h4>Semelhantes</h4><div class="fil">${e.sem.map((i, n) => `<button class="pc" data-ctvsem="${n}"><span class="th">${capaHTML(i, 'w185')}</span><b>${esc(i.titulo)}</b><small>${[i.ano, tipo(i)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')}</div>` : '');
  });
}
function terminaTV(a) {
  if (!(a.duracao > 0)) return '';
  const d = new Date(Date.now() + Math.max(0, a.duracao - posicaoTV(a)) * 1000);
  return `termina às ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function desenhaControleTV() {
  const box = $('sheet')?.querySelector('[data-controle-tv]'); const a = tvAgora;
  if (!box || !a) return;
  // A TV manda o estado a cada poucos segundos: só redesenha quando algo mudou (o tempo anda sozinho),
  // para não piscar nem voltar a lista de semelhantes para o começo.
  const assin = JSON.stringify([a.titulo, a.temporada, a.episodio, !!a.pausado, a.audios, a.legendas, a.selos, a.original, a.imagem, ctvTodas, ctvJeito]);
  if (box.dataset.assin === assin) return;
  box.dataset.assin = assin;
  const topo = `<div class="ctv-topo"><button class="ctv-x" data-ctv="fecha" aria-label="Fechar o controle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      <span class="ctv-onde"><small>Na TV da sala</small><b>Modo TV ligado</b></span>
      <button class="ctv-sair" data-ctv="sair">Sair do modo TV</button></div>`;
  if (!a.titulo) {
    box.innerHTML = `<div class="ctv">${topo}
      <div class="ctv-vazio">${ICO_TV}<b>O Pipoca está aberto na TV</b><span>Nada tocando agora. Escolha um filme ou episódio aqui no celular e aperte Assistir: ele começa na TV.</span></div>
      <div class="ctv-perg"><button class="ctv-pergtxt" data-ctv="perg">${ICO_IA}<span>Pergunte ou mande na TV…</span></button><button class="ctv-mic" data-ctv="vivo" aria-label="Falar com o Pipoca ao vivo">${ICO_MICTV}</button></div></div>`;
    return;
  }
  const pos = posicaoTV(a), prog = a.duracao > 0 ? Math.min(100, pos / a.duracao * 100) : 0;
  const fundo = imagemTV(a);
  const original = LINGUAS_TV[String(a.original || '').toLowerCase()] || '';
  const au = faixasPorLingua(a.audios, [original]), le = faixasPorLingua(a.legendas, ['Português', 'Inglês']);
  const nenhumaLegenda = !(a.legendas || []).some(f => f.sel);
  const botao = (cls, dado, sel, txt) => `<button class="${cls}" ${dado} aria-pressed="${sel}">${txt}</button>`;
  const audios = au.grupos.map(g => botao('ctv-op', `data-au="${g.f.id}"`, g.sel, esc(g.lingua) + (g.lingua === original ? '<small>original</small>' : '')));
  if (au.soltas.length || au.grupos.some(g => g.n > 1)) audios.push(botao('ctv-op', 'data-todas="au"', ctvTodas.au, 'Outras'));
  const legendas = [botao('ctv-op', 'data-le="-1"', nenhumaLegenda, 'Desligada')].concat(le.grupos.map(g => botao('ctv-op', `data-le="${g.f.id}"`, g.sel, esc(g.lingua))));
  if (le.soltas.length || le.grupos.some(g => g.n > 1)) legendas.push(botao('ctv-op', 'data-todas="le"', ctvTodas.le, 'Outras'));
  const todas = (lista, tipo) => `<div class="ctv-todas">${(lista || []).map(f => botao('ctv-op', `data-${tipo}="${f.id}"`, !!f.sel, esc(f.nome))).join('')}</div>`;
  const selos = (a.selos || []).map(x => `<span class="ctv-selo${x.on ? '' : ' apagado'}">${esc(x.t)}</span>`).join('');
  box.innerHTML = `<div class="ctv">
    ${topo}
    <div class="ctv-capa"${fundo ? ` style="background-image:url('${esc(fundo)}')"` : ''}><div class="ctv-capatxt">
      <b class="ctv-tit">${esc(a.titulo)}</b>${a.temporada && a.episodio ? `<span class="ctv-ep">${sxe(a.temporada, a.episodio)}</span>` : ''}
      ${selos ? `<div class="ctv-selos">${selos}</div>` : ''}</div></div>
    <div class="ctv-tempo"><div class="ctv-barra"><i data-tvprog style="width:${prog.toFixed(1)}%"></i></div>
      <div class="ctv-horas"><span data-tvrel>${relogioTV(pos)}</span><span data-tvfim>${terminaTV(a)}</span><span>${relogioTV(a.duracao)}</span></div></div>
    <div class="ctv-botoes">
      <button class="ctv-10" data-tv="voltar" aria-label="Voltar 10 segundos"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v5h5"/></svg><small>10</small></button>
      <button class="ctv-play" data-tv="pausa" aria-label="${a.pausado ? 'Continuar' : 'Pausar'}">${a.pausado ? ICO_PLAYTV : ICO_PAUSA}</button>
      <button class="ctv-10" data-tv="avancar" aria-label="Avançar 10 segundos"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v5h-5"/></svg><small>10</small></button>
    </div>
    ${a.pausado ? '<div class="ctv-pausa" data-ctvpausa><p class="sub">Carregando o diretor e os semelhantes…</p></div>' : ''}
    <h4>Áudio</h4><div class="ctv-ops${audios.length <= 3 ? ' seg' : ''}">${audios.join('') || '<span class="sub">Uma faixa só.</span>'}</div>${ctvTodas.au ? todas(a.audios, 'au') : ''}
    <h4>Legenda</h4><div class="ctv-ops">${legendas.join('')}</div>${ctvTodas.le ? todas(a.legendas, 'le') : ''}
    <h4>Jeito da legenda</h4><div class="ctv-jeitos">${JEITOS_TV.map((j, i) => `<button class="ctv-jeito" data-es="${i}" aria-pressed="${ctvJeito === i}"><span style="${j[2]}">Aa</span><small>${j[0]}</small></button>`).join('')}</div>
    <div class="ctv-perg"><button class="ctv-pergtxt" data-ctv="perg">${ICO_IA}<span>Pergunte ou mande na TV…</span></button><button class="ctv-mic" data-ctv="vivo" aria-label="Falar com o Pipoca ao vivo">${ICO_MICTV}</button></div>
  </div>`;
  if (a.pausado) desenhaPausaTV(box, a);
}
function cliqueControleTV(e) {
  const box = e.target.closest('[data-controle-tv]'); if (!box) return;
  const a = tvAgora; if (!a) return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ctv === 'fecha') { fecha(); return; }
  if (b.hasAttribute('data-ctvdir') && ctvExtras?.dir) { const d = ctvExtras.dir; abrePessoa(d.id, d.nome, d.papel === 'dir' ? 'dir' : 'criador'); return; }
  if (b.dataset.ctvsem != null && ctvExtras?.sem) { abreFicha({ ...ctvExtras.sem[+b.dataset.ctvsem] }); return; }
  if (b.dataset.ctv === 'sair') { fecha(); saiModoTV(true); return; }
  if (b.dataset.ctv === 'perg') { abreConversa(); return; }
  if (b.dataset.ctv === 'vivo') { abreConversa(true); return; }
  if (b.dataset.tv === 'voltar') { pedidoTV({ acao: 'voltar', segundos: 10 }); a.posicao = Math.max(0, posicaoTV(a) - 10); a.quando = Date.now(); desenhaControleTV(); return; }
  if (b.dataset.tv === 'avancar') { pedidoTV({ acao: 'avancar', segundos: 10 }); a.posicao = posicaoTV(a) + 10; a.quando = Date.now(); desenhaControleTV(); return; }
  if (b.dataset.tv === 'pausa') { pausaTV(); return; }
  if (b.dataset.todas) { ctvTodas[b.dataset.todas] = !ctvTodas[b.dataset.todas]; desenhaControleTV(); return; }
  if (b.dataset.au != null) {
    const id = Number(b.dataset.au); if ((a.audios || []).find(f => f.id === id)?.sel) return;
    (a.audios || []).forEach(f => f.sel = f.id === id);
    pedidoTV({ acao: 'audio', faixa: id }, 'Trocando o áudio na TV.'); desenhaControleTV(); return;
  }
  if (b.dataset.le != null) {
    const id = Number(b.dataset.le);
    (a.legendas || []).forEach(f => f.sel = f.id === id);
    pedidoTV({ acao: 'faixa_legenda', faixa: id }, id < 0 ? 'Desligando a legenda na TV.' : 'Trocando a legenda na TV.'); desenhaControleTV(); return;
  }
  if (b.dataset.es != null) {
    const i = Number(b.dataset.es); ctvJeito = i; desenhaControleTV();
    legendaPedida(JEITOS_TV[i][1]).then(l => { if (l) mandaPraTV({ acao: 'legenda', legenda: l.p }, false).then(ok => { if (ok) toast('Legenda na TV: ' + l.texto + '.'); }); });
  }
}
$('sheet').addEventListener('click', cliqueControleTV);
// O play no modo TV: o que tocaria aqui vai para a TV (outro filme, outro episódio, o Continuar).
document.addEventListener('click', e => {
  if (!modoTVAtivo()) return;
  const link = e.target.closest?.('a[href]'); if (!link) return;
  const href = String(link.getAttribute('href'));
  let i = tocarInfo.get(href);
  if (!i && href.startsWith(PLAYER)) {
    // O botão de Assistir do app do iPhone vem sem passar pelo linkTocar: lê o próprio link.
    try {
      const q = new URL(href, location.href).searchParams;
      i = { midia: q.get('tipo') === 'series' ? 'tv' : 'movie', temporada: Number(q.get('s')) || null, episodio: Number(q.get('e')) || null, posMs: Number(q.get('pos')) || 0, ...(() => { const f = infoFicha(); return { tmdb: f.tmdb || null, titulo: f.nome || q.get('nome') || '', poster: f.poster || null, ano: f.ano || null }; })() };
    } catch (_) { i = null; }
  }
  if (!i) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!i.tmdb) { toast('Esse eu não consigo mandar pra TV. Saia do modo TV para assistir aqui.'); return; }
  const titulo = { midia: i.midia === 'tv' ? 'tv' : 'movie', id: Number(i.tmdb), titulo: i.titulo || '', ano: Number(i.ano) || null, poster: i.poster || null };
  mandaPraTV({ acao: 'tocar', titulo, temporada: i.temporada || null, episodio: i.episodio || null, segundos: i.posMs > 0 ? Math.round(i.posMs / 1000) : null }, false)
    .then(ok => { if (ok) toast(`Mandei pra TV: ${i.titulo}${i.temporada && i.episodio ? ' ' + sxe(i.temporada, i.episodio) : ''}.`); });
  fecha();
}, true);
(function ligaTVAgora() {
  const el = $('tvAgora'); if (!el) return;
  el.onclick = abreControleTV;
  $('tvBarra')?.addEventListener('click', e => {
    const b = e.target.closest('[data-tvb]'); if (!b) return;
    if (b.dataset.tvb === 'abre') abreControleTV();
    else if (b.dataset.tvb === 'pausa') pausaTV();
    else if (b.dataset.tvb === 'ia') abreConversa();
  });
  setInterval(() => { if (!document.hidden) lerTVAgora(); }, 5000);
  // O relógio da barrinha anda sozinho entre uma leitura e outra.
  setInterval(() => {
    const a = tvAgora; if (!a || !a.titulo || !modoTV || document.hidden) return;
    const pos = posicaoTV(a);
    document.querySelectorAll('#tvBarra [data-tvrel], #resIA [data-tvrel]').forEach(x => x.textContent = relogioTV(pos));
    document.querySelectorAll('#tvBarra [data-tvprog], #resIA [data-tvprog]').forEach(x => x.style.width = (a.duracao > 0 ? Math.min(100, pos / a.duracao * 100) : 0).toFixed(1) + '%');
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) lerTVAgora(); });
  setTimeout(lerTVAgora, 1500);
})();

function desenhaCasa() {
  desenhaNuvio();
  const rows = [...marc.values()];
  $('gente').innerHTML = perfis.map(p => {
    const n = s => rows.filter(r => r.perfil === p.id && r.status === s).length;
    return `<div class="pessoa">${av(p.id)}<b>${esc(p.nome)}</b><span>${n('quero')} quer ver · ${n('visto')} viu</span></div>`;
  }).join('');
  const grupos = new Map();
  for (const r of rows) { const k = r.midia + '|' + r.tmdb_id; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); }
  // Pra rever juntos: o que todo mundo da casa viu e veria de novo
  const todos = perfis.length >= 2 && perfis.length;
  const rv = !todos ? [] : [...grupos.entries()].filter(([k]) => perfis.every(p => reveria(p.id, k)))
    .map(([k, g]) => [g, g.reduce((s, r) => s + (r.nota || 0), 0) / g.length])
    .sort((a, b) => b[1] - a[1]);
  $('rever').innerHTML = rv.length ? rv.map(([g]) => linhaItem(g[0], `<span class="avs">${g.map(r => av(r.perfil)).join('')}</span>`)).join('')
    : `<p class="nada">Quando ${perfis.length === 3 ? 'os 3' : 'todos'} marcarem ↻ Veria de novo no mesmo filme ou série, ele aparece aqui.</p>`;
  const jt = [...grupos.values()].map(g => [g, g.filter(r => r.status === 'quero')]).filter(([, q]) => q.length >= 2).sort((a, b) => b[1].length - a[1].length);
  $('juntos').innerHTML = jt.length ? jt.map(([, q]) => linhaItem(q[0], `<span class="avs">${q.map(r => av(r.perfil)).join('')}</span>`)).join('')
    : '<p class="nada">Quando duas pessoas quiserem o mesmo título, ele aparece aqui.</p>';
  const rk = [...grupos.values()].map(g => { const ns = g.filter(r => r.nota); return [ns, ns.length ? ns.reduce((s, r) => s + r.nota, 0) / ns.length : 0]; })
    .filter(([ns]) => ns.length).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 50);
  $('ranking').innerHTML = rk.length ? rk.map(([ns, m]) => {
    const r = ns[0], x = deRow(r);
    return `<button class="row" data-k="${esc(kRow(r))}"><span class="th">${capaHTML(x, 'w154')}</span><span style="flex:1"><h3>${esc(x.titulo)}</h3><p>${esc(ns.map(y => nome(y.perfil) + ' ' + y.nota).join(' · '))}</p><span class="bar"><i style="width:${m / 5 * 100}%"></i></span></span><span class="nota">${m.toFixed(1).replace('.', ',')}</span></button>`;
  }).join('') : '<p class="nada">As notas que vocês derem aparecem aqui, do melhor para o pior.</p>';
}
$('v-casa').addEventListener('click', abrePorLinha);



// ---------- Roleta: sorteia de quem é a vez e um título da lista "Quero ver" dessa pessoa
let roda = 0;
function abreRoleta() {
  let part = perfis.map(p => p.id).filter(id => grupo().length > 1 ? grupo().includes(id) : true);
  const lista = pid => [...marc.values()].filter(r => r.perfil === pid && r.status === 'quero' &&
    part.every(q => q === pid || !['visto', 'fora'].includes(marc.get(q + '|' + r.midia + '|' + r.tmdb_id)?.status)));
  const desenha = () => {
    const comLista = part.filter(pid => lista(pid).length);
    const n = comLista.length;
    const fatias = n === 1 ? `<circle cx="100" cy="100" r="96" fill="${perfil(comLista[0]).cor}"/>`
      : comLista.map((pid, i) => {
        const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2, am = (a0 + a1) / 2;
        const P = a => [100 + 96 * Math.cos(a), 100 + 96 * Math.sin(a)];
        const [x0, y0] = P(a0), [x1, y1] = P(a1);
        return `<path d="M100 100 L${x0.toFixed(1)} ${y0.toFixed(1)} A96 96 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}Z" fill="${perfil(pid).cor}" style="stroke:var(--bg)" stroke-width="2"/>
          <text x="${(100 + 58 * Math.cos(am)).toFixed(1)}" y="${(100 + 58 * Math.sin(am)).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-family="Anton,Impact,sans-serif" font-size="${n > 3 ? 15 : 19}" fill="#1a0a10">${esc(nome(pid))}</text>`;
      }).join('');
    abre(`<div class="box"><h3>Sorteio da noite</h3><p>Quem está participando? Cada um entra com a lista "Quero ver", sem o que alguém daqui já viu.</p>
      <div class="lin">${perfis.map(p => `<button class="chip" data-r="${esc(p.id)}" aria-pressed="${part.includes(p.id)}">${esc(p.nome)} (${part.includes(p.id) ? lista(p.id).length : '–'})</button>`).join('')}</div>
      ${n ? `<div class="roda"><div class="seta"></div><svg id="rodaSvg" viewBox="0 0 200 200" style="transform:rotate(${roda}deg)">${fatias}<circle cx="100" cy="100" r="16" style="fill:var(--bg)"/></svg></div>
      <div id="resultado"></div>
      <div class="lin"><button class="forte" id="bGirar">Girar a roleta</button><button id="fRol">Fechar</button></div>`
      : `<p class="nada">Ninguém escolhido tem títulos em "Quero ver" ainda. Arraste alguns cartazes para a direita primeiro.</p><div class="lin"><button id="fRol">Fechar</button></div>`}</div>`);
    $('fRol').onclick = fecha;
    $('sheet').querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      const id = b.dataset.r; part = part.includes(id) ? part.filter(x => x !== id) : part.concat(id); desenha();
    });
    const g = $('bGirar'); if (!g) return;
    g.onclick = () => {
      g.disabled = true;
      const i = Math.floor(Math.random() * n), pid = comLista[i], centro = (i + .5) * 360 / n;
      roda = roda - (roda % 360) + 360 * 5 + (360 - centro);
      const svg = $('rodaSvg'); svg.style.transform = `rotate(${roda}deg)`;
      let feito = false;
      const mostra1 = () => {
        if (feito || !$('resultado')) return; feito = true;
        const opcoes = lista(pid); const r = opcoes[Math.floor(Math.random() * opcoes.length)];
        const x = deRow(r);
        $('resultado').innerHTML = `<p style="margin:0;color:var(--ink);font-weight:800;font-size:19px">Vez de ${esc(nome(pid))}!</p>
          <button class="ganhou" id="vencedor" style="width:100%"><span class="th">${capaHTML(x, 'w154')}</span><span><h3 style="font:400 26px/1.05 var(--disp)">${esc(x.titulo)}</h3><p style="margin:4px 0 0;color:var(--mut)">${[x.ano, tipo(x)].filter(Boolean).map(esc).join(' · ')} · toque para ver a ficha</p></span></button>
          ${opcoes.length > 1 ? '<div class="lin" style="margin-bottom:10px"><button id="outroTit">Outro título de ' + esc(nome(pid)) + '</button></div>' : ''}`;
        $('vencedor').onclick = () => abreFicha(x);
        const o = $('outroTit'); if (o) o.onclick = () => { feito = false; mostra1(); };
        g.disabled = false; g.textContent = 'Girar de novo';
      };
      svg.addEventListener('transitionend', mostra1, { once: true });
      setTimeout(mostra1, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 4500);
    };
  };
  desenha();
}
$('bRoleta').onclick = abreRoleta;

// ---------- Noite de filme: cada um vota nos mesmos cards no próprio celular.
// Quando todo mundo curte o mesmo, é o filme da noite (a TV mostra sozinha). Sem match, a roleta
// escolhe entre os mais curtidos. Tudo no banco da casa (config): "noite" (os cards),
// "noite:voto:<perfil>" (os votos de cada um) e "noite:resultado" (o que a roleta escolheu).
const DURACOES = [['', 'Qualquer duração', 0], ['100', 'Até 1h40', 100], ['120', 'Até 2h', 120]];
const TIPOS_NOITE = [['filme', 'Filmes'], ['serie', 'Séries'], ['tudo', 'Os dois']];
let noiteEstado = null, noiteMeus = {}, noiteGravar = null, noiteTimer = null, noiteRoleta = false;

function lerNoite(rows) {
  const ler = v => { try { return JSON.parse(v); } catch (e) { return null; } };
  const por = Object.fromEntries(rows.map(r => [r.chave, r.valor]));
  const noite = ler(por.noite);
  if (!noite || !noite.id || !Array.isArray(noite.cards) || Date.now() - Date.parse(noite.criada) > 6 * 3600e3 || por['noite:fim'] === noite.id) return null;
  const votos = {};
  for (const [k, v] of Object.entries(por)) {
    if (!k.startsWith('noite:voto:')) continue;
    const o = ler(v); if (o && o.noite === noite.id && o.v) votos[k.slice(11)] = o.v;
  }
  const res = ler(por['noite:resultado']);
  return { noite, votos, resultado: res && res.noite === noite.id ? res : null };
}
const noiteMatch = e => e.noite.cards.find(c => e.noite.quem.every(pid => e.votos[pid]?.[c.k] === 1)) || null;
const noiteEscolhido = e => noiteMatch(e) || (e.resultado && e.noite.cards.find(c => c.k === e.resultado.k)) || null;
const noiteFeito = (e, pid) => Object.keys(e.votos[pid] || {}).length >= e.noite.cards.length;
const noiteTodosFeitos = e => e.noite.quem.every(pid => noiteFeito(e, pid));
const cartaX = c => deRow({ midia: c.midia, tmdb_id: c.id, titulo: c.titulo, ano: c.ano, poster: c.poster });

async function buscaNoite() {
  try { noiteEstado = lerNoite(await B.noiteLer()); } catch (e) { return noiteEstado; }
  // Visita nova votando: busca os nomes.
  if (noiteEstado?.noite.quem.some(pid => String(pid).startsWith('v:') && !visitasAtivas.some(v => (v.pessoas || []).some(p => p.id === pid)))) await carregaVisitas();
  if (noiteEstado) noiteMeus = { ...(noiteEstado.votos[eu] || {}), ...noiteMeus };
  desenhaPilulaNoite();
  return noiteEstado;
}
// Um aviso pequeno no alto, à direita, enquanto a noite está rolando e você ainda não votou em
// tudo; e, quando sai o filme, até você ver qual foi (depois some: a noite continua no botão da Casa).
const noiteVista = () => LS.get('pipoca.noite.vista', '');
function desenhaPilulaNoite() {
  let p = $('pilulaNoite');
  if (!p) { p = document.createElement('button'); p.id = 'pilulaNoite'; p.className = 'pilulaNoite'; p.onclick = abreNoite; document.body.appendChild(p); }
  const e = noiteEstado;
  const falta = e && e.noite.quem.includes(eu) && !noiteEscolhido(e) && Object.keys(noiteMeus).length < e.noite.cards.length;
  let saiu = e && noiteEscolhido(e) && noiteVista() !== e.noite.id;
  if (saiu) {
    const desde = LS.get('pipoca.noite.saiuEm', null);
    if (!desde || desde.id !== e.noite.id) LS.set('pipoca.noite.saiuEm', { id: e.noite.id, t: Date.now() });
    else if (Date.now() - desde.t > 20 * 60000) saiu = false;
  }
  p.hidden = !(falta || saiu) || !$('fundo').hidden;
  p.textContent = saiu ? '🍿 Saiu o filme da noite!' : '🍿 Noite de filme: vote!';
}
setInterval(() => { if (!document.hidden && perfis.length && !$('telaApp').hidden) buscaNoite(); }, 20000);

async function montaCartas(f) {
  const G = f.genero && GENERO[f.genero];
  const midias = f.tipo === 'filme' ? ['movie'] : f.tipo === 'serie' ? ['tv'] : ['movie', 'tv'];
  const bloqueado = (m, id) => f.quem.some(pid => ['visto', 'fora'].includes(marc.get(pid + '|' + m + '|' + id)?.status));
  const passaG = (m, generos) => !G || (G[m] && (generos || []).includes(Number(G[m])));
  const vistos = new Set(), cartas = [];
  const poe = (m, id, titulo, poster, ano) => {
    const k = m + '|' + id; if (vistos.has(k) || bloqueado(m, id) || f.excluir?.has(k)) return;
    vistos.add(k); cartas.push({ k, midia: m, id, titulo, poster: poster || null, ano: ano || null });
  };
  const curto = async (m, id) => {
    if (!f.dur || m !== 'movie') return true;
    try { const d = await tmdb('/movie/' + id); return !d.runtime || d.runtime <= f.dur; } catch (e) { return true; }
  };
  // Primeiro, o que vocês já querem ver (das listas de quem está na noite)
  const daLista = [...marc.values()].filter(r => f.quem.includes(r.perfil) && r.status === 'quero' && midias.includes(r.midia) && passaG(r.midia, r.generos))
    .sort(() => Math.random() - .5);
  for (const r of daLista) { if (cartas.length >= 10) break; if (await curto(r.midia, r.tmdb_id)) poe(r.midia, r.tmdb_id, r.titulo, r.poster, r.ano); }
  // Depois, sugestões populares e bem avaliadas com os mesmos filtros
  const mais = !!f.excluir?.size, tentativas = mais ? 12 : 6;
  for (let tentativa = 0; cartas.length < 20 && tentativa < tentativas; tentativa++) {
    const m = midias[tentativa % midias.length];
    const params = { sort_by: tentativa % 3 === 2 ? 'vote_average.desc' : tentativa < 2 ? 'popularity.desc' : 'vote_count.desc', 'vote_count.gte': m === 'movie' ? 400 : 150, include_adult: false, page: 1 + Math.floor(Math.random() * (mais ? 8 : 3)) };
    if (G && G[m]) params.with_genres = G[m]; else if (G) continue;
    if (m === 'tv') params.without_genres = SEMTV.join(',');
    if (m === 'movie' && f.dur) params['with_runtime.lte'] = f.dur;
    let r; try { r = await tmdb('/discover/' + m, params); } catch (e) { continue; }
    for (const x of (r.results || []).sort(() => Math.random() - .5)) {
      if (cartas.length >= 20) break;
      const d = (m === 'movie' ? x.release_date : x.first_air_date) || '';
      poe(m, x.id, (m === 'movie' ? x.title : x.name) || '', x.poster_path, d ? +d.slice(0, 4) : null);
    }
  }
  return cartas.sort(() => Math.random() - .5);
}

async function abreNoite() {
  clearInterval(noiteTimer);
  abre('<div class="box"><h3>Noite de filme</h3><p>Carregando…</p></div>');
  // A ficha aberta daqui ganha o ‹ que volta para a noite.
  telaAtual = { noite: true };
  await buscaNoite();
  desenhaNoite();
  noiteTimer = setInterval(async () => {
    if ($('fundo').hidden || !$('noiteTela')) { clearInterval(noiteTimer); desenhaPilulaNoite(); return; }
    const antes = JSON.stringify(noiteEstado);
    await buscaNoite();
    if (JSON.stringify(noiteEstado) !== antes) desenhaNoite();
  }, 3000);
}

function desenhaNoite() {
  const e = noiteEstado;
  if (!e) return desenhaComecarNoite();
  if (!e.noite.quem.includes(eu)) {
    abre(`<div class="box" id="noiteTela"><h3>Noite de filme rolando</h3><p>Você não está nessa noite. Quer entrar?</p>${placarNoite(e)}
      <div class="lin"><button class="forte" id="nEntrar">Entrar na noite</button><button id="nFechar">Fechar</button></div></div>`);
    $('nFechar').onclick = fecha;
    $('nEntrar').onclick = async () => { e.noite.quem.push(eu); try { await B.gravarConfig('noite', JSON.stringify(e.noite)); } catch (err) { falhou(); } desenhaNoite(); };
    return;
  }
  const escolhido = noiteEscolhido(e);
  if (escolhido) return desenhaFilmeDaNoite(e, escolhido);
  const falta = e.noite.cards.filter(c => noiteMeus[c.k] === undefined);
  if (falta.length) return desenhaVotoNoite(e, falta[0], e.noite.cards.length - falta.length);
  if (noiteTodosFeitos(e)) return semMatchNoite(e);
  abre(`<div class="box" id="noiteTela"><h3>Pronto! 🍿</h3><p>Agora é esperar os outros terminarem. Se todo mundo curtir o mesmo, ele aparece aqui e na TV.</p>${placarNoite(e)}
    <p class="dicaNoite">Não gostou de nenhum? Traga mais 20 para todo mundo votar.</p>
    <div class="lin"><button id="nMais">Mais 20 filmes</button><button id="nFechar">Fechar</button></div></div>`);
  $('nFechar').onclick = fecha;
  $('nMais').onclick = () => maisCartasNoite(e, $('nMais'));
}

// "Mais 20": a mesma noite ganha mais 20 cards (sem repetir), e todo mundo continua votando.
async function maisCartasNoite(e, botao) {
  if (botao) { botao.disabled = true; botao.textContent = 'Separando mais cards…'; }
  const f = { quem: e.noite.quem, tipo: 'filme', genero: '', dur: 0, ...(e.noite.filtros || {}) };
  const novas = await montaCartas({ ...f, excluir: new Set(e.noite.cards.map(c => c.k)) });
  if (!novas.length) { toast('Não achei mais títulos com esses filtros. Que tal outra noite, com outro gênero?'); desenhaNoite(); return; }
  try {
    const agora = lerNoite(await B.noiteLer());
    const base = agora && agora.noite.id === e.noite.id ? agora.noite : e.noite;
    const ja = new Set(base.cards.map(c => c.k));
    const noite = { ...base, cards: [...base.cards, ...novas.filter(c => !ja.has(c.k))] };
    await B.gravarConfig('noite', JSON.stringify(noite));
    // Se a roleta já tinha escolhido, a escolha cai: a votação continua com os cards novos.
    if (agora?.resultado) await B.gravarConfig('noite:resultado', JSON.stringify({ noite: '' }));
    noiteRoleta = false;
    LS.set('pipoca.noite.vista', '');
  } catch (err) { falhou(); }
  await buscaNoite();
  desenhaNoite();
}

function placarNoite(e) {
  return `<div class="placar">${e.noite.quem.map(pid => `<div>${av(pid)}<b>${esc(nome(pid))}</b><span>${Object.keys(pid === eu ? noiteMeus : (e.votos[pid] || {})).length}/${e.noite.cards.length}</span></div>`).join('')}</div>`;
}

function desenhaComecarNoite() {
  const f = { quem: perfis.map(p => p.id), tipo: 'filme', genero: '', dur: 0 };
  const desenha = () => {
    abre(`<div class="box" id="noiteTela"><h3>Noite de filme</h3>
      <p>Cada um vota nos mesmos 20 cards no próprio celular. Quando todo mundo curtir o mesmo, ele aparece aqui e na TV.</p>
      <p class="rot">Quem vai assistir</p><div class="lin">${perfis.map(p => `<button class="chip" data-q="${esc(p.id)}" aria-pressed="${f.quem.includes(p.id)}">${esc(p.nome)}</button>`).join('')}</div>
      <p class="rot">O quê</p><div class="lin">${TIPOS_NOITE.map(([k, t]) => `<button class="chip" data-t="${k}" aria-pressed="${f.tipo === k}">${t}</button>`).join('')}</div>
      <p class="rot">Gênero</p><div class="lin">${GENEROS.map(([k, t]) => `<button class="chip" data-g="${k}" aria-pressed="${f.genero === k}">${t}</button>`).join('')}</div>
      ${f.tipo === 'serie' ? '' : `<p class="rot">Duração do filme</p><div class="lin">${DURACOES.map(([k, t, n]) => `<button class="chip" data-d="${n}" aria-pressed="${f.dur === n}">${t}</button>`).join('')}</div>`}
      <div class="lin" style="margin-top:16px"><button class="forte" id="nComecar"${f.quem.length < 2 ? ' disabled' : ''}>Começar a noite</button><button id="nFechar">Fechar</button></div></div>`);
    const sh = $('sheet');
    sh.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const id = b.dataset.q; f.quem = f.quem.includes(id) ? f.quem.filter(x => x !== id) : f.quem.concat(id); desenha(); });
    sh.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { f.tipo = b.dataset.t; desenha(); });
    sh.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { f.genero = b.dataset.g; desenha(); });
    sh.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { f.dur = +b.dataset.d; desenha(); });
    $('nFechar').onclick = fecha;
    $('nComecar').onclick = async () => {
      const bt = $('nComecar'); bt.disabled = true; bt.textContent = 'Separando os cards…';
      const cards = await montaCartas(f);
      if (cards.length < 4) { toast('Achei poucos títulos com esses filtros. Tente outro gênero.'); desenha(); return; }
      const noite = { id: Date.now().toString(36), criada: new Date().toISOString(), quem: f.quem, filtros: { tipo: f.tipo, genero: f.genero, dur: f.dur }, cards };
      try { await B.gravarConfig('noite', JSON.stringify(noite)); } catch (err) { falhou(); desenha(); return; }
      noiteMeus = {}; noiteRoleta = false;
      noiteEstado = { noite, votos: {}, resultado: null };
      desenhaNoite();
    };
  };
  desenha();
}

function desenhaVotoNoite(e, c, feitos) {
  const x = cartaX(c);
  const vota = v => {
    noiteMeus[c.k] = v;
    clearTimeout(noiteGravar);
    const dados = JSON.stringify({ noite: e.noite.id, v: noiteMeus });
    noiteGravar = setTimeout(() => B.gravarConfig('noite:voto:' + eu, dados).catch(falhou), 250);
    e.votos[eu] = { ...noiteMeus };
    desenhaNoite();
  };
  // Marcou como "Já vi" (ou "Sem interesse") na ficha: conta como "Passo" e vai para o próximo.
  const meu = minha(x);
  if (meu && (meu.status === 'visto' || meu.status === 'fora') && noiteMeus[c.k] == null) {
    toast(`${c.titulo}: ${meu.status === 'visto' ? 'você já viu' : 'sem interesse'}, foi para o próximo.`);
    vota(0);
    return;
  }
  abre(`<div class="box" id="noiteTela"><p class="rot">Noite de filme · ${feitos + 1} de ${e.noite.cards.length}</p>
    <button class="cartaNoite" id="nCapa" aria-label="Abrir a ficha de ${esc(c.titulo)}">${capaHTML(x, 'w342')}</button>
    <p class="dicaNoite">Arraste para a direita se curtiu, para a esquerda se passa. Toque para ver a ficha.</p>
    <h3>${esc(c.titulo)}</h3><p>${[c.ano, c.midia === 'movie' ? 'Filme' : 'Série'].filter(Boolean).map(esc).join(' · ')}</p>
    <div class="lin votoNoite"><button id="nNao" aria-label="Passo">👎 Passo</button><button class="forte" id="nSim" aria-label="Curti">👍 Curti</button></div>
    ${placarNoite(e)}
    <div class="lin"><button id="nFicha">Ver a ficha</button><button id="nFechar">Depois</button></div></div>`);
  $('nSim').onclick = () => vota(1);
  $('nNao').onclick = () => vota(0);
  $('nFicha').onclick = () => abreFicha(x);
  // O cartaz: arrastar vota (direita curte, esquerda passa), como no Descobrir; tocar abre a ficha.
  const capa = $('nCapa');
  let ini = null, dx = 0, arrastou = false;
  capa.addEventListener('pointerdown', ev => { ini = ev.clientX; dx = 0; arrastou = false; capa.setPointerCapture?.(ev.pointerId); capa.style.transition = 'none'; });
  capa.addEventListener('pointermove', ev => {
    if (ini == null) return;
    dx = ev.clientX - ini;
    if (Math.abs(dx) > 8) arrastou = true;
    capa.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    capa.style.boxShadow = dx > 40 ? '0 0 0 4px var(--ok, #3ccf8e)' : dx < -40 ? '0 0 0 4px var(--quero)' : '';
  });
  const solta = () => {
    if (ini == null) return;
    ini = null;
    capa.style.transition = 'transform .25s ease';
    if (dx > 90 || dx < -90) {
      capa.style.transform = `translateX(${dx > 0 ? 600 : -600}px) rotate(${dx > 0 ? 25 : -25}deg)`;
      setTimeout(() => vota(dx > 0 ? 1 : 0), 180);
    } else { capa.style.transform = ''; capa.style.boxShadow = ''; }
  };
  capa.addEventListener('pointerup', solta);
  capa.addEventListener('pointercancel', solta);
  capa.onclick = () => { if (!arrastou) abreFicha(x); };
  $('nFechar').onclick = fecha;
}

function desenhaFilmeDaNoite(e, c) {
  const x = cartaX(c), match = !!noiteMatch(e);
  // Já viu o filme da noite: o aviso some.
  LS.set('pipoca.noite.vista', e.noite.id);
  desenhaPilulaNoite();
  abre(`<div class="box" id="noiteTela"><p class="rot">${match ? 'Deu match! Todo mundo curtiu.' : 'A roleta escolheu entre os mais curtidos.'}</p>
    <h3>🍿 Filme da noite</h3><div class="cartaNoite">${capaHTML(x, 'w342')}</div><h3>${esc(c.titulo)}</h3>
    <div class="avs" style="justify-content:center;margin:8px 0 14px">${e.noite.quem.map(av).join('')}</div>
    <p>Já está aparecendo na TV, no Pipoca.</p>
    <div class="lin"><button class="forte" id="nFicha">Ver a ficha</button>${match ? '' : '<button id="nMais">Mais 20 filmes</button>'}<button id="nNova">Outra noite</button><button id="nFechar">Fechar</button></div></div>`);
  $('nFicha').onclick = () => abreFicha(x);
  if ($('nMais')) $('nMais').onclick = () => maisCartasNoite(e, $('nMais'));
  $('nFechar').onclick = fecha;
  $('nNova').onclick = async () => { try { await B.gravarConfig('noite:fim', e.noite.id); } catch (err) {} noiteEstado = null; noiteMeus = {}; desenhaNoite(); };
}

// Todo mundo votou em tudo e ninguém bateu: a roleta, entre os mais curtidos
async function semMatchNoite(e) {
  const curtidas = c => e.noite.quem.filter(pid => e.votos[pid]?.[c.k] === 1).length;
  const max = Math.max(0, ...e.noite.cards.map(curtidas));
  if (!max) {
    abre(`<div class="box" id="noiteTela"><h3>Ninguém curtiu nada 😅</h3><p>Dá para trazer mais 20 para todo mundo votar, ou começar outra noite com outro gênero.</p>
      <div class="lin"><button class="forte" id="nMais">Mais 20 filmes</button><button id="nNova">Outra noite</button><button id="nFechar">Fechar</button></div></div>`);
    $('nFechar').onclick = fecha;
    $('nMais').onclick = () => maisCartasNoite(e, $('nMais'));
    $('nNova').onclick = async () => { try { await B.gravarConfig('noite:fim', e.noite.id); } catch (err) {} noiteEstado = null; noiteMeus = {}; desenhaNoite(); };
    return;
  }
  if (noiteRoleta) return;
  noiteRoleta = true;
  const top = e.noite.cards.filter(c => curtidas(c) === max);
  const c = top[Math.floor(Math.random() * top.length)];
  const res = { noite: e.noite.id, k: c.k, como: 'roleta' };
  // Quem chegar primeiro grava; os outros leem o mesmo resultado
  try {
    const agora = lerNoite(await B.noiteLer());
    if (!agora?.resultado) await B.gravarConfig('noite:resultado', JSON.stringify(res));
  } catch (err) { falhou(); }
  await buscaNoite();
  desenhaNoite();
}

$('bNoite').onclick = abreNoite;

// ---------- Importar do IMDb (arquivo CSV exportado das notas ou da watchlist)
function lerCSV(txt) {
  const linhas = []; let campo = '', linha = [], aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (aspas) { if (c === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && txt[i + 1] === '\n') i++; linha.push(campo); campo = ''; if (linha.some(v => v !== '')) linhas.push(linha); linha = []; }
    else campo += c;
  }
  linha.push(campo); if (linha.some(v => v !== '')) linhas.push(linha);
  return linhas;
}
function abreImdb() {
  abre(`<div class="box" style="text-align:left"><h3>Importar do IMDb</h3>
    <p>No IMDb, abra "Suas avaliações" ou a "Watchlist", toque nos três pontinhos e escolha Exportar. Quando o arquivo ficar pronto, baixe e escolha ele aqui.</p>
    <p>As notas entram em "Já vi" (10 vira 5 estrelas) e a watchlist entra em "Quero ver", no perfil de ${esc(nome(eu))}. O que você já marcou aqui não muda.</p>
    <label class="forte" style="display:grid;place-items:center;cursor:pointer">Escolher arquivo CSV<input id="arqImdb" type="file" accept=".csv,text/csv" hidden></label>
    <p class="erro" id="imdbMsg" role="status" style="color:var(--mut);margin-top:12px"></p>
    <div class="lin"><button id="imdbFechar">Fechar</button></div></div>`);
  $('imdbFechar').onclick = () => { fecha(); desenhaAba(); };
  $('arqImdb').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const msg = $('imdbMsg');
    try {
      const linhas = lerCSV(await f.text());
      const cab = (linhas.shift() || []).map(h => h.trim().toLowerCase());
      const col = n => cab.indexOf(n);
      const cConst = col('const'), cNota = col('your rating'), cPos = col('position'), cTipo = col('title type');
      if (cConst < 0) { msg.textContent = 'Esse arquivo não parece ser uma exportação do IMDb.'; return; }
      const watchlist = cPos >= 0;
      const itens = linhas.map(l => ({ tt: (l[cConst] || '').trim(), nota: cNota >= 0 ? +l[cNota] : 0, tipo: cTipo >= 0 ? (l[cTipo] || '').toLowerCase() : '' }))
        .filter(i => /^tt\d+$/.test(i.tt) && !/episode/.test(i.tipo) && (watchlist || i.nota > 0));
      if (!itens.length) { msg.textContent = 'Não achei títulos nesse arquivo.'; return; }
      const novos = []; let feitos = 0, achados = 0;
      const vez1 = async i => {
        try {
          const j = await tmdb('/find/' + i.tt, { external_source: 'imdb_id' });
          const r = (j.movie_results || [])[0] ? norm(j.movie_results[0], 'movie') : (j.tv_results || [])[0] ? norm(j.tv_results[0], 'tv') : null;
          if (r && !minha(r)) {
            achados++;
            const v = !watchlist || i.nota > 0;
            novos.push({ perfil: eu, midia: r.midia, tmdb_id: r.id, status: v ? 'visto' : 'quero', nota: v ? Math.max(1, Math.min(5, Math.round(i.nota / 2))) : null, titulo: r.titulo, poster: r.poster, ano: r.ano, generos: r.generos, lingua: r.lingua || null, atualizado: new Date().toISOString() });
          }
        } catch (err) { if (err.chave) throw err; }
        feitos++; msg.textContent = `Procurando no TMDB: ${feitos} de ${itens.length}…`;
      };
      const fila1 = itens.slice();
      await Promise.all([0, 1, 2, 3].map(async () => { while (fila1.length) await vez1(fila1.shift()); }));
      msg.textContent = 'Salvando…';
      if (novos.length) { await B.gravarVarios(novos); novos.forEach(r => marc.set(kRow(r), r)); }
      msg.textContent = `Pronto: ${novos.length} títulos novos em ${watchlist ? '"Quero ver"' : '"Já vi"'}.` + (itens.length - achados > 0 ? ` ${itens.length - achados} já estavam marcados ou não foram achados.` : '');
      reiniciaFila();
    } catch (err) { msg.textContent = err.chave ? 'O TMDB não aceitou a chave.' : 'Não consegui importar agora. Confira a internet e tente de novo.'; }
  };
}

// ---------- Telas e início
const TELAS = ['telaCarregando', 'telaErro', 'telaEntrar', 'telaChave', 'telaQuem', 'telaApp'];
function mostra(t) { TELAS.forEach(n => { $(n).hidden = n !== t; }); }

$('fEntrar').addEventListener('submit', async e => {
  e.preventDefault();
  $('erroEntrar').textContent = '';
  try { await B.entrar($('email').value.trim(), $('senha').value); $('senha').value = ''; iniciar(); }
  catch (err) { $('erroEntrar').textContent = /invalid/i.test(err.message || '') ? 'E-mail ou senha não conferem.' : 'Não consegui entrar. Confira a internet.'; }
});
$('fChave').addEventListener('submit', async e => {
  e.preventDefault();
  const v = $('chave').value.trim();
  $('erroChave').textContent = '';
  TOKEN = v;
  try { await tmdb('/configuration'); await B.gravarConfig('tmdb_token', v); $('chave').value = ''; iniciar(); }
  catch (err) { TOKEN = null; $('erroChave').textContent = err.chave ? 'O TMDB não aceitou essa chave. Copie o "Token de leitura da API".' : 'Não consegui testar a chave. Confira a internet.'; }
});
$('bTentar').onclick = () => iniciar();

let ouvindo = false;
async function iniciar() {
  mostra('telaCarregando');
  try {
    if (!(await B.sessao())) { mostra('telaEntrar'); return; }
    if (!DEMO) { TOKEN = await B.lerConfig('tmdb_token'); if (!TOKEN) { mostra('telaChave'); return; } }
    MDB = DEMO ? 'demo' : await B.lerConfig('mdblist_key').catch(() => null);
    IA_CHAVE = DEMO ? null : await B.lerConfig('gemini_key').catch(() => null);
    IA_OK = !!IA_CHAVE;
    iaMemoria = DEMO ? [] : lista(await B.lerConfig('ia:memoria').catch(() => null));
    perfis = await B.perfis();
    proximos = await B.proximos().catch(() => ({}));
    rever = await B.rever().catch(() => ({}));
    assistidos = await B.assistidos().catch(() => ({}));
    carregaVisitas().then(() => publicaFontesVisita());
    marc.clear();
    (await B.marcacoes()).forEach(r => marc.set(kRow(r), r));
    if (!ouvindo) {
      ouvindo = true;
      B.ouvir(p => {
        if (p.eventType === 'DELETE') { if (p.old && p.old.perfil) marc.delete(kRow(p.old)); }
        else if (p.new && p.new.perfil) marc.set(kRow(p.new), p.new);
        if (aba !== 'descobrir') desenhaAba(); else desenhaDeck();
      });
    }
    if (!eu || !perfis.some(p => p.id === eu)) {
      $('escolhaQuem').innerHTML = perfis.map(p => `<button data-p="${esc(p.id)}">${av(p.id)}${esc(p.nome)}</button>`).join('');
      $('escolhaQuem').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { eu = b.dataset.p; LS.set('pipoca.eu', eu); abreApp(); });
      mostra('telaQuem');
      return;
    }
    abreApp();
  } catch (e) {
    $('erroTexto').textContent = 'Não consegui falar com o banco da casa. Confira a internet e tente de novo.';
    mostra('telaErro');
  }
}
function abreApp() {
  mostra('telaApp');
  $('avisoDemo').hidden = !DEMO;
  const volta = voltouDoNuvio();
  desenhaQuem(); desenhaFiltros(); desenhaGeneros();
  vaiPara(volta && ABAS.includes(volta.aba) ? volta.aba : 'descobrir'); reiniciaFila();
  if (volta?.ficha?.midia && volta.ficha.id) abreFicha(volta.ficha);
  titulosEmIngles().finally(() => ligaParaVoce());
  buscaNoite();
}

// ---------- Demonstração (sem chaves): alguns títulos de exemplo, sem cartazes
const DEMO_ITENS = [
  { media_type: 'movie', id: 157336, title: 'Interestelar', original_title: 'Interstellar', release_date: '2014-11-06', genre_ids: [12, 18, 878], original_language: 'en', vote_average: 8.4, overview: 'Com a Terra morrendo, um ex-piloto deixa os filhos para trás e atravessa um buraco de minhoca atrás de um novo lar para a humanidade.' },
  { media_type: 'movie', id: 693134, title: 'Duna: Parte Dois', original_title: 'Dune: Part Two', release_date: '2024-02-27', genre_ids: [878, 12], original_language: 'en', vote_average: 8.1, overview: 'Paul Atreides se une aos Fremen no deserto de Arrakis e precisa escolher entre o amor e o destino.' },
  { media_type: 'movie', id: 598, title: 'Cidade de Deus', original_title: 'Cidade de Deus', release_date: '2002-08-30', genre_ids: [18, 80], original_language: 'pt', vote_average: 8.4, overview: 'Numa favela carioca, dos anos 60 aos 80, um garoto que sonha em ser fotógrafo vê os amigos entrarem no crime.' },
  { media_type: 'movie', id: 1000837, title: 'Ainda Estou Aqui', original_title: 'Ainda Estou Aqui', release_date: '2024-11-07', genre_ids: [18, 36], original_language: 'pt', vote_average: 8.0, overview: 'No Rio de 1971, Eunice Paiva luta para descobrir o que aconteceu com o marido, levado pela ditadura.' },
  { media_type: 'movie', id: 569094, title: 'Homem-Aranha: Através do Aranhaverso', original_title: 'Spider-Man: Across the Spider-Verse', release_date: '2023-05-31', genre_ids: [16, 28, 12], original_language: 'en', vote_average: 8.3, overview: 'Miles Morales atravessa o multiverso e precisa decidir o que é ser herói.' },
  { media_type: 'movie', id: 823219, title: 'Flow', original_title: 'Flow', release_date: '2024-08-29', genre_ids: [16, 12], original_language: 'lv', vote_average: 8.2, overview: 'Depois de uma grande enchente, um gato divide um barco com outros animais para sobreviver.' },
  { media_type: 'movie', id: 129, title: 'A Viagem de Chihiro', original_title: 'Sen to Chihiro no Kamikakushi', release_date: '2001-07-20', genre_ids: [16, 10751, 14], original_language: 'ja', vote_average: 8.5, overview: 'Presa num mundo de espíritos, uma menina trabalha numa casa de banhos para salvar os pais.' },
  { media_type: 'tv', id: 1429, name: 'Ataque dos Titãs', original_name: 'Shingeki no Kyojin', first_air_date: '2013-04-07', genre_ids: [16, 10765, 10759], original_language: 'ja', vote_average: 8.7, overview: 'A humanidade vive cercada por muralhas gigantes para se proteger de titãs que devoram pessoas.' },
  { media_type: 'tv', id: 94605, name: 'Arcane', original_name: 'Arcane', first_air_date: '2021-11-06', genre_ids: [16, 10765, 10759], original_language: 'en', vote_average: 8.7, overview: 'Duas irmãs ficam em lados opostos de uma guerra entre Piltover e Zaun.' },
  { media_type: 'tv', id: 1396, name: 'Breaking Bad', original_name: 'Breaking Bad', first_air_date: '2008-01-20', genre_ids: [18, 80], original_language: 'en', vote_average: 8.9, overview: 'Um professor de química com câncer começa a fabricar metanfetamina para garantir o futuro da família.' },
  { media_type: 'tv', id: 95396, name: 'Ruptura', original_name: 'Severance', first_air_date: '2022-02-17', genre_ids: [18, 9648, 10765], original_language: 'en', vote_average: 8.4, overview: 'Funcionários passam por um procedimento que separa as memórias do trabalho das da vida pessoal.' },
  { media_type: 'tv', id: 70523, name: 'Dark', original_name: 'Dark', first_air_date: '2017-12-01', genre_ids: [80, 18, 9648, 10765], original_language: 'de', vote_average: 8.4, overview: 'O sumiço de duas crianças revela uma ligação entre quatro famílias através de várias épocas.' },
  { media_type: 'movie', id: 653349, title: 'Professor Polvo', original_title: 'My Octopus Teacher', release_date: '2020-09-07', genre_ids: [99], original_language: 'en', vote_average: 7.8, overview: 'Um cineasta mergulha todos os dias numa floresta de algas e cria um laço com um polvo.' },
  { media_type: 'movie', id: 515042, title: 'Free Solo', original_title: 'Free Solo', release_date: '2018-09-28', genre_ids: [99], original_language: 'en', vote_average: 7.9, overview: 'Alex Honnold se prepara para escalar El Capitan sem corda nenhuma.' },
  { media_type: 'tv', id: 83880, name: 'Nosso Planeta', original_name: 'Our Planet', first_air_date: '2019-04-05', genre_ids: [99], original_language: 'en', vote_average: 8.4, overview: 'Série documental sobre os ecossistemas da Terra e a vida selvagem.' },
  { media_type: 'movie', id: 496243, title: 'Parasita', original_title: '기생충', release_date: '2019-05-30', genre_ids: [35, 53, 18], original_language: 'ko', vote_average: 8.5, overview: 'Uma família pobre vai se infiltrando nos empregos da casa de uma família rica.' }
];
async function tmdbDemo(path, params) {
  await new Promise(r => setTimeout(r, 120));
  const det = path.match(/^\/(movie|tv)\/(\d+)$/);
  if (det) {
    const r = DEMO_ITENS.find(i => i.media_type === det[1] && i.id === +det[2]) || DEMO_ITENS[0];
    return { ...r, genres: r.genre_ids.map(id => ({ id, name: GEN[id] || '' })), runtime: det[1] === 'movie' ? 128 : 0, number_of_seasons: det[1] === 'tv' ? 3 : 0, created_by: det[1] === 'tv' ? [{ name: 'Criação de exemplo' }] : [], credits: { cast: [{ id: 1, name: 'Atriz de Exemplo', character: 'Personagem' }, { id: 2, name: 'Ator de Exemplo', character: 'Outro papel' }], crew: [{ id: 3, job: 'Director', name: 'Direção de exemplo' }] }, keywords: { keywords: [{ id: 1 }, { id: 2 }, { id: 3 }] }, videos: { results: [] } };
  }
  if (path === '/configuration') return {};
  if (path === '/search/multi') { const q = String(params.query || '').toLowerCase(); return { results: DEMO_ITENS.filter(i => (i.title || i.name || '').toLowerCase().includes(q)), total_pages: 1 }; }
  if (path.startsWith('/person/')) return { cast: DEMO_ITENS.map(i => ({ ...i, character: 'Papel' })), crew: DEMO_ITENS.filter(i => i.media_type === 'movie').map(i => ({ ...i, job: 'Director' })) };
  if (path.startsWith('/find/')) { const r = DEMO_ITENS[hash(path) % DEMO_ITENS.length]; return r.media_type === 'movie' ? { movie_results: [r], tv_results: [] } : { movie_results: [], tv_results: [r] }; }
  if (+params.page > 1) return { results: [], total_pages: 1 };
  let it = DEMO_ITENS.slice();
  if (path.includes('/recommendations')) return { results: it.sort(() => Math.random() - .5).slice(0, 5), total_pages: 1 };
  const m = path.includes('/movie') ? 'movie' : path.includes('/tv') ? 'tv' : null;
  if (m) it = it.filter(i => i.media_type === m);
  if (params.with_genres) it = it.filter(i => String(params.with_genres).split(',').every(g => i.genre_ids.includes(+g)));
  if (params.without_genres) it = it.filter(i => !String(params.without_genres).split(',').some(g => i.genre_ids.includes(+g)));
  if (params.with_original_language) it = it.filter(i => i.original_language === params.with_original_language);
  return { results: it, total_pages: 1 };
}

// Sempre a versão mais nova em todos os aparelhos: ao voltar para o Pipoca (o app do iPhone
// fica aberto por dias), confere se saiu versão nova e recarrega sozinho.
const VERSAO = '202612310024';
let versaoVista = 0;
async function confereVersao() {
  if (document.hidden || Date.now() - versaoVista < 60000) return;
  versaoVista = Date.now();
  try {
    const r = await fetch('versao.txt?t=' + Date.now(), { cache: 'no-store' });
    const v = r.ok ? (await r.text()).trim() : '';
    if (v && v !== VERSAO && !document.querySelector('video')) location.reload();
  } catch (e) {}
}
document.addEventListener('visibilitychange', confereVersao);
setInterval(confereVersao, 30 * 60000);

iniciar();
})();
