// Pipoca Player: legendas. Português primeiro (do Brasil antes), depois inglês.
// O Pipoca lê o SRT ou o WebVTT e desenha as falas ele mesmo, por cima do vídeo: assim o
// tamanho, a posição, o fundo e o atraso mudam na hora, também em tela cheia.

const NOMES = { pob: 'Português (Brasil)', por: 'Português', eng: 'Inglês', spa: 'Espanhol', fre: 'Francês', ita: 'Italiano', ger: 'Alemão' };

export function idioma(lang = '') {
  const l = String(lang).toLowerCase().replace('_', '-');
  if (/^(pob|pt-br|ptbr|pb)$|brazil|brasil|\(br\)/.test(l)) return 'pob';
  if (/^(por|pt|pt-pt)$|portug/.test(l)) return 'por';
  if (/^(eng|en)$|^en-|english|ingl/.test(l)) return 'eng';
  if (/^(spa|es)$|^es-|spanish|espa/.test(l)) return 'spa';
  if (/^(fre|fra|fr)$|french/.test(l)) return 'fre';
  if (/^(ita|it)$|italian/.test(l)) return 'ita';
  if (/^(ger|deu|de)$|german/.test(l)) return 'ger';
  return l || '?';
}

export function nomeIdioma(lang) {
  const c = idioma(lang);
  return NOMES[c] || String(lang || 'Sem idioma');
}

/** Da preferida para a menos: pt-BR, pt, inglês, o resto. */
export function ordenarLegendas(lista = []) {
  const peso = (s) => ({ pob: 0, por: 1, eng: 2 })[idioma(s.lang)] ?? 3;
  return lista.map((s, i) => ({ s, i })).sort((a, b) => peso(a.s) - peso(b.s) || a.i - b.i).map((x) => x.s);
}

function tempo(t) {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/.exec(t);
  if (!m) return NaN;
  return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
}

/** ASS/SSA (legendas de anime e fansub): só o texto das falas, com itálico. */
function lerAss(limpo) {
  let campos = null;
  let nosEventos = false;
  const falas = [];
  for (const l of limpo.split('\n')) {
    const secao = /^\s*\[([^\]]+)\]/.exec(l);
    if (secao) {
      nosEventos = secao[1].toLowerCase() === 'events';
      continue;
    }
    if (!nosEventos) continue;
    const formato = /^\s*Format\s*:\s*(.*)$/i.exec(l);
    if (formato) {
      campos = formato[1].split(',').map((c) => c.trim().toLowerCase());
      continue;
    }
    const d = /^\s*Dialogue\s*:\s*(.*)$/i.exec(l);
    if (!d || !campos) continue;
    const partes = d[1].split(',');
    const n = campos.length;
    const valores = partes.slice(0, n - 1).concat([partes.slice(n - 1).join(',')]);
    const v = Object.fromEntries(campos.map((c, i) => [c, (valores[i] || '').trim()]));
    const ini = tempo(v.start);
    const fim = tempo(v.end);
    if (!Number.isFinite(ini) || !Number.isFinite(fim)) continue;
    if (/\{[^}]*\\p[1-9]/.test(v.text || '')) continue; // desenho vetorial, não é fala
    const corpo = String(v.text || '')
      .replace(/\{\\i1\}/g, '<i>')
      .replace(/\{\\i0?\}/g, '</i>')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\[Nn]/g, '\n')
      .replace(/\\h/g, ' ')
      .trim();
    if (corpo) falas.push({ ini, fim, texto: corpo });
  }
  return falas.sort((x, y) => x.ini - y.ini);
}

/** SRT, WebVTT ou ASS → [{ ini, fim, texto }] em segundos, em ordem. */
export function lerLegenda(texto) {
  const limpo = String(texto).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/^\s*\[Script Info\]/im.test(limpo) || /^\s*Dialogue\s*:/m.test(limpo)) return lerAss(limpo);
  const falas = [];
  for (const bloco of limpo.split(/\n{2,}/)) {
    const linhas = bloco.split('\n').filter((l) => l.trim() !== '');
    const i = linhas.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = linhas[i].split('-->');
    const ini = tempo(a);
    const fim = tempo(b);
    if (!Number.isFinite(ini) || !Number.isFinite(fim)) continue;
    const corpo = linhas.slice(i + 1).join('\n').trim();
    if (corpo) falas.push({ ini, fim, texto: corpo });
  }
  return falas.sort((x, y) => x.ini - y.ini);
}

/** Baixa e lê a legenda (UTF-8, ou Latin-1 nas antigas). */
export async function baixarLegenda(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`legenda: HTTP ${r.status}`);
  const buf = await r.arrayBuffer();
  let texto = new TextDecoder('utf-8').decode(buf);
  if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(buf);
  const falas = lerLegenda(texto);
  if (!falas.length) throw new Error('legenda vazia');
  return falas;
}

/** As falas na tela no instante t (com o atraso já aplicado por quem chama). */
export function falasEm(falas, t) {
  let lo = 0;
  let hi = falas.length - 1;
  let ultimo = -1;
  while (lo <= hi) {
    const meio = (lo + hi) >> 1;
    if (falas[meio].ini <= t) {
      ultimo = meio;
      lo = meio + 1;
    } else hi = meio - 1;
  }
  const ativas = [];
  // Algumas falas se sobrepõem: olha um pouco para trás.
  for (let i = ultimo; i >= 0 && i > ultimo - 8; i -= 1) {
    if (falas[i].ini <= t && t < falas[i].fim) ativas.unshift(falas[i]);
  }
  return ativas;
}

/** Texto seguro para a tela: só itálico, negrito e quebra de linha. */
export function htmlDaFala(texto) {
  const esc = String(texto)
    .replace(/\{\\[^}]*\}/g, '') // marcas do ASS ({\an8} etc.)
    .replace(/<font[^>]*>|<\/font>/gi, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc
    .replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>')
    .replace(/&lt;[^&]*&gt;/g, '')
    .replace(/\n/g, '<br>');
}
