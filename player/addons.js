// Pipoca Player: conversar com os add-ons do Stremio (o mesmo protocolo que o Nuvio usa).
// Cada add-on é um endereço: <base>/manifest.json diz o que ele sabe fazer, e
// <base>/stream/<tipo>/<id>.json devolve as fontes; <base>/subtitles/… as legendas.

export function base(url) {
  return String(url).trim().replace(/\/manifest\.json(\?.*)?$/i, '').replace(/\/+$/, '');
}

export async function comPrazo(promessa, ms, motivo = 'tempo esgotado') {
  let t;
  try {
    return await Promise.race([promessa, new Promise((_, rej) => (t = setTimeout(() => rej(new Error(motivo)), ms)))]);
  } finally {
    clearTimeout(t);
  }
}

async function json(url, ms) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = setTimeout(() => ctrl?.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl?.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const manifestos = new Map();
export function manifesto(url) {
  const b = base(url);
  if (!manifestos.has(b)) {
    manifestos.set(
      b,
      json(b + '/manifest.json', 10000).catch((e) => {
        manifestos.delete(b);
        throw e;
      })
    );
  }
  return manifestos.get(b);
}

/** O add-on responde a esse recurso ("stream", "subtitles") para esse tipo e esse id? */
export function atende(m, recurso, tipo, id) {
  if (!m) return false;
  for (const r of m.resources || []) {
    const nome = typeof r === 'string' ? r : r?.name;
    if (nome !== recurso) continue;
    const tipos = (typeof r === 'object' && r.types) || m.types || [];
    const prefixos = (typeof r === 'object' && r.idPrefixes) || m.idPrefixes;
    if (tipos.length && !tipos.includes(tipo)) continue;
    if (Array.isArray(prefixos) && prefixos.length && !prefixos.some((p) => String(id).startsWith(p))) continue;
    return true;
  }
  return false;
}

/**
 * Pede as fontes a todos os add-ons ao mesmo tempo. Espera todos responderem, ou 10 s depois
 * da primeira resposta com fontes, ou 25 s no total. aoChegar(n) conta as fontes que chegaram.
 */
export async function buscarFontes(addons, { tipo, videoId, aoChegar = () => {} }) {
  const todas = [];
  let primeira = null;
  const pedidos = addons.map(async (a, ordem) => {
    try {
      const m = await manifesto(a.url);
      if (!atende(m, 'stream', tipo, videoId)) return;
      const r = await json(`${base(a.url)}/stream/${tipo}/${encodeURIComponent(videoId)}.json`, 25000);
      const lista = Array.isArray(r?.streams) ? r.streams : [];
      lista.forEach((s, i) => todas.push({ ...s, _addon: a.nome || m.name || 'Add-on', _ordem: ordem * 10000 + i }));
      if (lista.length) {
        aoChegar(todas.length);
        primeira ||= Date.now();
      }
    } catch (e) {
      console.warn('[Pipoca Player] add-on sem resposta:', a.nome || '?', e?.message || e);
    }
  });
  const tudo = Promise.allSettled(pedidos);
  const inicio = Date.now();
  while (Date.now() - inicio < 25000) {
    const pronto = await Promise.race([tudo.then(() => true), new Promise((r) => setTimeout(() => r(false), 250))]);
    if (pronto) break;
    if (primeira && Date.now() - primeira > 10000) break;
  }
  return todas.sort((a, b) => a._ordem - b._ordem);
}

/** Legendas dos add-ons de legenda (OpenSubtitles e afins). */
export async function buscarLegendas(addons, { tipo, videoId, fonte }) {
  const extra = [];
  const hints = fonte?.behaviorHints || {};
  if (hints.videoHash) extra.push('videoHash=' + encodeURIComponent(hints.videoHash));
  if (hints.videoSize) extra.push('videoSize=' + encodeURIComponent(hints.videoSize));
  if (hints.filename) extra.push('filename=' + encodeURIComponent(hints.filename));
  const sufixo = extra.length ? '/' + extra.join('&') : '';
  const listas = await Promise.all(
    addons.map(async (a) => {
      try {
        const m = await manifesto(a.url);
        if (!atende(m, 'subtitles', tipo, videoId)) return [];
        const r = await json(`${base(a.url)}/subtitles/${tipo}/${encodeURIComponent(videoId)}${sufixo}.json`, 12000);
        return (Array.isArray(r?.subtitles) ? r.subtitles : []).map((s) => ({ ...s, _addon: a.nome || m.name || '' }));
      } catch (_) {
        return [];
      }
    })
  );
  const daFonte = Array.isArray(fonte?.subtitles) ? fonte.subtitles.map((s) => ({ ...s, _addon: 'da fonte' })) : [];
  const vistos = new Set();
  return [...daFonte, ...listas.flat()].filter((s) => s?.url && !vistos.has(s.url) && vistos.add(s.url));
}
