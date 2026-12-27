// Pipoca Player: qual fonte tocar. A mesma regra do Nuvio do navegador (pipocaAutoPlay.js):
// 1. uma que este navegador toca (HEVC/Dolby Vision só onde ele decodifica; AV1, VVC, 3D e
//    imagens de disco por último); 2. até 25 Mbps primeiro (carro e celular não seguram um
//    Remux 4K); 3. maior resolução; 4. Remux, Blu-ray, WEB-DL…; 5. legenda em português (ou
//    lançamento brasileiro), depois inglês; 6. maior bitrate. Ainda baixando (⏳) e CAM nunca.

const LIMITE_MBPS_NAVEGADOR = 25;

let hevcCache = null;
export function navegadorTocaHevc() {
  if (hevcCache !== null) return hevcCache;
  hevcCache = false;
  try {
    const tipos = ['video/mp4; codecs="hvc1.2.4.L153.B0"', 'video/mp4; codecs="hev1.2.4.L153.B0"'];
    const MS = globalThis.MediaSource || globalThis.ManagedMediaSource;
    if (MS?.isTypeSupported) hevcCache = tipos.some((t) => MS.isTypeSupported(t));
    if (!hevcCache && globalThis.document?.createElement) {
      const v = document.createElement('video');
      hevcCache = tipos.some((t) => Boolean(v.canPlayType?.(t)));
    }
  } catch (_) {
    hevcCache = false;
  }
  return hevcCache;
}

export function textoDa(fonte = {}) {
  const hints = fonte.behaviorHints || {};
  return [fonte.name, fonte.title, fonte.description, hints.filename].map((p) => String(p || '')).filter(Boolean).join('\n');
}

function trecho(texto, marca) {
  const i = texto.indexOf(marca);
  if (i < 0) return '';
  const resto = texto.slice(i + marca.length);
  const fim = resto.search(/[\n📁📝]/u);
  return (fim < 0 ? resto : resto.slice(0, fim)).toLowerCase();
}

function numeroAntes(unidade, texto) {
  const m = new RegExp(`([0-9]+(?:[.,][0-9]+)?)\\s*${unidade}\\b`, 'i').exec(texto);
  return m ? Number(m[1].replace(',', '.')) : null;
}

/** Só links diretos (http/https). Torrent puro, link externo e YouTube ficam de fora. */
export function tocavel(fonte = {}) {
  return /^https?:\/\//i.test(String(fonte.url || ''));
}

/** A nota de uma fonte, ou null para nunca escolher. */
export function nota(fonte = {}, { tocaHevc = navegadorTocaHevc(), noNavegador = true, telaPequena = false } = {}) {
  if (!tocavel(fonte)) return null;
  const texto = textoDa(fonte);
  const baixo = texto.toLowerCase();
  const tem = (re) => re.test(baixo);
  if (texto.includes('⏳') || tem(/\buncached\b|not cached/)) return null;
  if (tem(/\b(cam|camrip|hdcam|telesync|hdts|hd-ts|tc|hdtc|telecine|screener|scr)\b/)) return null;

  let tocaBem = 1;
  if (tem(/\.iso\b|\bbdmv\b|\bcomplete[ ._-]+(uhd[ ._-]+)?blu-?ray|\b(av1|vvc|h\.?266|3d|sbs)\b/)) tocaBem = 0;
  if (!tocaHevc && tem(/\b(hevc|x265|h\.?265)\b|\bdv\b|dolby ?vision|\bdovi\b/)) tocaBem = 0;
  // Fonte que precisa de cabeçalhos próprios: o <video> do navegador não manda.
  if (fonte.behaviorHints?.proxyHeaders?.request) tocaBem = 0;

  let resolucao = 0;
  if (tem(/2160p|\b4k\b|\buhd\b/)) resolucao = 4;
  else if (tem(/1440p/)) resolucao = 3;
  else if (tem(/1080p/)) resolucao = 2;
  else if (tem(/720p/)) resolucao = 1;
  // No celular o 4K não aparece na tela e demora mais para abrir: 1080p primeiro.
  if (telaPequena && resolucao > 2) resolucao = 1.5;

  let qualidade = 1;
  if (tem(/remux/)) qualidade = 5;
  else if (tem(/blu-?ray|\bbd-?rip\b|\bbr-?rip\b/)) qualidade = 4;
  else if (tem(/web-?rip/)) qualidade = 2;
  else if (tem(/web-?dl|\bweb\b/)) qualidade = 3;

  const legendas = trecho(texto, '📝');
  const audio = trecho(texto, '🌎');
  const pt = /portugu|pt-?br|brazil|brasil/;
  let legenda = 0;
  if (pt.test(legendas) || pt.test(audio) || tem(/legendad|dublad|curupira|\bbra\b|\bnacional\b/)) legenda = 2;
  else if (/english|\beng\b/.test(legendas) || (!legendas && tem(/\b(esubs?|msubs?|multi-?subs?)\b/))) legenda = 1;

  let bitrate = numeroAntes('mbps', baixo);
  if (bitrate == null) {
    const gb = numeroAntes('gb', baixo);
    const bytes = Number(fonte.behaviorHints?.videoSize) || 0;
    bitrate = gb != null ? gb * 1.1 : bytes ? (bytes / 1e9) * 1.1 : 0;
  }
  const cabe = noNavegador ? (bitrate > 0 && bitrate <= LIMITE_MBPS_NAVEGADOR ? 1 : 0) : 1;

  return [tocaBem, cabe, resolucao, qualidade, legenda, bitrate];
}

function maior(a, b) {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** As fontes que dá para escolher, da melhor para a pior (a ordem do add-on desempata). */
export function ordenar(fontes = [], opcoes = {}) {
  return fontes
    .map((fonte, i) => ({ fonte, nota: nota(fonte, opcoes), i }))
    .filter((x) => x.nota)
    .sort((a, b) => (maior(a.nota, b.nota) ? -1 : maior(b.nota, a.nota) ? 1 : a.i - b.i))
    .map((x) => x.fonte);
}

/** Um resumo curto para a lista de fontes: "2160p · Remux · 75 Mbps · 102 GB". */
export function resumo(fonte = {}) {
  const baixo = textoDa(fonte).toLowerCase();
  const partes = [];
  const res = /(2160p|1440p|1080p|720p|480p)/.exec(baixo)?.[1] || (/\b4k\b|\buhd\b/.test(baixo) ? '2160p' : '');
  if (res) partes.push(res);
  if (/remux/.test(baixo)) partes.push('Remux');
  else if (/blu-?ray|\bbd-?rip\b/.test(baixo)) partes.push('Blu-ray');
  else if (/web-?dl/.test(baixo)) partes.push('WEB-DL');
  else if (/web-?rip/.test(baixo)) partes.push('WEBRip');
  if (/\bdv\b|dolby ?vision|\bdovi\b/.test(baixo)) partes.push('DV');
  else if (/hdr/.test(baixo)) partes.push('HDR');
  const mbps = /([0-9]+(?:[.,][0-9]+)?)\s*mbps\b/i.exec(baixo)?.[1];
  if (mbps) partes.push(`${mbps.replace(',', '.')} Mbps`);
  const gb = /([0-9]+(?:[.,][0-9]+)?)\s*gb\b/i.exec(baixo)?.[1];
  if (gb) partes.push(`${gb.replace(',', '.')} GB`);
  if (/portugu|pt-?br|brazil|brasil|dublad|legendad/.test(baixo)) partes.push('PT');
  return partes.join(' · ');
}
