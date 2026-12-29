// Pipoca da visita (modo visita). Quem abre o convite (link ou QR) entra com o nome e, até o
// convite vencer, busca filmes e séries, dá play com as fontes da casa, vota na noite de filme e
// pergunta ao Pipoca. Não entra na conta da casa: tudo passa pelas funções visita_* do banco,
// que conferem o convite a cada chamada (visitas.sql). A chave do Gemini não vem para cá.
(() => {
  const CFG = window.PIPOCA_CONFIG;
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const IMG = 'https://image.tmdb.org/t/p/';
  const codigo = (new URLSearchParams(location.search).get('c') || '').trim() || LS.get('pipoca.visita', null)?.c || '';
  let V = null; // o que o convite libera: { id, expira, pode, convite, tmdb, casa, visitas }
  let aba = 'buscar';

  async function rpc(nome, args) {
    const { data, error } = await sb.rpc(nome, args);
    if (error) throw error;
    return data;
  }
  const pode = (k) => !V || !V.pode || V.pode[k] !== false;

  function mostra(id) {
    for (const t of ['telaCarregando', 'telaNome', 'telaFim', 'telaApp']) $(t).hidden = t !== id;
  }
  function fim(titulo, texto) {
    $('fimTitulo').textContent = titulo || 'Esse convite não vale mais';
    $('fimTexto').textContent = texto || 'Peça um convite novo pra quem te chamou.';
    mostra('telaFim');
  }
  let toastT = 0;
  function toast(t) {
    $('toast').textContent = t;
    $('toast').hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { $('toast').hidden = true; }, 3200);
  }
  const quando = (iso) => {
    const d = new Date(iso), hoje = new Date(), amanha = new Date(Date.now() + 864e5);
    const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoje.toDateString()) return 'hoje, ' + h;
    if (d.toDateString() === amanha.toDateString()) return 'amanhã, ' + h;
    return d.toLocaleDateString('pt-BR', { weekday: 'long' }) + ', ' + h;
  };

  // ---------- Entrar
  async function comecar() {
    if (!/^[a-z0-9]{6,40}$/i.test(codigo)) { fim('Link incompleto', 'Abra o link do convite de novo, do jeito que chegou.'); return; }
    const salvo = LS.get('pipoca.visita', null);
    try {
      if (salvo && salvo.c === codigo && salvo.id) {
        const r = await rpc('visita_entrar', { p_codigo: codigo, p_nome: salvo.nome || '', p_id: salvo.id });
        if (r?.id) { entra(r, salvo.nome); return; }
        if (r?.erro === 'convite') { fim(); return; }
      }
      // Confere se o convite vale antes de pedir o nome.
      const teste = await rpc('visita_entrar', { p_codigo: codigo, p_nome: '' });
      if (teste?.erro === 'convite') { fim(); return; }
      if (teste?.erro === 'cheio') { fim('Esse convite já está cheio', 'Todo mundo que podia entrar já entrou. Peça outro convite pra quem te chamou.'); return; }
      mostra('telaNome');
      $('qNome').focus();
    } catch (e) {
      fim('Não consegui abrir o convite', 'Confira a internet e abra o link de novo.');
    }
  }
  $('fNome').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = $('qNome').value.trim();
    if (!nome) { $('nomeErro').textContent = 'Escreva o seu nome.'; return; }
    $('nomeErro').textContent = 'Entrando…';
    try {
      const r = await rpc('visita_entrar', { p_codigo: codigo, p_nome: nome });
      if (r?.id) { entra(r, nome); return; }
      if (r?.erro === 'cheio') { fim('Esse convite já está cheio', 'Todo mundo que podia entrar já entrou.'); return; }
      if (r?.erro === 'convite') { fim(); return; }
      $('nomeErro').textContent = 'Não deu certo. Tente de novo.';
    } catch (err) {
      $('nomeErro').textContent = 'Não consegui entrar. Confira a internet.';
    }
  });
  $('qNome').addEventListener('input', () => { $('nomeErro').textContent = ''; });

  function entra(r, nome) {
    V = r;
    LS.set('pipoca.visita', { c: codigo, id: r.id, nome });
    if (new URLSearchParams(location.search).get('c') !== codigo) history.replaceState(null, '', '?c=' + encodeURIComponent(codigo));
    mostra('telaApp');
    $('aNoite').hidden = !pode('votar');
    $('aPerguntar').hidden = !pode('perguntar');
    relogio();
    setInterval(relogio, 30000);
    carregaAlta();
    // Abre direto na noite de filme, se a casa estiver votando agora.
    if (pode('votar')) atualizaNoite().then(() => { if (noite && !noite.fim && aba === 'buscar' && !$('qBusca').value) vaiPara('noite'); });
  }
  function relogio() {
    const falta = Date.parse(V.expira) - Date.now();
    if (falta <= 0) { fim('O convite terminou', 'Valeu a visita! Pra usar de novo, peça um convite novo.'); return; }
    const h = Math.floor(falta / 3600e3), m = Math.floor((falta % 3600e3) / 60e3);
    $('tempo').textContent = 'Visita · ' + (h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`);
    $('tempo').title = 'Vale até ' + quando(V.expira);
  }

  // ---------- Abas
  function vaiPara(a) {
    aba = a;
    for (const b of document.querySelectorAll('.abas [data-aba]')) b.setAttribute('aria-selected', String(b.dataset.aba === a));
    $('sBuscar').hidden = a !== 'buscar';
    $('sNoite').hidden = a !== 'noite';
    $('sPerguntar').hidden = a !== 'perguntar';
    if (a === 'noite') atualizaNoite();
    if (a === 'perguntar') setTimeout(() => $('qPergunta').focus(), 50);
  }
  for (const b of document.querySelectorAll('.abas [data-aba]')) b.addEventListener('click', () => vaiPara(b.dataset.aba));

  // ---------- TMDB (com a chave de leitura da casa)
  async function tmdb(path, params = {}) {
    const q = new URLSearchParams({ language: 'pt-BR', ...params });
    const h = { accept: 'application/json' };
    const t = V?.tmdb || '';
    if (t.length > 40) h.Authorization = 'Bearer ' + t; else q.set('api_key', t);
    const r = await fetch('https://api.themoviedb.org/3' + path + '?' + q, { headers: h });
    if (!r.ok) throw new Error('TMDB ' + r.status);
    return r.json();
  }
  const norm = (r, midia) => ({
    midia: midia || r.media_type, id: r.id, titulo: r.title || r.name || '', orig: r.original_title || r.original_name || '',
    ano: Number(String(r.release_date || r.first_air_date || '').slice(0, 4)) || null,
    poster: r.poster_path || null, fundo: r.backdrop_path || null, sinopse: r.overview || '', nota: r.vote_average || 0
  });
  const cartaz = (x) => `<button class="pc" data-k="${x.midia}|${x.id}"><span class="th">${x.poster ? `<img loading="lazy" src="${IMG}w342${esc(x.poster)}" alt="">` : ''}</span><b>${esc(x.titulo)}</b><small>${esc([x.ano, x.midia === 'tv' ? 'Série' : 'Filme'].filter(Boolean).join(' · '))}</small></button>`;
  const vistos = new Map();
  function grade(el, lista) {
    for (const x of lista) vistos.set(x.midia + '|' + x.id, x);
    el.innerHTML = lista.length ? lista.map(cartaz).join('') : '<p class="vazio">Nada encontrado.</p>';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const x = vistos.get(b.dataset.k);
    if (x) abreFicha(x);
  });
  async function carregaAlta() {
    try {
      const d = await tmdb('/trending/all/week');
      grade($('resBusca'), (d.results || []).filter((r) => r.media_type === 'movie' || r.media_type === 'tv').map((r) => norm(r)).filter((x) => x.poster));
    } catch (e) { $('resBusca').innerHTML = '<p class="vazio">Não consegui carregar agora.</p>'; }
  }
  let buscaT = 0, buscaVez = 0;
  $('qBusca').addEventListener('input', () => {
    clearTimeout(buscaT);
    const q = $('qBusca').value.trim();
    buscaT = setTimeout(async () => {
      const vez = ++buscaVez;
      if (!q) { $('buscaTitulo').textContent = 'Em alta esta semana'; carregaAlta(); return; }
      $('buscaTitulo').textContent = 'Resultados';
      try {
        const d = await tmdb('/search/multi', { query: q, include_adult: 'false' });
        if (vez !== buscaVez) return;
        grade($('resBusca'), (d.results || []).filter((r) => (r.media_type === 'movie' || r.media_type === 'tv') && r.poster_path).map((r) => norm(r)));
      } catch (e) { if (vez === buscaVez) $('resBusca').innerHTML = '<p class="vazio">Não consegui buscar agora.</p>'; }
    }, 320);
  });

  // ---------- Ficha e play
  function fecha() { $('fundo').hidden = true; $('sheet').innerHTML = ''; }
  $('fundo').addEventListener('click', (e) => { if (e.target === $('fundo')) fecha(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('fundo').hidden) fecha(); });
  function linkPlay(x, imdb, t = null, ep = null, nomeEp = '') {
    const q = new URLSearchParams({ tipo: x.midia === 'tv' ? 'series' : 'movie', id: imdb, nome: x.titulo, visita: '1' });
    if (t != null) { q.set('s', t); q.set('e', ep); }
    if (nomeEp) q.set('ep', nomeEp);
    if (x.fundo) q.set('fundo', IMG + 'w1280' + x.fundo);
    return '../player/?' + q.toString();
  }
  async function abreFicha(x) {
    $('sheet').innerHTML = `<div class="capaFicha" style="background-image:url('${x.fundo ? IMG + 'w780' + esc(x.fundo) : x.poster ? IMG + 'w500' + esc(x.poster) : ''}')"><button class="x" id="fFecha" aria-label="Fechar">×</button></div>
      <div class="corpo"><h3>${esc(x.titulo)}</h3><p class="meta">${esc([x.ano, x.midia === 'tv' ? 'Série' : 'Filme', x.nota ? 'TMDB ' + x.nota.toFixed(1).replace('.', ',') : ''].filter(Boolean).join(' · '))}</p>
      <div id="fPlay"></div><p>${esc(x.sinopse || 'Sem sinopse.')}</p><div id="fEps"></div></div>`;
    $('fundo').hidden = false;
    $('sheet').scrollTop = 0;
    $('fFecha').onclick = fecha;
    if (!pode('play')) return;
    try {
      const d = await tmdb(`/${x.midia}/${x.id}`, { append_to_response: 'external_ids' });
      const imdb = d.imdb_id || d.external_ids?.imdb_id;
      if (!x.sinopse && d.overview) x.sinopse = d.overview;
      if (!imdb) { $('fPlay').innerHTML = '<p class="meta">Este título ainda não tem como tocar.</p>'; return; }
      if (x.midia === 'movie') { $('fPlay').innerHTML = `<a class="assistir" href="${esc(linkPlay(x, imdb))}">▶ Assistir</a>`; return; }
      const temps = (d.seasons || []).filter((s) => s.season_number > 0 && s.episode_count > 0);
      if (!temps.length) return;
      $('fEps').innerHTML = `<h2>Episódios</h2><div class="temps">${temps.map((s, i) => `<button data-t="${s.season_number}" aria-pressed="${i === 0}">Temporada ${s.season_number}</button>`).join('')}</div><div id="fLista"></div>`;
      const mostraTemp = async (n) => {
        $('fEps').querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.t === n)));
        $('fLista').innerHTML = '<p class="meta">Carregando…</p>';
        try {
          const t = await tmdb(`/tv/${x.id}/season/${n}`);
          $('fLista').innerHTML = (t.episodes || []).map((e) => `<a class="ep" href="${esc(linkPlay(x, imdb, n, e.episode_number, e.name || ''))}"><i>▶</i><span><b>${e.episode_number}. ${esc(e.name || 'Episódio ' + e.episode_number)}</b><small>${esc(e.runtime ? e.runtime + ' min' : '')}</small></span></a>`).join('');
        } catch (e) { $('fLista').innerHTML = '<p class="meta">Não consegui carregar os episódios.</p>'; }
      };
      $('fEps').querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => mostraTemp(+b.dataset.t); });
      $('fPlay').innerHTML = `<a class="assistir" href="${esc(linkPlay(x, imdb, temps[0].season_number, 1))}">▶ Assistir do começo</a>`;
      mostraTemp(temps[0].season_number);
    } catch (e) { $('fPlay').innerHTML = '<p class="meta">Não consegui preparar o play agora.</p>'; }
  }

  // ---------- Noite de filme: os mesmos cards da casa; o voto vai como o de qualquer um da casa.
  let noite = null, meus = {}, noiteT = 0;
  const nomeDe = (pid) => (V.casa || []).find((p) => p.id === pid)?.nome || (V.visitas || []).find((p) => p.id === pid)?.nome || 'Visita';
  async function atualizaNoite() {
    clearTimeout(noiteT);
    try {
      const r = await rpc('visita_noite', { p_codigo: codigo, p_id: V.id });
      if (r?.erro === 'convite') { fim(); return; }
      V.visitas = r.visitas || V.visitas;
      const por = r.noite || {};
      const ler = (v) => { try { return JSON.parse(v); } catch (e) { return null; } };
      const n = ler(por.noite);
      if (!n || !n.id || !Array.isArray(n.cards) || Date.now() - Date.parse(n.criada) > 6 * 3600e3 || por['noite:fim'] === n.id) noite = null;
      else {
        const votos = {};
        for (const [k, v] of Object.entries(por)) {
          if (!k.startsWith('noite:voto:')) continue;
          const o = ler(v);
          if (o && o.noite === n.id && o.v) votos[k.slice(11)] = o.v;
        }
        const res = ler(por['noite:resultado']);
        if (noite?.n.id !== n.id) meus = { ...(votos[V.id] || {}) };
        noite = { n, votos, resultado: res && res.noite === n.id ? res : null };
      }
    } catch (e) { /* tenta de novo daqui a pouco */ }
    if (aba === 'noite') desenhaNoite();
    noiteT = setTimeout(atualizaNoite, aba === 'noite' ? 4000 : 20000);
  }
  const cartaDe = (c) => ({ midia: c.midia, id: c.id, titulo: c.titulo, ano: c.ano, poster: c.poster, fundo: null, sinopse: '', nota: 0 });
  function desenhaNoite() {
    const el = $('noite');
    if (!noite) { el.innerHTML = '<p class="vazio">Ninguém da casa abriu uma noite de filme agora. Quando abrirem, ela aparece aqui pra você votar junto.</p>'; return; }
    const { n, votos } = noite;
    const quem = n.quem || [];
    const todos = { ...votos, [V.id]: meus };
    const match = n.cards.find((c) => quem.length && quem.every((pid) => todos[pid]?.[c.k] === 1));
    const escolhido = match || (noite.resultado && n.cards.find((c) => c.k === noite.resultado.k));
    const placar = `<div class="placar">${quem.map((pid) => `<div>${esc(pid === V.id ? 'Você' : nomeDe(pid))} <span>${Object.keys(todos[pid] || {}).length}/${n.cards.length}</span></div>`).join('')}</div>`;
    if (escolhido) {
      el.innerHTML = `<p class="meta">${match ? 'Deu match! O filme da noite é' : 'A roleta escolheu'}</p><h3>${esc(escolhido.titulo)}</h3><div class="carta">${escolhido.poster ? `<img src="${IMG}w500${esc(escolhido.poster)}" alt="">` : ''}</div>${pode('play') ? '<button class="forte" id="nFicha">Ver e assistir</button>' : ''}${placar}`;
      if ($('nFicha')) $('nFicha').onclick = () => abreFicha(cartaDe(escolhido));
      return;
    }
    if (!quem.includes(V.id)) {
      el.innerHTML = `<h3>A casa está escolhendo o filme</h3><p class="meta">${n.cards.length} opções. Quer votar junto?</p><button class="forte" id="nEntrar">Entrar na votação</button>${placar}`;
      $('nEntrar').onclick = async () => {
        $('nEntrar').disabled = true;
        try { if (!(await rpc('visita_na_noite', { p_codigo: codigo, p_id: V.id }))) toast('Não deu pra entrar na votação.'); } catch (e) { toast('Não consegui entrar agora.'); }
        atualizaNoite();
      };
      return;
    }
    const c = n.cards.find((x) => !(x.k in meus));
    if (!c) { el.innerHTML = `<h3>Pronto, você votou em tudo!</h3><p class="meta">Agora é esperar o resto da casa. Se todo mundo curtir o mesmo, ele aparece aqui.</p>${placar}`; return; }
    el.innerHTML = `<p class="meta">${Object.keys(meus).length + 1} de ${n.cards.length}</p><button class="carta" id="nCarta" aria-label="Ver a ficha de ${esc(c.titulo)}">${c.poster ? `<img src="${IMG}w500${esc(c.poster)}" alt="">` : ''}</button>
      <h3>${esc(c.titulo)}</h3><p class="meta">${esc([c.ano, c.midia === 'movie' ? 'Filme' : 'Série'].filter(Boolean).join(' · '))}</p>
      <div class="votos"><button id="nNao">👎 Passo</button><button class="sim" id="nSim">👍 Curti</button></div>${placar}`;
    const vota = async (v) => {
      meus[c.k] = v;
      desenhaNoite();
      try { await rpc('visita_votar', { p_codigo: codigo, p_id: V.id, p_votos: JSON.stringify({ noite: n.id, v: meus }) }); }
      catch (e) { toast('Não consegui mandar o voto. Confira a internet.'); }
    };
    $('nSim').onclick = () => vota(1);
    $('nNao').onclick = () => vota(0);
    // Arrastar o cartaz também vota (direita curte, esquerda passa); tocar abre a ficha.
    const capa = $('nCarta');
    let ini = null, dx = 0;
    capa.addEventListener('pointerdown', (ev) => { ini = ev.clientX; dx = 0; capa.style.transition = 'none'; });
    capa.addEventListener('pointermove', (ev) => { if (ini == null) return; dx = ev.clientX - ini; capa.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`; });
    const solta = () => {
      if (ini == null) return;
      ini = null;
      capa.style.transition = 'transform .2s ease';
      if (Math.abs(dx) > 90) vota(dx > 0 ? 1 : 0);
      else { capa.style.transform = ''; if (Math.abs(dx) < 8) abreFicha(cartaDe(c)); }
    };
    capa.addEventListener('pointerup', solta);
    capa.addEventListener('pointercancel', () => { ini = null; capa.style.transform = ''; });
  }

  // ---------- Perguntar ao Pipoca: o pedido vai pelo banco da casa (a chave do Gemini fica lá).
  const chat = LS.get('pipoca.visita.chat', null)?.c === codigo ? LS.get('pipoca.visita.chat', null).t : [];
  const SISTEMA = () => `Você é o Pipoca, o assistente de filmes e séries de uma casa. Agora você está ajudando uma visita, ` +
    `convidada da casa, a escolher o que ver. Fale português do Brasil, como um amigo que entende muito de cinema; responda do ` +
    `tamanho que a pergunta pedir. Use o que já foi dito na conversa. Só títulos que existem de verdade. Quando sugerir ou ` +
    `listar títulos, ponha em "titulos" (viram capas na tela; até 30). Hoje é ${new Date().toISOString().slice(0, 10)}. ` +
    `Responda somente com JSON: {"texto": "sua resposta", "titulos": [{"titulo": "título original", "ano": 2014, "tipo": "filme" ou "serie"}]}`;
  function desenhaChat(pensando = false) {
    if (!chat.length && !pensando) return;
    $('chat').innerHTML = chat.map((t, i) => `<div class="bolha eu">${esc(t.p)}</div>` + (t.r != null ? `<div class="bolha ele">${esc(t.r)}</div>` + (t.itens?.length ? `<div class="grade" style="margin:8px 0 14px">${t.itens.map(cartaz).join('')}</div>` : '') : '')).join('') +
      (pensando ? '<p class="pensa">✨ Pensando…</p>' : '');
    for (const t of chat) for (const x of t.itens || []) vistos.set(x.midia + '|' + x.id, x);
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  async function geminiPelaCasa(corpo) {
    // Os apelidos "latest" sempre existem; com a busca do Google primeiro, depois sem.
    const tentativas = [['gemini-flash-latest', true], ['gemini-flash-latest', false], ['gemini-flash-lite-latest', false]];
    let erro = 'ocupado';
    for (const [modelo, pesquisar] of tentativas) {
      const c = { ...corpo, generationConfig: { maxOutputTokens: 4000, ...(pesquisar ? {} : { responseMimeType: 'application/json' }) } };
      if (pesquisar) c.tools = [{ google_search: {} }];
      const p = await rpc('visita_perguntar', { p_codigo: codigo, p_id: V.id, p_modelo: modelo, p_corpo: c });
      if (p?.erro) return { erro: p.erro };
      const ate = Date.now() + 60000;
      let r = null;
      while (Date.now() < ate) {
        await espera(1200);
        r = await rpc('visita_resposta', { p_codigo: codigo, p_id: V.id, p_req: p.req });
        if (r?.pronto || r?.erro) break;
      }
      if (!r?.pronto) { erro = 'demora'; continue; }
      if (r.status === 200) {
        try {
          const d = JSON.parse(r.corpo);
          const texto = (d.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
          if (texto) return { texto };
        } catch (e) {}
        erro = 'formato';
        continue;
      }
      erro = r.status === 429 ? 'cota' : 'ocupado';
    }
    return { erro };
  }
  async function acharNoTMDB(t) {
    const midia = /s[eé]rie|tv/i.test(t.tipo || '') ? 'tv' : 'movie';
    const params = { query: t.titulo, include_adult: 'false' };
    if (t.ano) params[midia === 'tv' ? 'first_air_date_year' : 'year'] = t.ano;
    let d = await tmdb(`/search/${midia}`, params);
    if (!d.results?.length && t.ano) d = await tmdb(`/search/${midia}`, { query: t.titulo });
    const r = (d.results || [])[0];
    return r ? norm(r, midia) : null;
  }
  const ERROS = {
    convite: 'O convite terminou.', fechado: 'Este convite não inclui o assistente.', limite: 'Muitas perguntas nesta hora. Tente daqui a pouco.',
    chave: 'O assistente da casa não está ligado agora.', cota: 'O Gemini atingiu o limite de uso. Tente mais tarde.',
    demora: 'O Gemini demorou demais. Tente de novo.', ocupado: 'O Gemini está sobrecarregado agora. Tente de novo em um minuto.',
    formato: 'Não entendi a resposta do Gemini. Tente de novo.', pedido: 'Não consegui mandar a pergunta.'
  };
  let perguntando = false;
  $('fPergunta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = $('qPergunta').value.trim();
    if (!p || perguntando) return;
    perguntando = true;
    $('qPergunta').value = '';
    const troca = { p, r: null, itens: [] };
    chat.push(troca);
    desenhaChat(true);
    const hist = chat.slice(-13, -1).filter((t) => t.r).flatMap((t) => [{ role: 'user', parts: [{ text: t.p }] }, { role: 'model', parts: [{ text: t.r }] }]);
    try {
      const g = await geminiPelaCasa({ system_instruction: { parts: [{ text: SISTEMA() }] }, contents: [...hist, { role: 'user', parts: [{ text: p }] }] });
      if (g.erro) { troca.r = ERROS[g.erro] || ERROS.ocupado; if (g.erro === 'convite') fim(); }
      else {
        const a = g.texto.indexOf('{'), b = g.texto.lastIndexOf('}');
        let lido = null;
        try { lido = JSON.parse(g.texto.slice(a, b + 1)); } catch (err) {}
        troca.r = String(lido?.texto ?? g.texto).trim();
        const pedidos = (Array.isArray(lido?.titulos) ? lido.titulos : []).slice(0, 30);
        const achados = await Promise.all(pedidos.map((t) => acharNoTMDB(t).catch(() => null)));
        const ja = new Set();
        troca.itens = achados.filter((x) => x && x.poster && !ja.has(x.midia + x.id) && ja.add(x.midia + x.id));
      }
    } catch (err) { troca.r = ERROS.pedido; }
    perguntando = false;
    LS.set('pipoca.visita.chat', { c: codigo, t: chat.slice(-20) });
    desenhaChat();
  });

  desenhaChat();
  comecar();
})();
