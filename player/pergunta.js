import * as Estilo from './estilo.js';
// Perguntar ao Pipoca no meio do filme (o mesmo do player da TV): com o vídeo pausado, quem está
// no elenco (foto e personagem) e um campo para perguntar ao assistente sobre o que está passando
// ("essa atriz é a mesma de Duna?"). Tocar numa pessoa do elenco já pergunta onde mais ela apareceu.
// Usa o banco da casa (a mesma sessão do Pipoca, que está no mesmo endereço) para a chave do
// Gemini, a chave do TMDB e a memória do assistente.

const ICO_IA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2.5l1.9 5.6 5.6 1.9-5.6 1.9L10 17.5l-1.9-5.6L2.5 10l5.6-1.9z"/><path d="M18.5 13.5l1 2.9 2.9 1-2.9 1-1 2.9-1-2.9-2.9-1 2.9-1z"/></svg>';
const lista = (txt) => { try { const v = JSON.parse(txt || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

function script(src) {
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = erro;
    document.head.appendChild(s);
  });
}

// O banco da casa: a chave do Gemini, a do TMDB e o que o assistente já sabe da casa.
let casaPronta = null;
function casa() {
  if (!casaPronta) {
    casaPronta = (async () => {
      if (!window.PIPOCA_CONFIG) await script('../config.js');
      if (!window.supabase) await script('../vendor/supabase.js');
      const CFG = window.PIPOCA_CONFIG;
      const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
      const { data, error } = await sb.from('config').select('chave,valor').in('chave', ['gemini_key', 'tmdb_token', 'ia:memoria']);
      if (error) throw error;
      const c = Object.fromEntries((data || []).map((r) => [r.chave, r.valor]));
      return { sb, chave: c.gemini_key || null, token: c.tmdb_token || null, memoria: lista(c['ia:memoria']) };
    })();
    casaPronta.catch(() => { casaPronta = null; });
  }
  return casaPronta;
}

async function tmdb(token, path, params = {}) {
  const q = new URLSearchParams({ language: 'pt-BR', ...params });
  const h = { accept: 'application/json' };
  if (token.length > 40) h.Authorization = 'Bearer ' + token; else q.set('api_key', token);
  const r = await fetch('https://api.themoviedb.org/3' + path + '?' + q, { headers: h });
  if (!r.ok) throw new Error('TMDB ' + r.status);
  return r.json();
}

// O id do TMDB do que está passando (o player recebe tt… ou tmdb:…).
async function idTMDB(token, id, serie) {
  const m = /^tmdb:(\d+)$/.exec(id);
  if (m) return Number(m[1]);
  const j = await tmdb(token, '/find/' + id, { external_source: 'imdb_id' });
  return (serie ? j.tv_results : j.movie_results)?.[0]?.id || (j.movie_results?.[0] || j.tv_results?.[0])?.id || null;
}

const elencos = new Map();
async function elenco(c, ctx) {
  const k = `${ctx.id}:${ctx.temporada}:${ctx.episodio}`;
  if (elencos.has(k)) return elencos.get(k);
  const serie = ctx.tipo === 'series';
  const t = await idTMDB(c.token, ctx.id, serie);
  if (!t) return [];
  let gente = [];
  if (serie) {
    if (ctx.temporada != null && ctx.episodio != null) {
      const j = await tmdb(c.token, `/tv/${t}/season/${ctx.temporada}/episode/${ctx.episodio}/credits`).catch(() => null);
      gente = [...(j?.cast || []), ...(j?.guest_stars || [])];
    }
    if (!gente.length) gente = (await tmdb(c.token, `/tv/${t}/aggregate_credits`).catch(() => null))?.cast || [];
  } else {
    gente = (await tmdb(c.token, `/movie/${t}/credits`).catch(() => null))?.cast || [];
  }
  const vistos = new Set();
  const lista16 = gente.filter((p) => p?.name && !vistos.has(p.name) && vistos.add(p.name)).slice(0, 16).map((p) => ({
    nome: p.name,
    papel: p.character || p.roles?.[0]?.character || '',
    foto: p.profile_path ? 'https://image.tmdb.org/t/p/w185' + p.profile_path : ''
  }));
  elencos.set(k, lista16);
  return lista16;
}

// Os nomes dos modelos mudam (os velhos saem do ar): a lista vem da própria API, a Flash estável
// mais nova primeiro, e os apelidos "latest" de reserva. O mesmo do Pipoca e da TV.
let modelos = null;
let erro = '';
async function modelosIA(chave) {
  if (modelos) return modelos;
  let nomes = [];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': chave } });
    if (r.ok) nomes = ((await r.json()).models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => String(m.name).replace(/^models\//, ''));
  } catch (_) {}
  const versao = (n) => Number((/^gemini-(\d+(?:\.\d+)?)/.exec(n) || [])[1]) || 0;
  const estaveis = nomes.filter((n) => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n)).sort((a, b) => versao(b) - versao(a));
  const cheios = estaveis.filter((n) => !n.endsWith('-lite')), leves = estaveis.filter((n) => n.endsWith('-lite'));
  const principal = cheios[0] || 'gemini-flash-latest';
  // Primeiro a Flash mais nova (com pesquisa no Google e sem); depois modelos diferentes, para o caso de
  // aquela estar sobrecarregada: a Lite mais nova, a Flash anterior e os apelidos "latest".
  const lista = [[principal, 'low', true], [principal, 'low', false]];
  for (const m of [leves[0], cheios[1], 'gemini-flash-latest', 'gemini-flash-lite-latest', leves[1], cheios[2]])
    if (m && !lista.some((l) => l[0] === m)) lista.push([m, null, false]);
  if (nomes.length) modelos = lista;
  return lista;
}

async function gemini(chave, sistema, mensagem, historico = []) {
  erro = 'modelo';
  const fim = Date.now() + 70000;
  const caidos = new Set();
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // Duas voltas: se todos estiverem sobrecarregados (503), espera um pouco e tenta de novo uma vez.
  for (let volta = 0; volta < 2; volta++) {
    if (volta) {
      if (erro !== 'ocupado' || Date.now() > fim - 15000) break;
      caidos.clear();
      await espera(2500);
    }
    for (const [modelo, pensar, pesquisar] of await modelosIA(chave)) {
      if (volta && pesquisar) continue;
      if (caidos.has(modelo) || Date.now() > fim) continue;
      const config = { maxOutputTokens: 3000 };
      if (!pesquisar) config.responseMimeType = 'application/json';
      if (pensar) config.thinkingConfig = { thinkingLevel: pensar };
      const corpo = { system_instruction: { parts: [{ text: sistema }] }, contents: [...historico, { role: 'user', parts: [{ text: mensagem }] }], generationConfig: config };
      if (pesquisar) corpo.tools = [{ google_search: {} }];
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), Math.min(pesquisar ? 35000 : 25000, Math.max(5000, fim - Date.now())));
      let r;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo), signal: ctl.signal
        });
      } catch (_) {
        clearTimeout(t);
        erro = ctl.signal.aborted ? 'demora' : 'rede';
        if (!pesquisar) caidos.add(modelo);
        continue;
      }
      clearTimeout(t);
      if (!r.ok) {
        const msg = (await r.json().catch(() => null))?.error?.message || '';
        if (r.status === 401 || /API key/i.test(msg) || (r.status === 403 && !pesquisar)) { erro = 'chave'; return null; }
        if (pesquisar && r.status !== 503) continue;
        erro = r.status === 503 || r.status === 500 ? 'ocupado' : r.status === 429 ? 'cota' : 'modelo:' + r.status;
        caidos.add(modelo);
        if (r.status === 503 || r.status === 429) await espera(700);
        continue;
      }
      const j = await r.json().catch(() => null);
      const texto = (j?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
      if (texto.includes('{')) { erro = ''; return texto; }
      erro = 'formato';
    }
  }
  return null;
}
const ERROS = {
  chave: 'O Gemini recusou a chave. Confira a chave no Pipoca, em Perfis.',
  cota: 'A cota grátis do Gemini acabou por agora. Tente de novo daqui a pouco.',
  rede: 'Não consegui falar com o Gemini. Confira a internet e tente de novo.',
  ocupado: 'O Gemini está sobrecarregado agora (é do lado do Google). Tente de novo daqui a um minutinho.',
  demora: 'O Gemini demorou demais para responder. Tente de novo.',
  formato: 'O Gemini respondeu de um jeito que eu não entendi. Tente de novo.'
};
const textoErro = () => ERROS[erro] || `Não consegui responder agora${erro.startsWith('modelo:') ? ` (o Gemini deu erro ${erro.slice(7)})` : ''}. Tente de novo.`;

async function mudarMemoria(c, lembrar, esquecer) {
  const tirar = new Set(esquecer.map((t) => String(t).toLowerCase()));
  let nova = c.memoria.filter((t) => !tirar.has(t.toLowerCase()));
  for (const n of lembrar) {
    const limpa = String(n || '').trim();
    if (limpa && !nova.some((t) => t.toLowerCase() === limpa.toLowerCase())) nova.push(limpa);
  }
  nova = nova.slice(-40);
  if (JSON.stringify(nova) === JSON.stringify(c.memoria)) return;
  const { error } = await c.sb.from('config').upsert({ chave: 'ia:memoria', valor: JSON.stringify(nova) }, { onConflict: 'chave' });
  if (!error) c.memoria = nova;
}

// A mesma conversa do assistente do Pipoca (guardada no aparelho): o que foi falado na busca, na
// ficha ou ao vivo continua aqui, e o que for perguntado aqui aparece lá.
function conversaGuardada() {
  try {
    const g = JSON.parse(localStorage.getItem('pipoca.ia.chat') || 'null');
    return g && Date.now() - g.t < 6 * 3600e3 && Array.isArray(g.chat) ? g.chat : [];
  } catch (_) { return []; }
}
function guardaNaConversa(troca) {
  try {
    const chat = [...conversaGuardada(), troca].slice(-40);
    localStorage.setItem('pipoca.ia.chat', JSON.stringify({ t: Date.now(), chat }));
  } catch (_) {}
}
async function perguntar(c, ctx, pergunta, gente) {
  let onde = ctx.nome || 'o título';
  if (ctx.tipo === 'series' && ctx.temporada != null) onde += `, temporada ${ctx.temporada}, episódio ${ctx.episodio}`;
  onde += `, pausado aos ${ctx.minuto} minutos`;
  if (gente.length) onde += '. Elenco: ' + gente.map((p) => (p.papel ? `${p.nome} (${p.papel})` : p.nome)).join('; ');
  const sistema = 'Você é o Pipoca, o assistente de filmes e séries de uma casa (eles falam português do Brasil e moram no Reino Unido). ' +
    'A pergunta foi feita com o filme ou episódio pausado e é sobre ele ("Assistindo agora"): responda direto, em até 4 frases, ' +
    'usando o elenco dado e pesquisando quando precisar (em que outros filmes um ator esteve, quem dublou, onde foi filmado, que música é). ' +
    'Não conte nada do que acontece depois do minuto em que eles estão. Traga títulos só se pedirem ou se ajudarem a resposta ' +
    '(por exemplo, os filmes daquela atriz), e só títulos que existem de verdade. Para coisas recentes, pesquise; hoje é ' + hojeISO() + '. ' +
    'A pergunta pode vir de um ditado, que às vezes sai em inglês: se parecer um monte de palavras em inglês sem sentido, é português ' +
    'falado e escrito como se fosse inglês; entenda pelo som. ' +
    'Você tem uma memória da casa (as anotações abaixo). Quando contarem algo que vale para as próximas vezes (que amaram o filme, ' +
    'que querem mais daquele diretor ou daquela atriz), anote em "lembrar" frases curtas e completas, com nomes. Se pedirem para ' +
    'esquecer algo, ponha em "esquecer" o texto exato da anotação. Não anote o que já está nas anotações. ' +
    'Para mudar o jeito da legenda ("deixa a legenda amarela e em itálico", "aumenta a legenda", "põe um fundo", "volta ao normal"), ' +
    'mande "legenda" com só o que pedirem: {"cor": "amarelo" ou "#RRGGBB", "italico": true, "negrito": false, "tamanho": "maior", ' +
    '"menor" ou um número de 50 a 250 (%), "fundo": true, "contorno": true, "fonte": "padrao", "serifa" ou "maquina", "padrao": true ' +
    'para voltar ao normal}, e diga na frase o que mudou. ' +
    'Responda somente com JSON, neste formato: {"frase": "a resposta", "titulos": [{"titulo": "título original", "ano": 2014, ' +
    '"tipo": "filme" ou "serie", "motivo": "em até 12 palavras"}], "lembrar": [], "esquecer": [], "legenda": null}';
  const historico = conversaGuardada().filter((t) => t.pergunta && t.texto).slice(-12).flatMap((t) => [
    { role: 'user', parts: [{ text: t.pergunta }] }, { role: 'model', parts: [{ text: t.texto }] }]);
  const antes = '';
  const mensagem = `${antes}Anotações sobre a casa: ${c.memoria.length ? c.memoria.join(' | ') : 'nenhuma ainda'}.\n` +
    `Assistindo agora: ${onde}\n\nPergunta: ${pergunta}`;
  const texto = await gemini(c.chave, sistema, mensagem, historico);
  if (!texto) return null;
  const a = texto.indexOf('{'), b = texto.lastIndexOf('}');
  let lido;
  try { lido = JSON.parse(texto.slice(a, b + 1)); } catch (_) { erro = 'formato'; return null; }
  const frase = String(lido.frase || '');
  const legenda = Estilo.pedidoLegenda(lido.legenda);
  if (legenda) window.dispatchEvent(new CustomEvent('pipoca:legenda', { detail: legenda }));
  guardaNaConversa({ pergunta: `${pergunta} (vendo ${ctx.nome || "o título"}, aos ${ctx.minuto} min)`, texto: frase, vivo: false, itens: [] });
  const lembrar = Array.isArray(lido.lembrar) ? lido.lembrar : [];
  const esquecer = Array.isArray(lido.esquecer) ? lido.esquecer : [];
  if (lembrar.length || esquecer.length) await mudarMemoria(c, lembrar, esquecer).catch(() => {});
  const titulos = (Array.isArray(lido.titulos) ? lido.titulos : []).slice(0, 12)
    .map((t) => ({ titulo: String(t.titulo || ''), ano: t.ano || '', motivo: String(t.motivo || '') })).filter((t) => t.titulo);
  return frase || titulos.length ? { frase, titulos } : null;
}

const el = (tag, cls, texto) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto != null) e.textContent = texto;
  return e;
};

// O painel. ctx: { tipo, id, temporada, episodio, nome, minuto, cabecalho, secao }
export function painelPerguntar(box, ctx) {
  ctx.cabecalho(box, 'Perguntar');
  const form = el('form', 'iaForm');
  const campo = el('input');
  campo.type = 'text';
  campo.placeholder = 'Pergunte sobre o que está passando';
  campo.setAttribute('enterkeyhint', 'send');
  campo.autocomplete = 'off';
  const botao = el('button', 'iaBotao');
  botao.type = 'submit';
  botao.innerHTML = ICO_IA + '<span>Perguntar</span>';
  // Microfone: dita a pergunta e o Pipoca responde falando (onde o navegador tiver reconhecimento de voz).
  const Reconhece = window.SpeechRecognition || window.webkitSpeechRecognition;
  let mic = null;
  if (Reconhece) {
    mic = el('button', 'iaMic');
    mic.type = 'button';
    mic.setAttribute('aria-label', 'Perguntar falando');
    mic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
    form.append(campo, mic, botao);
  } else form.append(campo, botao);
  box.appendChild(form);
  // O comecinho da conversa que já vinha (busca, ficha ou ao vivo), para continuar dela.
  const antes = conversaGuardada().filter((t) => t.pergunta && t.texto).slice(-2);
  if (antes.length) {
    const hist = el('div', 'iaAntes');
    for (const t of antes) {
      hist.appendChild(el('p', 'eu', t.pergunta));
      hist.appendChild(el('p', 'ele', t.texto.length > 220 ? t.texto.slice(0, 217) + '…' : t.texto));
    }
    box.appendChild(hist);
  }
  const resposta = el('div', 'iaResposta');
  box.appendChild(resposta);
  let falar = false;
  const fala = (texto) => {
    if (!falar || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(texto);
      u.lang = 'pt-BR';
      const voz = speechSynthesis.getVoices().find((v) => /pt[-_]BR/i.test(v.lang));
      if (voz) u.voice = voz;
      speechSynthesis.speak(u);
    } catch (_) {}
  };
  const elencoBox = el('div', 'iaElenco');
  box.appendChild(elencoBox);

  let gente = [];
  let ocupado = false;
  const mostra = (html) => { resposta.innerHTML = html; };
  const fazer = async (pergunta) => {
    pergunta = String(pergunta || '').trim();
    if (!pergunta || ocupado) return;
    ocupado = true;
    campo.blur();
    resposta.textContent = '';
    const pensa = el('p', 'iaPensa');
    pensa.innerHTML = ICO_IA + '<span>Pensando…</span>';
    resposta.appendChild(pensa);
    try {
      const c = await casa();
      if (!c.chave) { mostra(''); resposta.appendChild(el('p', 'iaNada', 'Para perguntar, coloque a chave do Gemini no Pipoca, em Perfis.')); return; }
      const r = await perguntar(c, ctx, pergunta, gente);
      resposta.textContent = '';
      if (!r) { resposta.appendChild(el('p', 'iaNada', textoErro())); return; }
      const f = el('p', 'iaFrase');
      f.innerHTML = ICO_IA;
      f.appendChild(el('span', '', r.frase));
      resposta.appendChild(f);
      fala(r.frase);
      for (const t of r.titulos) {
        const linha = el('div', 'iaTitulo');
        linha.appendChild(el('b', '', t.ano ? `${t.titulo} (${t.ano})` : t.titulo));
        if (t.motivo) linha.appendChild(el('small', '', t.motivo));
        resposta.appendChild(linha);
      }
    } catch (_) {
      resposta.textContent = '';
      resposta.appendChild(el('p', 'iaNada', 'Não consegui falar com o Pipoca. Abra o Pipoca uma vez neste aparelho e tente de novo.'));
    } finally {
      ocupado = false;
    }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); falar = false; fazer(campo.value); });
  if (mic) {
    let rec = null;
    mic.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      rec = new Reconhece();
      rec.lang = 'pt-BR';
      rec.interimResults = true;
      mic.classList.add('ouvindo');
      campo.value = '';
      campo.placeholder = 'Pode falar…';
      rec.onresult = (e) => { campo.value = Array.from(e.results).map((r) => r[0].transcript).join(''); };
      rec.onend = () => {
        mic.classList.remove('ouvindo');
        campo.placeholder = 'Pergunte sobre o que está passando';
        rec = null;
        if (campo.value.trim()) { falar = true; fazer(campo.value); }
      };
      rec.onerror = () => {};
      try { rec.start(); } catch (_) { mic.classList.remove('ouvindo'); rec = null; }
    });
  }

  // O elenco aparece assim que chega.
  (async () => {
    try {
      const c = await casa();
      if (!c.token) return;
      gente = await elenco(c, ctx);
      if (!gente.length || !box.isConnected) return;
      ctx.secao(elencoBox, 'No elenco');
      for (const p of gente) {
        const b = el('button', 'iaPessoa');
        const foto = el('span', 'iaFoto');
        if (p.foto) {
          const im = el('img');
          im.src = p.foto;
          im.alt = '';
          im.loading = 'lazy';
          foto.appendChild(im);
        }
        const txt = el('span', 'txt');
        txt.appendChild(el('b', '', p.nome));
        if (p.papel) txt.appendChild(el('small', '', p.papel));
        b.append(foto, txt);
        b.addEventListener('click', () => fazer(`Onde mais a gente viu ${p.nome}? Em que filmes e séries conhecidos ${p.nome} esteve?`));
        elencoBox.appendChild(b);
      }
    } catch (_) {}
  })();
}
