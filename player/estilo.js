// Pipoca Player: a aparência da legenda, com as mesmas opções do Nuvio (tamanho, cor, opacidade,
// negrito, fonte, contorno, sombra, fundo, cantos, posição, tirar descrições para surdos e
// idiomas preferidos). Fica guardada neste aparelho; na primeira vez, copia a do Nuvio do
// navegador, se houver.

export const PADRAO = Object.freeze({
  fontSize: 100, // %
  textColor: '#FFFFFF',
  textOpacity: 100, // %
  bold: false,
  fontId: 'default', // default | serif | mono
  outlineEnabled: true,
  outlineColor: '#000000',
  outlineSize: 2, // 1–5
  shadowEnabled: false,
  shadowOpacity: 75, // %
  shadowSize: 2, // 1–8
  backgroundColor: '#000000',
  backgroundOpacity: 0, // %
  backgroundRadius: 4, // px, 0–24
  posicao: 8, // % da altura, a partir de baixo
  stripSdh: false,
  idioma: 'pob',
  idioma2: 'eng'
});

export const CORES_TEXTO = [['#FFFFFF', 'Branco'], ['#FFE14D', 'Amarelo'], ['#7FE7FF', 'Ciano'], ['#9BFF8A', 'Verde'], ['#FF9ED8', 'Rosa'], ['#C8C8C8', 'Cinza']];
export const CORES_CONTORNO = [['#000000', 'Preto'], ['#3A3A3A', 'Cinza escuro'], ['#FFFFFF', 'Branco']];
export const CORES_FUNDO = [['#000000', 'Preto'], ['#2B2B2B', 'Cinza'], ['#0B1D3A', 'Azul escuro'], ['#3A0B1F', 'Vinho']];
export const FONTES = [['default', 'Padrão'], ['serif', 'Serifa'], ['mono', 'Máquina']];
export const IDIOMAS = [['pob', 'Português (Brasil)'], ['por', 'Português'], ['eng', 'Inglês'], ['spa', 'Espanhol'], ['off', 'Nenhum']];

const CHAVE = 'pipoca.player.legenda.estilo';
const lim = (v, a, b, p) => (Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : p);
const cor = (v, p) => (/^#[0-9a-f]{6}$/i.test(String(v || '').slice(0, 7)) ? String(v).slice(0, 7).toUpperCase() : p);

export function normalizar(e = {}) {
  const P = PADRAO;
  return {
    fontSize: lim(e.fontSize, 50, 250, P.fontSize),
    textColor: cor(e.textColor, P.textColor),
    textOpacity: lim(e.textOpacity, 20, 100, P.textOpacity),
    bold: e.bold === true,
    fontId: ['default', 'serif', 'mono'].includes(e.fontId) ? e.fontId : P.fontId,
    outlineEnabled: e.outlineEnabled !== false,
    outlineColor: cor(e.outlineColor, P.outlineColor),
    outlineSize: lim(e.outlineSize, 1, 5, P.outlineSize),
    shadowEnabled: e.shadowEnabled === true,
    shadowOpacity: lim(e.shadowOpacity, 0, 100, P.shadowOpacity),
    shadowSize: lim(e.shadowSize, 1, 8, P.shadowSize),
    backgroundColor: cor(e.backgroundColor, P.backgroundColor),
    backgroundOpacity: lim(e.backgroundOpacity, 0, 100, P.backgroundOpacity),
    backgroundRadius: lim(e.backgroundRadius, 0, 24, P.backgroundRadius),
    posicao: lim(e.posicao, 0, 45, P.posicao),
    stripSdh: e.stripSdh === true,
    idioma: e.idioma || P.idioma,
    idioma2: e.idioma2 || P.idioma2
  };
}

/** O estilo do Nuvio do navegador (mesmo endereço), convertido para o do Pipoca. */
export function doNuvio() {
  try {
    const chaves = Object.keys(localStorage).filter((k) => /^playerSettings/.test(k));
    for (const k of chaves) {
      const s = JSON.parse(localStorage.getItem(k) || 'null');
      const n = s?.subtitleStyle;
      if (!n) continue;
      // "#AARRGGBB" do Nuvio: alfa na frente.
      const fundo = String(n.backgroundColor || '');
      const alfa = /^#[0-9a-f]{8}$/i.test(fundo) ? Math.round((parseInt(fundo.slice(1, 3), 16) / 255) * 100) : 0;
      const corFundo = /^#[0-9a-f]{8}$/i.test(fundo) ? '#' + fundo.slice(3) : fundo;
      const idioma = { pt: 'por', 'pt-br': 'pob', ptbr: 'pob', en: 'eng', es: 'spa' }[String(n.preferredLanguage || '').toLowerCase()] || undefined;
      return normalizar({
        fontSize: n.fontSize,
        textColor: n.textColor,
        textOpacity: n.textOpacity,
        bold: n.bold,
        fontId: { serif: 'serif', mono: 'mono', monospace: 'mono' }[n.fontId] || 'default',
        outlineEnabled: n.outlineEnabled,
        outlineColor: n.outlineColor,
        outlineSize: n.outlineSize,
        shadowEnabled: n.shadowEnabled,
        shadowOpacity: n.shadowOpacity,
        shadowSize: n.shadowSize,
        backgroundColor: corFundo,
        backgroundOpacity: alfa,
        backgroundRadius: n.backgroundRadius,
        posicao: Number.isFinite(Number(n.verticalOffset)) ? 6 + 0.4 * Number(n.verticalOffset) : undefined,
        stripSdh: n.stripSdh,
        idioma
      });
    }
  } catch (_) {}
  return null;
}

export function ler() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (salvo) return normalizar(salvo);
    // Primeira vez: o estilo do Nuvio deste navegador, ou o que o player antigo guardava.
    const antigo = JSON.parse(localStorage.getItem('pipoca.player.prefs') || '{}');
    const base = doNuvio() || normalizar({});
    if (antigo.tam) base.fontSize = lim(antigo.tam * 100, 50, 250, base.fontSize);
    if (antigo.pos != null) base.posicao = lim(antigo.pos, 0, 45, base.posicao);
    if (antigo.fundo === true) base.backgroundOpacity = 55;
    return base;
  } catch (_) {
    return normalizar({});
  }
}

export function salvar(e) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(normalizar(e)));
  } catch (_) {}
}

function rgba(hex, opacidade) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(opacidade) / 100})`;
}

/** As variáveis de CSS que desenham a legenda. */
export function css(e) {
  const sombras = [];
  if (e.outlineEnabled) {
    const r = e.outlineSize;
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      sombras.push(`${(Math.cos(a) * r).toFixed(2)}px ${(Math.sin(a) * r).toFixed(2)}px 0 ${e.outlineColor}`);
    }
  }
  if (e.shadowEnabled) sombras.push(`${e.shadowSize}px ${e.shadowSize}px ${e.shadowSize * 2}px ${rgba('#000000', e.shadowOpacity)}`);
  return {
    '--leg-tam': String(e.fontSize / 100),
    '--leg-pos': `${e.posicao}%`,
    '--leg-cor': rgba(e.textColor, e.textOpacity),
    '--leg-peso': e.bold ? '800' : '600',
    '--leg-fonte': e.fontId === 'serif' ? 'Georgia, "Times New Roman", serif' : e.fontId === 'mono' ? '"Courier New", Courier, monospace' : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    '--leg-sombra': sombras.length ? sombras.join(',') : 'none',
    '--leg-fundo': e.backgroundOpacity > 0 ? rgba(e.backgroundColor, e.backgroundOpacity) : 'transparent',
    '--leg-cantos': `${e.backgroundRadius}px`
  };
}

/** Tira as descrições para surdos: [música], (risos), ♪ e "NOME:" no começo da fala. */
export function semSdh(texto) {
  return String(texto)
    .split('\n')
    .filter((l) => !/[♪♫]/.test(l)) // trecho de música cantada
    .map((l) =>
      l
        .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
        .replace(/^\s*[-–]?\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇÀÜ][A-ZÁÉÍÓÚÂÊÔÃÕÇÀÜ0-9 .'#&-]{1,30}:\s*/, (m) => (/^\s*[-–]/.test(m) ? '- ' : ''))
        .replace(/<(i|b|u)>\s*<\/\1>/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim()
    )
    .filter((l) => l && !/^[-–]$/.test(l))
    .join('\n');
}
