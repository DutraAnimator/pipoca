// Pipoca Player (protótipo): o Pipoca toca sozinho, sem abrir o Nuvio.
// As fontes vêm dos mesmos add-ons da conta do Nuvio; o "Continuar" é gravado na mesma conta.
//
// Endereço: player/?tipo=movie|series&id=tt…[&s=3&e=6][&pos=ms][&nome=…][&ep=…][&fundo=…]

import * as conta from './conta.js';
import { buscarFontes, buscarLegendas, comPrazo } from './addons.js';
import { ordenar, resumo, textoDa } from './escolha.js';
import { ordenarLegendas, nomeIdioma, idioma, baixarLegenda, falasEm, htmlDaFala } from './legendas.js';
import * as Estilo from './estilo.js';
import * as Visita from './visita.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const palco = $('palco');

// ---------- O pedido
const P = new URLSearchParams(location.search);
const tipo = P.get('tipo') === 'series' ? 'series' : 'movie';
const id = String(P.get('id') || '').trim();
const temporada = tipo === 'series' && P.get('s') != null ? Number(P.get('s')) : null;
const episodio = tipo === 'series' && P.get('e') != null ? Number(P.get('e')) : null;
const serie = tipo === 'series' && Number.isFinite(temporada) && Number.isFinite(episodio);
const videoId = serie ? `${id}:${temporada}:${episodio}` : id;
const nome = P.get('nome') || '';
const sxe = serie ? `S${String(temporada).padStart(2, '0')}E${String(episodio).padStart(2, '0')}` : '';
const nomeEp = P.get('ep') || '';
const fundo = /^https:\/\/image\.tmdb\.org\//.test(P.get('fundo') || '') ? P.get('fundo') : '';
let inicioMs = Math.max(0, Number(P.get('pos')) || 0);
// Play de uma visita (modo visita): as fontes vêm do convite e nada vai para a conta do Nuvio.
const VISITA = Visita.ehVisita();

// ---------- Estado
let fontes = [];          // da melhor para a pior
let atual = -1;           // índice da fonte tocando
let sessao = null;        // conversão de áudio (MSE), quando usada
let pedido = 0;           // cada abertura de fonte ganha um número; as antigas desistem
let comecou = false;
let abrindo = false;     // trocando de fonte: os erros do vídeo são da troca, não da reprodução
let tentouDeNovo = new Set();
let legendas = [];        // lista dos add-ons
let legendaAtual = null;  // { item, falas }
let addons = [];
const prefs = lerPrefs();

function lerPrefs() {
  const padrao = { tam: 1, pos: 8, fundo: true, volume: 1, legenda: 'auto' };
  try {
    return { ...padrao, ...JSON.parse(localStorage.getItem('pipoca.player.prefs') || '{}') };
  } catch (_) {
    return padrao;
  }
}
function salvarPrefs() {
  try {
    localStorage.setItem('pipoca.player.prefs', JSON.stringify(prefs));
  } catch (_) {}
}
let atraso = 0; // segundos; vale para a legenda escolhida agora
const estilo = Estilo.ler(); // a aparência da legenda (as opções do Nuvio)

// ---------- Textos na tela
const titulo = nome || (serie ? 'Série' : 'Filme');
const sub = [sxe, nomeEp].filter(Boolean).join(' · ');
$('cTitulo').textContent = titulo;
$('cSub').textContent = sub;
$('tTitulo').textContent = titulo;
$('tSub').textContent = sub;
document.title = (sub ? `${sxe} · ` : '') + titulo + ' · Pipoca';
if (fundo) $('carregando').style.backgroundImage = `url("${fundo.replace(/"/g, '')}")`;

function status(txt, { parado = false, detalhe = '' } = {}) {
  $('statusTxt').textContent = txt;
  $('status').classList.toggle('parado', parado);
  $('detalhe').textContent = detalhe;
}
function acoesAbertura(lista) {
  const box = $('cAcoes');
  box.textContent = '';
  for (const [rotulo, fn, forte] of lista) {
    const b = document.createElement('button');
    b.className = 'btn' + (forte ? ' forte' : '');
    b.textContent = rotulo;
    b.addEventListener('click', fn);
    box.appendChild(b);
  }
}
let avisoTimer = 0;
function aviso(txt, ms = 3000) {
  const a = $('aviso');
  a.textContent = txt;
  a.classList.add('mostra');
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => a.classList.remove('mostra'), ms);
}
function hora(seg) {
  if (!Number.isFinite(seg) || seg < 0) seg = 0;
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.floor(seg % 60);
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(s).padStart(2, '0');
}

// ---------- Voltar ao Pipoca
let saindo = false;
async function voltar() {
  if (saindo) return;
  saindo = true;
  await Promise.race([salvar({ keepalive: true }).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  fecharSessao();
  location.replace(VISITA ? Visita.enderecoDaVisita() : new URL('../?voltou=1', location.href).href);
}

// ---------- Conversão de áudio (a mesma biblioteca do Nuvio do navegador)
let libPromessa = null;
function lib() {
  if (!libPromessa) {
    libPromessa = import('./lib/audio-compat.js').catch((e) => {
      libPromessa = null;
      throw e;
    });
  }
  return libPromessa;
}
const podeConverter = (typeof MediaSource === 'function' || typeof window.ManagedMediaSource === 'function') && typeof WebAssembly === 'object' && typeof ReadableStream === 'function';
// Safari (Mac, iPhone, iPad) não abre MKV sozinho: o Pipoca reembala o arquivo enquanto toca.
const safari = /Apple/.test(navigator.vendor || '');
const ehMkv = (f) => /\.mkv(\b|$)/i.test(String(f?.behaviorHints?.filename || '') + ' ' + String(f?.url || '').split('?')[0]) || /📁[^\n]*\.mkv/i.test(String(f?.description || ''));
const semConversao = new Set();

function fecharSessao() {
  const s = sessao;
  sessao = null;
  try {
    s?.close();
  } catch (_) {}
}

// ---------- Abrir uma fonte
class Desistiu extends Error {}

function esperarComecar(meu, ms = 25000) {
  return new Promise((resolve, reject) => {
    let acabou = false;
    let inicioTocando = 0;
    const t0 = video.currentTime;
    const fim = (erro) => {
      if (acabou) return;
      acabou = true;
      clearTimeout(timer);
      clearInterval(olho);
      video.removeEventListener('error', aoErro);
      if (erro) reject(erro);
      else resolve();
    };
    const aoErro = () => fim(new Error(video.error?.message || `erro ${video.error?.code || ''} no vídeo`));
    const timer = setTimeout(() => fim(new Error('não começou em 25 s')), ms);
    const olho = setInterval(() => {
      if (meu !== pedido) return fim(new Desistiu());
      if (!video.paused && video.currentTime > t0 + 0.3) {
        inicioTocando ||= Date.now();
        // Tocando, mas sem imagem: o navegador não decodifica esse vídeo.
        if (video.videoWidth === 0 && Date.now() - inicioTocando > 1500) return fim(new Error('o navegador não mostra este vídeo'));
        if (video.videoWidth > 0) return fim();
      }
    }, 200);
    video.addEventListener('error', aoErro);
    const p = video.play();
    if (p?.catch) {
      p.catch((e) => {
        if (e?.name === 'NotAllowedError') {
          // O navegador quer um toque antes de tocar com som: vale como começou.
          $('tocar').hidden = false;
          fim();
        }
      });
    }
  });
}

async function abrirFonte(i, inicioSeg, opcoes = {}) {
  abrindo = true;
  try {
    return await abrirFonteJa(i, inicioSeg, opcoes);
  } finally {
    abrindo = false;
  }
}

async function abrirFonteJa(i, inicioSeg, { motivo = '' } = {}) {
  const meu = ++pedido;
  const fonte = fontes[i];
  atual = i;
  fecharSessao();
  $('tocar').hidden = true;
  video.removeAttribute('src');
  try {
    video.load();
  } catch (_) {}
  const nomeFonte = fonte.name ? String(fonte.name).replace(/\s+/g, ' ').trim() : fonte._addon;
  const det = [resumo(fonte), fonte._addon].filter(Boolean).join(' · ');
  if (!comecou) status(`Abrindo a fonte ${i + 1} de ${fontes.length}…`, { detalhe: (motivo ? motivo + ' ' : '') + nomeFonte + (det ? ' — ' + det : '') });
  else $('espera').hidden = false;

  let viaSessao = false;
  if (podeConverter && !semConversao.has(fonte.url)) {
    try {
      const L = await lib();
      // Lê o cabeçalho do arquivo quando o áudio pode precisar de conversão, ou para dar
      // para escolher entre várias faixas (o navegador sozinho não deixa).
      const reembalar = safari && ehMkv(fonte);
      if (reembalar || L.browserMayNeedConversion() || !('audioTracks' in video)) {
        fase(i, 'lendo o arquivo');
        const r = await L.probe(fonte.url, { timeoutMs: 12000, multiplas: true, sempre: reembalar });
        if (meu !== pedido) {
          if (r.convert) r.probe.input.dispose();
          throw new Desistiu();
        }
        if (r.convert) {
          fase(i, 'preparando o som');
          const s = new L.Session(video, r.probe, { onFatal: (e) => falhaSessao(s, e) });
          sessao = s;
          await s.attach(inicioSeg);
          if (meu !== pedido) throw new Desistiu();
          // A conversão começa do ponto pedido; o <video> precisa ir para lá também.
          if (inicioSeg > 0) video.currentTime = inicioSeg;
          viaSessao = true;
        } else {
          console.info('[Pipoca Player] toca direto:', r.reason);
          if (!/tempo esgotado/.test(String(r.reason))) semConversao.add(fonte.url);
        }
      }
    } catch (e) {
      if (e instanceof Desistiu) throw e;
      console.warn('[Pipoca Player] conversão:', e?.message || e);
      fecharSessao();
      semConversao.add(fonte.url);
    }
  }
  if (!viaSessao) {
    video.src = fonte.url;
    if (inicioSeg > 0) {
      video.addEventListener('loadedmetadata', () => {
        if (meu === pedido) video.currentTime = inicioSeg;
      }, { once: true });
    }
  }
  fase(i, 'carregando o começo');
  await esperarComecar(meu);
  if (meu !== pedido) throw new Desistiu();
  $('espera').hidden = true;
  return true;
}

/** Mostra em que parte da abertura a fonte está (antes de o filme começar). */
function fase(i, oQue) {
  if (!comecou) $('statusTxt').textContent = `Abrindo a fonte ${i + 1} de ${fontes.length}: ${oQue}…`;
}

// Uma fonte que demora demais, ou que a pessoa manda pular, dá lugar à próxima.
const PRAZO_FONTE = 45000;

/**
 * As três melhores fontes abertas juntas: a melhor que começar a mandar o filme vai para a frente,
 * em vez de esperar uma por uma (uma fonte da Usenet pode demorar para mandar o primeiro pedaço,
 * ou não mandar). A primeira da lista ganha três segundos a mais. Se o navegador não deixar testar
 * (CORS), segue na ordem de sempre, sem esperar.
 */
async function corridaDeFontes() {
  const n = Math.min(3, fontes.length);
  if (n < 2) return;
  const ctrl = Array.from({ length: n }, () => new AbortController());
  const res = new Array(n).fill(null);
  const testa = async (i) => {
    try {
      const r = await fetch(fontes[i].url, { headers: { Range: 'bytes=0-65535' }, signal: ctrl[i].signal, cache: 'no-store' });
      if (!r.ok || !r.body) { res[i] = false; return; }
      const leitor = r.body.getReader();
      const { value } = await leitor.read();
      leitor.cancel().catch(() => {});
      res[i] = !!(value && value.length);
    } catch (e) {
      if (e?.name !== 'AbortError') res[i] = 'cors';
    }
  };
  for (let i = 0; i < n; i += 1) testa(i);
  const inicio = Date.now();
  let primeiro = 0;
  try {
    while (Date.now() - inicio < 12000) {
      await new Promise((r) => setTimeout(r, 200));
      if (res[0] === true || res[0] === 'cors') return;
      const j = res.findIndex((v) => v === true);
      if (j > 0) {
        primeiro = primeiro || Date.now();
        const melhoresTentando = res.slice(0, j).some((v) => v === null);
        if (!melhoresTentando || Date.now() - primeiro > 3000) {
          const [f] = fontes.splice(j, 1);
          fontes.unshift(f);
          console.info('[Pipoca Player] corrida: a fonte', j + 1, 'respondeu primeiro');
          return;
        }
      }
      if (res.every((v) => v !== null)) return;
    }
  } finally {
    ctrl.forEach((c) => c.abort());
  }
}
let pularAtual = null;

/** Tenta a fonte i e, se não começar, as seguintes (até 6 no total). */
async function tocarAPartirDe(i, inicioSeg, { limite = 6 } = {}) {
  const ultimo = Math.min(fontes.length, i + limite);
  let motivo = '';
  for (let j = i; j < ultimo; j += 1) {
    try {
      const tentativa = abrirFonte(j, inicioSeg, { motivo });
      tentativa.catch(() => {});
      const pulo = new Promise((_, rej) => (pularAtual = () => rej(new Error('pulada'))));
      pulo.catch(() => {});
      try {
        await Promise.race([comPrazo(tentativa, PRAZO_FONTE, 'demorou demais para abrir'), pulo]);
      } catch (e) {
        if (e instanceof Desistiu) throw e;
        // Cancela a tentativa que ficou para trás.
        pedido += 1;
        fecharSessao();
        video.removeAttribute('src');
        try {
          video.load();
        } catch (_) {}
        throw e;
      } finally {
        pularAtual = null;
      }
      comecou = true;
      mostrarPlayer();
      // Prepara as miniaturas da barra com calma, depois que o filme já engrenou.
      setTimeout(() => { garanteMini(); }, 8000);
      return true;
    } catch (e) {
      if (e instanceof Desistiu) return false;
      console.warn('[Pipoca Player] fonte', j + 1, 'falhou:', e?.message || e);
      motivo = `A fonte ${j + 1} não abriu (${e?.message || 'erro'}).`;
      if (comecou) aviso(`A fonte não abriu. Tentando a próxima…`);
    }
  }
  $('espera').hidden = true;
  if (!comecou) {
    status('Nenhuma fonte abriu neste navegador.', { parado: true, detalhe: motivo });
    acoesAbertura([['Ver as fontes', () => abrirPainel('fontes'), true], ['Voltar ao Pipoca', voltar]]);
  } else {
    aviso('Nenhuma das próximas fontes abriu. Escolha outra na lista.', 5000);
  }
  return false;
}

function falhaSessao(s, e) {
  if (s !== sessao) return;
  console.warn('[Pipoca Player] conversão parou:', e?.message || e);
  const t = video.currentTime || 0;
  const f = fontes[atual];
  semConversao.add(f.url);
  fecharSessao();
  // Toca o arquivo direto do mesmo ponto (pode ficar sem som, mas não para).
  video.src = f.url;
  video.addEventListener('loadedmetadata', () => {
    video.currentTime = t;
    video.play().catch(() => {});
  }, { once: true });
  aviso('A conversão de áudio parou; tocando o arquivo direto.');
}

// Erro no meio do filme: tenta a mesma fonte de novo do mesmo ponto; depois, a próxima.
video.addEventListener('error', () => fonteFalhou());
function fonteFalhou() {
  if (!comecou || saindo || abrindo || !fontes[atual]) return;
  const t = video.currentTime || 0;
  const f = fontes[atual];
  if (!tentouDeNovo.has(f.url)) {
    tentouDeNovo.add(f.url);
    aviso('A fonte travou. Abrindo de novo…');
    abrirFonte(atual, t).catch(() => tocarAPartirDe(atual + 1, t));
  } else {
    aviso('A fonte caiu. Indo para a próxima…');
    tocarAPartirDe(atual + 1, t);
  }
}

// ---------- O player na tela
function mostrarPlayer() {
  $('carregando').hidden = true;
  $('controles').hidden = false;
  $('bProximo').hidden = !serie;
  atualizarBotoes();
  mexeu();
  desenharSelos();
  if (!legendas.length) carregarLegendas();
}

// ---------- Os selinhos do formato (4K, Dolby Vision, HDR, Atmos, 5.1)
// Aceso, na cor do tema: o arquivo tem e este aparelho está mostrando (ou tocando). Cinza: o
// arquivo tem, mas aqui não chega (tela sem HDR, Dolby Vision que o navegador não lê, som
// convertido para estéreo).
const combina = (q) => {
  try {
    return matchMedia(q).matches;
  } catch (_) {
    return false;
  }
};
const telaHDR = () => combina('(dynamic-range: high)') || combina('(video-dynamic-range: high)');
function aceita(tipo) {
  try {
    const MS = globalThis.MediaSource || globalThis.ManagedMediaSource;
    return Boolean(MS?.isTypeSupported?.(tipo)) || Boolean(video.canPlayType(tipo));
  } catch (_) {
    return false;
  }
}
const tocaDV = () => aceita('video/mp4; codecs="dvh1.08.06"') || aceita('video/mp4; codecs="dvh1.05.06"');
const CODEC_MP4 = { aac: 'mp4a.40.2', eac3: 'ec-3', ac3: 'ac-3', dts: 'dtsc', truehd: 'mlpa', opus: 'opus', flac: 'flac', mp3: 'mp4a.6B' };
const tocaAudio = (c) => c === 'aac' || (CODEC_MP4[c] ? aceita(`audio/mp4; codecs="${CODEC_MP4[c]}"`) : false);

function audioDoTexto(t) {
  if (/truehd/.test(t)) return 'truehd';
  if (/\bdts\b|dts[-. :]?(hd|x)/.test(t)) return 'dts';
  if (/\bddp|\bdd\+|e-?ac-?3|dolby digital plus/.test(t)) return 'eac3';
  if (/\bdd[257 .]|\bdd\b|\bac-?3\b|dolby digital/.test(t)) return 'ac3';
  if (/\baac\b/.test(t)) return 'aac';
  if (/\bopus\b/.test(t)) return 'opus';
  if (/\bflac\b/.test(t)) return 'flac';
  return '';
}
function rotuloAudio(c, t) {
  if (c === 'truehd') return 'Dolby TrueHD';
  if (c === 'dts') return /dts[-. :]?x\b/.test(t) ? 'DTS:X' : /dts[-. ]?hd/.test(t) ? 'DTS-HD MA' : 'DTS';
  return { eac3: 'Dolby Digital+', ac3: 'Dolby Digital', aac: 'AAC', opus: 'Opus', flac: 'FLAC', mp3: 'MP3' }[c] || c.toUpperCase();
}

/** [texto, aceso] de cada selinho da fonte que está tocando. */
async function calcularSelos() {
  const f = fontes[atual] || {};
  const t = textoDa(f).toLowerCase();
  const s = sessao && !sessao.closed ? sessao : null;
  const selos = [];
  const w = video.videoWidth;
  const h = video.videoHeight;
  let res = '';
  if (w && h) res = w >= 3800 || h >= 2100 ? '4K' : w >= 2500 || h >= 1400 ? '1440p' : w >= 1900 || h >= 1000 ? '1080p' : w >= 1260 || h >= 700 ? '720p' : `${h}p`;
  else {
    const m = /(2160p|1440p|1080p|720p|480p)/.exec(t)?.[1] || (/\b4k\b|\buhd\b/.test(t) ? '2160p' : '');
    res = m === '2160p' ? '4K' : m;
  }
  if (res) selos.push([res, true]);

  const codecV = String(s?.p?.videoCodecString || '');
  let transf = '';
  try {
    const cs = s?.p?.videoTrack?.getColorSpace ? await s.p.videoTrack.getColorSpace() : null;
    transf = String(cs?.transfer || '');
  } catch (_) {}
  const temDV = /^(dvh|dvhe|dva|dav1)/i.test(codecV) || /\bdv\b|dolby ?vision|\bdovi\b/.test(t);
  const temHDR10p = /hdr10\+|hdr10 ?plus|\bhdr10p\b/.test(t);
  const temHLG = transf === 'hlg' || /\bhlg\b/.test(t);
  const temHDR = transf === 'pq' || temHDR10p || /\bhdr(10)?\b/.test(t);
  const naTela = telaHDR();
  if (temDV) {
    // Pela conversão o vídeo vai como HEVC comum: o Dolby Vision só chega se o codec dele vier junto.
    const dv = naTela && tocaDV() && (!s || /^dv/i.test(codecV));
    selos.push(['Dolby Vision', dv]);
    if (!dv && temHDR) selos.push([temHDR10p ? 'HDR10+' : 'HDR10', naTela]);
  } else if (temHDR) selos.push([temHDR10p ? 'HDR10+' : 'HDR10', naTela]);
  else if (temHLG) selos.push(['HLG', naTela]);

  const faixa = s?.tracks?.[s.currentIndex ?? s.selectedIndex];
  const codecA = String(faixa?.codec || audioDoTexto(t));
  const nativo = faixa ? faixa.mode === 'copy' : codecA ? tocaAudio(codecA) : true;
  if (/atmos/.test(t) || /atmos/i.test(faixa?.name || '')) selos.push(['Dolby Atmos', nativo && codecA === 'eac3']);
  else if (codecA) selos.push([rotuloAudio(codecA, t), nativo]);
  const canais = faixa?.channelCount || (/(^|[^0-9.])7[ .]1(?![0-9])/.test(t) ? 8 : /(^|[^0-9.])5[ .]1(?![0-9])/.test(t) ? 6 : /(^|[^0-9.])2[ .]0(?![0-9])|stereo|estéreo/.test(t) ? 2 : 0);
  if (canais >= 7) selos.push(['7.1', nativo]);
  else if (canais >= 6) selos.push(['5.1', nativo]);
  else if (canais === 2) selos.push(['Estéreo', true]);
  return selos;
}

async function desenharSelos() {
  const el = $('selos');
  if (!el) return;
  const meu = pedido;
  let selos = [];
  try {
    selos = await calcularSelos();
  } catch (e) {
    console.warn('[Pipoca Player] selos:', e?.message || e);
  }
  if (meu !== pedido) return;
  el.textContent = '';
  for (const [texto, aceso] of selos) {
    const sp = document.createElement('span');
    sp.className = 'selo' + (aceso ? ' aceso' : '');
    sp.textContent = texto;
    sp.title = aceso ? 'Funcionando neste aparelho' : 'O arquivo tem, mas este aparelho não mostra';
    el.appendChild(sp);
  }
}
video.addEventListener('resize', () => {
  if (comecou) desenharSelos();
});

let escondeTimer = 0;
function mexeu() {
  palco.classList.remove('esconde');
  palco.classList.add('com-controles');
  clearTimeout(escondeTimer);
  escondeTimer = setTimeout(() => {
    if (!video.paused && $('painel').hidden && !arrastando) {
      palco.classList.add('esconde');
      palco.classList.remove('com-controles');
    }
  }, 3000);
}
['mousemove', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => palco.addEventListener(ev, mexeu, { passive: true }));

function atualizarBotoes() {
  $('bPlay').classList.toggle('tocando', !video.paused);
  $('icSom').innerHTML = video.muted || video.volume === 0
    ? '<path d="M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.5 2.5V12zM19 12a7 7 0 0 1-.6 2.8l1.5 1.5A9 9 0 0 0 21 12a9 9 0 0 0-7-8.8v2A7 7 0 0 1 19 12zM4.3 3 3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.3a7 7 0 0 1-2.3 1.2v2a9 9 0 0 0 3.7-1.8l2 2L21 19.7 4.3 3zM12 4 9.9 6.1 12 8.2V4z"/>'
    : '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z"/>';
  $('bLegendas').classList.toggle('ligado', Boolean(legendaAtual));
}

function alternarPlay() {
  if (video.paused) video.play().catch(() => {});
  else video.pause();
  pipocaPula($('bPlay'));
}

// Uma pipoquinha pula do lado do botão a cada play e a cada pausa.
const PIPOQUINHA = '<svg viewBox="0 0 60 60" aria-hidden="true"><g fill="#fff1dc"><circle cx="22" cy="26" r="14"/><circle cx="36" cy="20" r="14"/><circle cx="40" cy="36" r="12"/><circle cx="26" cy="40" r="12"/></g><circle cx="32" cy="16" r="5" fill="#fff"/><circle cx="30" cy="44" r="4" fill="#e9b877" opacity=".6"/></svg>';
let pipocaVez = 0;
function pipocaPula(botao) {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch (_) {}
  const r = botao.getBoundingClientRect();
  const x = r.width ? r.left + r.width / 2 : innerWidth / 2;
  const y = r.height ? r.top + r.height / 2 : innerHeight / 2;
  const p = document.createElement('div');
  p.className = 'pipoquinha';
  p.innerHTML = PIPOQUINHA;
  const lado = pipocaVez++ % 2 ? -1 : 1;
  p.style.left = x - 15 + 'px';
  p.style.top = y - 15 + 'px';
  p.style.setProperty('--dx', lado * (36 + Math.random() * 28) + 'px');
  document.body.appendChild(p);
  setTimeout(() => p.remove(), 1200);
}
function pular(seg) {
  const d = duracao();
  video.currentTime = Math.max(0, Math.min((d || Infinity) - 1, (video.currentTime || 0) + seg));
  mexeu();
}
function duracao() {
  const d = video.duration;
  return Number.isFinite(d) && d > 0 ? d : 0;
}

let arrastando = false;
const barra = $('barra');
function desenharBarra() {
  const d = duracao();
  if (!arrastando) {
    const p = d ? (video.currentTime / d) * 1000 : 0;
    barra.value = String(Math.round(p));
    barra.style.setProperty('--p', p / 10 + '%');
    $('agora').textContent = hora(video.currentTime);
  }
  $('total').textContent = hora(d);
}
barra.addEventListener('input', () => {
  arrastando = true;
  const d = duracao();
  barra.style.setProperty('--p', barra.value / 10 + '%');
  $('agora').textContent = hora((barra.value / 1000) * d);
  mostraPrevia(barra.value / 1000);
});
barra.addEventListener('change', () => {
  const d = duracao();
  if (d) video.currentTime = (barra.value / 1000) * d;
  arrastando = false;
  escondePrevia();
  mexeu();
});
// Com o mouse (computador, Tesla com mouse): a miniatura segue o ponteiro sobre a barra.
barra.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || arrastando) return;
  const r = barra.getBoundingClientRect();
  mostraPrevia(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
});
barra.addEventListener('pointerleave', () => { if (!arrastando) escondePrevia(); });

// ---------- Miniaturas na barra (como as da Netflix): a fonte mais leve do mesmo título
// O servidor aguenta duas conexões (teste-duas.html), então uma fonte pequena fica aberta
// à parte e só o quadro-chave mais perto do ponto da barra é decodificado.
let mini = null, miniTentou = false, previaVez = 0;
function bytesDa(f) {
  const m = /([0-9]+(?:[.,][0-9]+)?)\s*(TB|GB|MB)\b/i.exec(textoDa(f));
  return m ? Number(m[1].replace(',', '.')) * ({ tb: 1e12, gb: 1e9, mb: 1e6 }[m[2].toLowerCase()]) : null;
}
function fontesMiniatura() {
  const atualUrl = fontes[atual]?.url;
  const leves = fontes
    .filter((f) => f.url && f.url !== atualUrl && !/\b(hevc|x265|h\.?265|av1|10.?bit|hdr|dolby ?vision|dv)\b/i.test(textoDa(f)))
    .map((f) => ({ f, b: bytesDa(f) }))
    .filter((x) => x.b && x.b > 2e8)
    .sort((a, b) => a.b - b.b)
    .slice(0, 3)
    .map((x) => x.f);
  return fontes[atual]?.url ? leves.concat([fontes[atual]]) : leves;
}
let miniPromessa = null;
function garanteMini() {
  if (mini || miniTentou) return miniPromessa || Promise.resolve(mini);
  miniTentou = true;
  miniPromessa = (async () => {
    try {
      const L = await lib();
      if (!L.Miniaturas || !L.Miniaturas.suportado()) return null;
      const pequena = Math.min(screen.width || 9999, screen.height || 9999) < 600;
      // A mais leve que for mesmo o filme: um add-on que não conseguiu baixar manda um vídeo
      // curto de aviso no lugar, e ele não pode virar as miniaturas.
      for (const f of fontesMiniatura()) {
        const m = new L.Miniaturas(f.url, { largura: pequena ? 192 : 256 });
        try {
          await m.abrir();
          const d = duracao();
          if (!d || !m.duracao || Math.abs(m.duracao - d) <= Math.max(90, d * 0.05)) {
            mini = m;
            return m;
          }
          console.warn('[Pipoca Player] miniaturas: essa fonte não é o filme', Math.round(m.duracao), Math.round(d));
        } catch (e) {
          console.warn('[Pipoca Player] miniaturas: fonte não abriu', e?.message || e);
        }
        m.fechar?.();
      }
    } catch (_) {}
    return null;
  })();
  return miniPromessa;
}
async function mostraPrevia(fracao) {
  const d = duracao();
  const box = $('previaBarra');
  if (!d || !box) return;
  const t = fracao * d;
  const r = barra.getBoundingClientRect(), pr = barra.parentElement.getBoundingClientRect();
  const meia = (box.offsetWidth || 200) / 2;
  const x = Math.min(pr.width - meia, Math.max(meia, r.left - pr.left + fracao * r.width));
  box.hidden = false;
  box.style.left = x + 'px';
  $('previaHora').textContent = hora(t);
  const vez = ++previaVez;
  const m = await garanteMini();
  if (!m) return;
  const tela = await m.quadro(t);
  if (vez !== previaVez || !tela || box.hidden) return;
  const c = $('previaTela');
  if (c.width !== tela.width || c.height !== tela.height) { c.width = tela.width; c.height = tela.height; }
  c.getContext('2d').drawImage(tela, 0, 0);
  box.classList.add('com-quadro');
}
function escondePrevia() {
  previaVez++;
  const box = $('previaBarra');
  if (box) { box.hidden = true; box.classList.remove('com-quadro'); }
}

video.addEventListener('timeupdate', desenharBarra);
video.addEventListener('durationchange', desenharBarra);
video.addEventListener('play', () => {
  $('tocar').hidden = true;
  atualizarBotoes();
  mexeu();
  rodarLegenda();
});
video.addEventListener('pause', () => {
  atualizarBotoes();
  mexeu();
  if (comecou && !video.ended) salvar().catch(() => {});
});
video.addEventListener('volumechange', () => {
  atualizarBotoes();
  prefs.volume = video.muted ? prefs.volume : video.volume;
  salvarPrefs();
});
// Parado esperando dados por muito tempo (sem pausa): conta como fonte que caiu.
let relogioTravada = 0;
video.addEventListener('waiting', () => {
  if (comecou) $('espera').hidden = false;
  clearTimeout(relogioTravada);
  relogioTravada = setTimeout(() => {
    if (comecou && !video.paused && !abrindo && video.readyState < 3) fonteFalhou();
  }, 40000);
});
video.addEventListener('playing', () => {
  clearTimeout(relogioTravada);
  $('espera').hidden = true;
});
video.addEventListener('seeked', () => {
  $('espera').hidden = true;
  desenharLegenda(true);
});
video.volume = Math.max(0, Math.min(1, Number(prefs.volume) || 1));
$('volume').value = String(video.volume);
$('volume').addEventListener('input', (e) => {
  video.muted = false;
  video.volume = Number(e.target.value);
});

$('bPlay').addEventListener('click', alternarPlay);
$('tocar').addEventListener('click', () => {
  video.play().catch(() => {});
  pipocaPula($('tocar'));
});
$('bVolta10').addEventListener('click', () => pular(-10));
$('bAvanca10').addEventListener('click', () => pular(10));
$('bMudo').addEventListener('click', () => (video.muted = !video.muted));
$('bVoltar').addEventListener('click', voltar);
$('bTela').addEventListener('click', telaCheia);
// No app Pipoca do iPhone a página já ocupa a tela toda (é só deitar o celular); o tela cheia
// do iPhone mostraria só o vídeo, sem a nossa legenda.
const NO_APP = /PipocaApp/.test(navigator.userAgent);
if (NO_APP) $('bTela').style.display = 'none';
$('bFontes').addEventListener('click', () => abrirPainel('fontes'));
$('bAudio').addEventListener('click', () => abrirPainel('audio'));
// Perguntar ao Pipoca sobre o que está passando: pausa e abre o painel do assistente.
// (A visita não tem o assistente aqui: ela pergunta no Pipoca dela.)
if (VISITA) $('bPerguntar').style.display = 'none';
$('bPerguntar').addEventListener('click', () => {
  if (painelAberto !== 'perguntar') video.pause();
  abrirPainel('perguntar');
});
$('bLegendas').addEventListener('click', () => abrirPainel('legendas'));
$('bProximo').addEventListener('click', () => irParaProximo());
video.addEventListener('click', () => {
  if (!$('painel').hidden) return fecharPainel();
  const pausando = !video.paused;
  alternarPlay();
  // Como no controle da TV: tocar no filme pausa e abre a roda com as funções em volta.
  if (pausando) mostrarRoda();
});

// ---------- A roda (estilo game): as funções em volta do play, com o filme pausado.
function mostrarRoda() {
  if (!comecou || video.ended || !$('painel').hidden) return;
  const roda = $('roda');
  roda.querySelector('[data-f="inicio"]').hidden = serie;
  roda.querySelector('[data-f="proximo"]').hidden = !serie;
  roda.querySelector('[data-f="inicio"]').disabled = (video.currentTime || 0) < 30;
  roda.hidden = false;
}
function esconderRoda() {
  $('roda').hidden = true;
}
$('roda').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  esconderRoda();
  if (!b) return; // tocar fora fecha a roda; o filme fica pausado
  if (b.id === 'rodaPlay') return void video.play().catch(() => {});
  const f = b.dataset.f;
  if (f === 'inicio') {
    video.currentTime = 0;
    video.play().catch(() => {});
  } else if (f === 'proximo') irParaProximo();
  else abrirPainel(f);
});
video.addEventListener('play', esconderRoda);
video.addEventListener('dblclick', telaCheia);

function telaCheia() {
  if (NO_APP) return;
  const doc = document;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc);
    return;
  }
  // Primeiro o player inteiro (legenda e botões junto); se o navegador recusar, só o vídeo;
  // se nada der, avisa (o Tesla, por exemplo, decide pela barra dele).
  const recusou = () => aviso('Este navegador não deixa a página ficar em tela cheia. No Tesla, use o botão de expandir ao lado do endereço.', 6000);
  const soVideo = () => {
    if (video.requestFullscreen) video.requestFullscreen().catch(recusou);
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen(); // iPhone
    else recusou();
  };
  const el = palco;
  if (el.requestFullscreen) el.requestFullscreen().catch(soVideo);
  else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  else soVideo();
}

document.addEventListener('keydown', (e) => {
  if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
  const k = e.key;
  if (k === ' ' || k === 'k' || k === 'MediaPlayPause') { e.preventDefault(); alternarPlay(); }
  else if (k === 'ArrowLeft') { e.preventDefault(); pular(-10); }
  else if (k === 'ArrowRight') { e.preventDefault(); pular(10); }
  else if (k === 'ArrowUp') { e.preventDefault(); video.volume = Math.min(1, video.volume + 0.1); }
  else if (k === 'ArrowDown') { e.preventDefault(); video.volume = Math.max(0, video.volume - 0.1); }
  else if (k === 'f' || k === 'F') telaCheia();
  else if (k === 'm' || k === 'M') video.muted = !video.muted;
  else if (k === 'l' || k === 'L') abrirPainel('legendas');
  else if ((k === 'n' || k === 'N') && serie) irParaProximo();
  else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
    if (!$('painel').hidden) return fecharPainel();
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    e.preventDefault();
    voltar();
  }
});

// ---------- Painéis: fontes, áudio, legendas
let painelAberto = '';
function fecharPainel() {
  $('painel').hidden = true;
  painelAberto = '';
  desenharLegenda(true);
  mexeu();
}
function opcao(box, { titulo: t, detalhe, atual: marcado, aoEscolher }) {
  const b = document.createElement('button');
  b.className = 'opcao' + (marcado ? ' atual' : '');
  b.innerHTML = '<span class="marca"></span><span class="txt"><b></b><small></small></span>';
  b.querySelector('.marca').textContent = marcado ? '✓' : '';
  b.querySelector('b').textContent = t;
  b.querySelector('small').textContent = detalhe || '';
  if (!detalhe) b.querySelector('small').remove();
  b.addEventListener('click', aoEscolher);
  box.appendChild(b);
  return b;
}
function cabecalho(box, texto) {
  const h = document.createElement('h2');
  h.textContent = texto;
  const x = document.createElement('button');
  x.className = 'ico';
  x.title = 'Fechar';
  x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>';
  x.addEventListener('click', fecharPainel);
  h.appendChild(x);
  box.appendChild(h);
}
function secao(box, texto) {
  const h = document.createElement('h3');
  h.textContent = texto;
  box.appendChild(h);
}

function abrirPainel(qual, { refazer = false } = {}) {
  if (!refazer && painelAberto === qual && !$('painel').hidden) return fecharPainel();
  painelAberto = qual;
  esconderRoda();
  const box = $('painel');
  box.textContent = '';
  box.hidden = false;
  if (qual === 'velocidade') painelVelocidade(box);
  else if (qual === 'selos') painelSelos(box);
  else if (qual === 'fontes') painelFontes(box);
  else if (qual === 'audio') painelAudio(box);
  else if (qual === 'legendas') painelLegendas(box);
  else if (qual === 'aparencia') painelAparencia(box);
  else if (qual === 'perguntar') {
    import('./pergunta.js').then((m) => {
      if (painelAberto !== 'perguntar' || box.hidden) return;
      m.painelPerguntar(box, {
        tipo, id, temporada, episodio, nome: nome + (nomeEp ? ` — ${nomeEp}` : ''),
        minuto: Math.floor((video.currentTime || 0) / 60), cabecalho, secao
      });
    }).catch(() => aviso('Não consegui abrir o Perguntar.'));
  }
  if (!refazer) box.querySelector('.opcao, .par button')?.focus?.({ preventScroll: true });
  desenharLegenda(true);
  mexeu();
}

function painelVelocidade(box) {
  cabecalho(box, 'Velocidade');
  for (const v of [0.75, 1, 1.25, 1.5, 2]) {
    opcao(box, {
      titulo: `${String(v).replace('.', ',')}x`,
      detalhe: v === 1 ? 'Normal' : '',
      atual: Math.abs((video.playbackRate || 1) - v) < 0.01,
      aoEscolher: () => {
        video.playbackRate = v;
        fecharPainel();
        aviso(`Velocidade ${String(v).replace('.', ',')}x`);
      }
    });
  }
}

async function painelSelos(box) {
  cabecalho(box, 'Selinhos');
  let selos = [];
  try {
    selos = await calcularSelos();
  } catch (_) {}
  if (painelAberto !== 'selos') return;
  for (const [texto, aceso] of selos) {
    opcao(box, { titulo: texto, detalhe: aceso ? 'Funcionando neste aparelho' : 'O arquivo tem, mas este aparelho não mostra', atual: aceso, aoEscolher: () => {} });
  }
  const f = fontes[atual];
  if (f) opcao(box, { titulo: 'Fonte', detalhe: [resumo(f), f._addon].filter(Boolean).join(' · '), aoEscolher: () => abrirPainel('fontes') });
}

function painelFontes(box) {
  cabecalho(box, `Fontes (${fontes.length})`);
  if (!fontes.length) {
    const p = document.createElement('p');
    p.textContent = 'Nenhuma fonte que o navegador toque.';
    box.appendChild(p);
    return;
  }
  fontes.forEach((f, i) => {
    const nomeF = String(f.name || f._addon || 'Fonte').replace(/\s+/g, ' ').trim();
    opcao(box, {
      titulo: `${i + 1}. ${nomeF}`,
      detalhe: [resumo(f), f._addon].filter(Boolean).join(' · '),
      atual: i === atual,
      aoEscolher: () => {
        fecharPainel();
        const t = comecou ? video.currentTime || 0 : inicioMs / 1000;
        if (!comecou) {
          $('carregando').hidden = false;
          status('Abrindo…');
        }
        tocarAPartirDe(i, t, { limite: 1 });
      }
    });
  });
}

function painelAudio(box) {
  cabecalho(box, 'Áudio');
  const faixas = sessao?.tracks || [];
  if (faixas.length) {
    const escolhida = sessao.currentIndex ?? sessao.selectedIndex;
    faixas.forEach((f) => {
      const canais = f.channelCount >= 8 ? '7.1' : f.channelCount >= 6 ? '5.1' : f.channelCount === 2 ? 'estéreo' : f.channelCount === 1 ? 'mono' : f.channelCount ? `${f.channelCount} canais` : '';
      const conv = f.mode === 'transcode' ? 'convertido para o navegador' : f.mode === 'unsupported' ? 'não toca aqui' : '';
      opcao(box, {
        titulo: (f.language ? nomeIdioma(f.language) : 'Faixa ' + (f.index + 1)) + (f.name ? ` — ${f.name}` : ''),
        detalhe: [String(f.codec || '').toUpperCase(), canais, conv].filter(Boolean).join(' · '),
        atual: f.index === escolhida,
        aoEscolher: () => {
          if (f.mode === 'unsupported') return aviso('Essa faixa não toca neste navegador.');
          const tocando = !video.paused;
          sessao.selectAudio(f.index).then(() => {
            if (tocando) video.play().catch(() => {});
            desenharSelos();
          });
          aviso('Trocando o áudio…');
          fecharPainel();
        }
      });
    });
    return;
  }
  const nativas = video.audioTracks;
  if (nativas && nativas.length > 1) {
    for (let i = 0; i < nativas.length; i += 1) {
      const t = nativas[i];
      opcao(box, {
        titulo: (t.language ? nomeIdioma(t.language) : `Faixa ${i + 1}`) + (t.label ? ` — ${t.label}` : ''),
        atual: t.enabled,
        aoEscolher: () => {
          for (let j = 0; j < nativas.length; j += 1) nativas[j].enabled = j === i;
          fecharPainel();
        }
      });
    }
    return;
  }
  const p = document.createElement('p');
  p.style.cssText = 'margin:6px 12px;color:var(--suave)';
  p.textContent = 'Este arquivo tem uma faixa de áudio só.';
  box.appendChild(p);
}

let outrosIdiomasAbertos = false;
function painelLegendas(box) {
  cabecalho(box, 'Legendas');
  // Os ajustes em cima: não precisa rolar a lista para achar.
  opcao(box, {
    titulo: 'Aa  Aparência da legenda ›',
    detalhe: 'Cor, contorno, sombra, fundo, fonte, idiomas…',
    aoEscolher: () => abrirPainel('aparencia')
  });
  ajusteTamanho(box);
  ajustePosicao(box);
  ajuste(box, 'Atraso', () => `${atraso > 0 ? '+' : ''}${atraso.toFixed(2).replace(/0$/, '')} s`, (d) => {
    atraso = Math.round((atraso + d * 0.25) * 100) / 100;
  }, ['−', '+'], 'Adiantar (−) ou atrasar (+) a legenda');

  secao(box, 'Escolher a legenda');
  opcao(box, {
    titulo: 'Sem legenda',
    atual: !legendaAtual,
    aoEscolher: () => {
      escolherLegenda(null, { manual: true });
      fecharPainel();
    }
  });
  if (!legendas.length) {
    const p = document.createElement('p');
    p.style.cssText = 'margin:6px 12px;color:var(--suave)';
    p.textContent = carregandoLegendas ? 'Procurando legendas…' : 'Nenhuma legenda encontrada para este título.';
    box.appendChild(p);
  }
  // Agrupadas por idioma: os preferidos à mostra (até 4 de cada), os outros recolhidos.
  const grupos = new Map();
  for (const s of legendas) {
    const k = idioma(s.lang);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(s);
  }
  const preferidos = new Set([estilo.idioma, estilo.idioma2, 'pob', 'por', 'eng', idioma(legendaAtual?.item?.lang || '')]);
  const item = (k, s, i, total) =>
    opcao(box, {
      titulo: `${nomeIdioma(k)} ${total > 1 ? i + 1 : ''}`.trim(),
      detalhe: [s._addon, s.id && String(s.id).length < 40 ? s.id : ''].filter(Boolean).join(' · '),
      atual: legendaAtual?.item === s,
      aoEscolher: () => {
        escolherLegenda(s, { manual: true });
        fecharPainel();
      }
    });
  const outros = [];
  for (const [k, lista] of grupos) {
    if (!preferidos.has(k)) {
      outros.push([k, lista]);
      continue;
    }
    lista.slice(0, 4).forEach((s, i) => item(k, s, i, lista.length));
  }
  if (outros.length) {
    const total = outros.reduce((n, [, l]) => n + Math.min(l.length, 4), 0);
    opcao(box, {
      titulo: outrosIdiomasAbertos ? 'Esconder os outros idiomas' : `Outros idiomas (${total}) ›`,
      detalhe: outrosIdiomasAbertos ? '' : outros.map(([k]) => nomeIdioma(k)).slice(0, 6).join(', '),
      aoEscolher: () => {
        outrosIdiomasAbertos = !outrosIdiomasAbertos;
        abrirPainel('legendas', { refazer: true });
      }
    });
    if (outrosIdiomasAbertos) for (const [k, lista] of outros) lista.slice(0, 4).forEach((s, i) => item(k, s, i, lista.length));
  }
}

function ajusteTamanho(box) {
  ajuste(box, 'Tamanho', () => `${estilo.fontSize}%`, (d) => mudarEstilo(() => (estilo.fontSize = Math.max(50, Math.min(250, estilo.fontSize + d * 10)))));
}
function ajustePosicao(box) {
  ajuste(box, 'Posição', () => (estilo.posicao <= 1 ? 'embaixo' : `${estilo.posicao}% acima`), (d) => mudarEstilo(() => (estilo.posicao = Math.max(0, Math.min(45, estilo.posicao + d * 2)))), ['↓', '↑']);
}

/** Todas as opções de aparência do Nuvio, com a legenda de exemplo aparecendo na tela. */
function painelAparencia(box) {
  const h = document.createElement('h2');
  const voltarB = document.createElement('button');
  voltarB.className = 'rotulo';
  voltarB.textContent = '‹ Legendas';
  voltarB.addEventListener('click', () => abrirPainel('legendas'));
  h.appendChild(voltarB);
  const x = document.createElement('button');
  x.className = 'ico';
  x.title = 'Fechar';
  x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>';
  x.addEventListener('click', fecharPainel);
  h.appendChild(x);
  box.appendChild(h);
  // Prévia dentro do painel (no celular o painel cobre o vídeo).
  const previa = document.createElement('div');
  previa.className = 'previa';
  previa.innerHTML = '<span>Assim fica a legenda.<br><i>Segunda linha de exemplo</i></span>';
  box.appendChild(previa);

  secao(box, 'Texto');
  ajusteTamanho(box);
  cores(box, 'Cor', Estilo.CORES_TEXTO, () => estilo.textColor, (c) => (estilo.textColor = c));
  ajuste(box, 'Opacidade', () => `${estilo.textOpacity}%`, (d) => mudarEstilo(() => (estilo.textOpacity = Math.max(20, Math.min(100, estilo.textOpacity + d * 10)))));
  chave(box, 'Negrito', () => estilo.bold, (v) => (estilo.bold = v));
  chave(box, 'Itálico', () => estilo.italic, (v) => (estilo.italic = v));
  escolhas(box, 'Fonte', Estilo.FONTES, () => estilo.fontId, (v) => (estilo.fontId = v));

  secao(box, 'Contorno');
  chave(box, 'Contorno', () => estilo.outlineEnabled, (v) => (estilo.outlineEnabled = v));
  cores(box, 'Cor do contorno', Estilo.CORES_CONTORNO, () => estilo.outlineColor, (c) => (estilo.outlineColor = c));
  ajuste(box, 'Espessura', () => String(estilo.outlineSize), (d) => mudarEstilo(() => (estilo.outlineSize = Math.max(1, Math.min(5, estilo.outlineSize + d)))));

  secao(box, 'Sombra');
  chave(box, 'Sombra', () => estilo.shadowEnabled, (v) => (estilo.shadowEnabled = v));
  ajuste(box, 'Intensidade', () => `${estilo.shadowOpacity}%`, (d) => mudarEstilo(() => (estilo.shadowOpacity = Math.max(0, Math.min(100, estilo.shadowOpacity + d * 25)))));
  ajuste(box, 'Distância', () => String(estilo.shadowSize), (d) => mudarEstilo(() => (estilo.shadowSize = Math.max(1, Math.min(8, estilo.shadowSize + d)))));

  secao(box, 'Fundo');
  ajuste(box, 'Opacidade do fundo', () => (estilo.backgroundOpacity ? `${estilo.backgroundOpacity}%` : 'sem fundo'), (d) => mudarEstilo(() => (estilo.backgroundOpacity = Math.max(0, Math.min(100, estilo.backgroundOpacity + d * 10)))));
  cores(box, 'Cor do fundo', Estilo.CORES_FUNDO, () => estilo.backgroundColor, (c) => {
    estilo.backgroundColor = c;
    if (!estilo.backgroundOpacity) estilo.backgroundOpacity = 60;
  });
  ajuste(box, 'Cantos', () => `${estilo.backgroundRadius}px`, (d) => mudarEstilo(() => (estilo.backgroundRadius = Math.max(0, Math.min(24, estilo.backgroundRadius + d * 2)))));

  secao(box, 'Posição e texto');
  ajustePosicao(box);
  chave(box, 'Tirar sons e descrições [música], (risos)', () => estilo.stripSdh, (v) => (estilo.stripSdh = v));

  secao(box, 'Idiomas');
  escolhas(box, 'Preferido', Estilo.IDIOMAS.filter(([k]) => k !== 'off'), () => estilo.idioma, (v) => (estilo.idioma = v));
  escolhas(box, 'Se não tiver', Estilo.IDIOMAS, () => estilo.idioma2, (v) => (estilo.idioma2 = v));

  secao(box, '');
  const doNuvio = Estilo.doNuvio();
  if (doNuvio) {
    opcao(box, {
      titulo: 'Usar o estilo do Nuvio deste navegador',
      aoEscolher: () => {
        mudarEstilo(() => Object.assign(estilo, doNuvio));
        abrirPainel('aparencia', { refazer: true });
      }
    });
  }
  opcao(box, {
    titulo: 'Voltar ao padrão',
    aoEscolher: () => {
      mudarEstilo(() => Object.assign(estilo, Estilo.normalizar({})));
      abrirPainel('aparencia', { refazer: true });
    }
  });
}

// O assistente do player muda o jeito da legenda ("deixa amarela e em itálico") na hora.
window.addEventListener('pipoca:legenda', (ev) => {
  const p = ev.detail;
  if (!p) return;
  mudarEstilo(() => Object.assign(estilo, Estilo.comPedido(estilo, p)));
  aviso(`Legenda ${Estilo.descrever(p)}.`);
});

function mudarEstilo(fn) {
  fn();
  Object.assign(estilo, Estilo.normalizar(estilo));
  Estilo.salvar(estilo);
  aplicarEstiloLegenda();
  desenharLegenda(true);
}

function linhaAjuste(box, rotulo) {
  const linha = document.createElement('div');
  linha.className = 'ajuste';
  linha.innerHTML = '<span></span><span class="par"></span>';
  linha.firstChild.textContent = rotulo;
  box.appendChild(linha);
  return linha.querySelector('.par');
}

function chave(box, rotulo, valor, mudar) {
  const par = linhaAjuste(box, rotulo);
  const b = document.createElement('button');
  b.className = 'chave';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-pressed', String(valor()));
  b.setAttribute('aria-label', rotulo);
  b.addEventListener('click', () => {
    mudarEstilo(() => mudar(!valor()));
    b.setAttribute('aria-pressed', String(valor()));
  });
  par.appendChild(b);
}

function cores(box, rotulo, lista, valor, mudar) {
  const par = linhaAjuste(box, rotulo);
  par.classList.add('cores');
  for (const [c, nomeCor] of lista) {
    const b = document.createElement('button');
    b.className = 'cor';
    b.style.background = c;
    b.title = nomeCor;
    b.setAttribute('aria-label', nomeCor);
    b.setAttribute('aria-pressed', String(valor() === c));
    b.addEventListener('click', () => {
      mudarEstilo(() => mudar(c));
      par.querySelectorAll('.cor').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    });
    par.appendChild(b);
  }
}

function escolhas(box, rotulo, lista, valor, mudar) {
  const par = linhaAjuste(box, rotulo);
  par.classList.add('chips');
  for (const [v, nomeV] of lista) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = nomeV;
    b.setAttribute('aria-pressed', String(valor() === v));
    b.addEventListener('click', () => {
      mudarEstilo(() => mudar(v));
      par.querySelectorAll('.chip').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    });
    par.appendChild(b);
  }
}

function ajuste(box, rotulo, valor, mudar, sinais = ['−', '+'], dica = '') {
  const linha = document.createElement('div');
  linha.className = 'ajuste';
  linha.innerHTML = '<span></span><span class="par"></span>';
  linha.firstChild.textContent = rotulo;
  if (dica) linha.title = dica;
  const par = linha.querySelector('.par');
  const mostra = document.createElement('span');
  mostra.className = 'valor';
  const aplicar = (d) => {
    mudar(d);
    mostra.textContent = valor();
    desenharLegenda(true);
  };
  if (sinais[0]) {
    const menos = document.createElement('button');
    menos.textContent = sinais[0];
    menos.addEventListener('click', () => aplicar(-1));
    par.appendChild(menos);
  }
  mostra.textContent = valor();
  par.appendChild(mostra);
  const mais = document.createElement('button');
  mais.textContent = sinais[1];
  mais.addEventListener('click', () => aplicar(1));
  par.appendChild(mais);
  box.appendChild(linha);
}

// ---------- Legendas
let carregandoLegendas = false;
async function carregarLegendas() {
  if (carregandoLegendas) return;
  carregandoLegendas = true;
  try {
    let lista = await buscarLegendas(addons, { tipo, videoId, fonte: fontes[atual] });
    if (!lista.length) {
      // Sem add-on de legendas na conta: o OpenSubtitles público do Stremio.
      lista = await buscarLegendas([{ url: 'https://opensubtitles-v3.strem.io/manifest.json', nome: 'OpenSubtitles' }], { tipo, videoId, fonte: fontes[atual] });
    }
    // As legendas que vêm com as outras versões do mesmo filme também valem para esta (o tempo
    // costuma bater; se não bater, dá para acertar o atraso).
    const vistas = new Set(lista.map((x) => x.url));
    const deOutras = fontes
      .filter((f, i) => i !== atual && Array.isArray(f?.subtitles))
      .flatMap((f) => f.subtitles.map((x) => ({ ...x, _addon: 'outra versão' })))
      .filter((x) => x?.url && !vistas.has(x.url) && vistas.add(x.url));
    legendas = ordenarLegendas([...lista, ...deOutras]);
    if (painelAberto === 'legendas' && !$('painel').hidden) {
      $('painel').textContent = '';
      painelLegendas($('painel'));
    }
    if (!legendaAtual) {
      // Sempre português (de qualquer versão) primeiro; inglês só quando não houver nenhuma em
      // português. Depois, a última escolhida à mão e os idiomas da aparência.
      const base = ['pob', 'eng', prefs.legenda !== 'auto' ? prefs.legenda : null, estilo.idioma, estilo.idioma2];
      const quer = [...new Set(base.flatMap((k) => (k === 'pob' ? ['pob', 'por'] : k === 'por' ? ['por', 'pob'] : [k])))].filter((k) => k && k !== 'off');
      for (const k of quer) {
        const achada = legendas.filter((s) => idioma(s.lang) === k);
        for (const s of achada.slice(0, 3)) {
          if (await escolherLegenda(s)) return;
        }
      }
    }
  } catch (e) {
    console.warn('[Pipoca Player] legendas:', e?.message || e);
  } finally {
    carregandoLegendas = false;
  }
}

async function escolherLegenda(item, { manual = false } = {}) {
  if (!item) {
    legendaAtual = null;
    if (manual) {
      prefs.legenda = 'off';
      salvarPrefs();
    }
    desenharLegenda(true);
    atualizarBotoes();
    return true;
  }
  try {
    const falas = await baixarLegenda(item.url);
    legendaAtual = { item, falas };
    atraso = 0;
    if (manual) {
      prefs.legenda = idioma(item.lang);
      salvarPrefs();
      aviso(`Legenda: ${nomeIdioma(item.lang)}`);
    }
    atualizarBotoes();
    desenharLegenda(true);
    rodarLegenda();
    return true;
  } catch (e) {
    console.warn('[Pipoca Player] legenda não abriu:', e?.message || e);
    if (manual) aviso('Essa legenda não abriu. Tente outra.');
    return false;
  }
}

function aplicarEstiloLegenda() {
  const raiz = document.documentElement.style;
  for (const [k, v] of Object.entries(Estilo.css(estilo))) raiz.setProperty(k, v);
}
aplicarEstiloLegenda();

let ultimoTexto = '';
function desenharLegenda(forcar = false) {
  const el = $('legenda');
  const ativas = legendaAtual ? falasEm(legendaAtual.falas, (video.currentTime || 0) - atraso) : [];
  let textos = ativas.map((f) => (estilo.stripSdh ? Estilo.semSdh(f.texto) : f.texto)).filter(Boolean);
  // Ajustando a aparência sem fala na tela: mostra um exemplo.
  if (!textos.length && !$('painel').hidden && (painelAberto === 'aparencia' || painelAberto === 'legendas')) {
    textos = ['Assim fica a legenda.\n<i>Segunda linha de exemplo</i>'];
  }
  const texto = textos.join('\n');
  if (!forcar && texto === ultimoTexto) return;
  ultimoTexto = texto;
  el.innerHTML = textos.map((t) => `<span>${htmlDaFala(t)}</span>`).join('<br>');
}
let rodando = false;
function rodarLegenda() {
  if (rodando) return;
  rodando = true;
  const passo = () => {
    desenharLegenda();
    if (!video.paused && !video.ended) requestAnimationFrame(passo);
    else rodando = false;
  };
  requestAnimationFrame(passo);
}

// ---------- Progresso na conta do Nuvio
let ultimoSalvo = 0;
async function salvar({ keepalive = false, fim = false } = {}) {
  if (VISITA) return;
  const d = duracao();
  if (!comecou || !id || d < 60) return;
  const pos = fim ? d : video.currentTime || 0;
  if (!fim && pos < 5) return;
  ultimoSalvo = Date.now();
  await conta.salvarProgresso(
    { id, tipo, temporada, episodio, posicaoMs: pos * 1000, duracaoMs: d * 1000 },
    { keepalive }
  );
}
setInterval(() => {
  if (comecou && !video.paused && Date.now() - ultimoSalvo > 15000) salvar().catch((e) => console.warn('[Pipoca Player] progresso:', e?.message || e));
}, 5000);
window.addEventListener('pagehide', () => {
  salvar({ keepalive: true }).catch(() => {});
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') salvar({ keepalive: true }).catch(() => {});
});

// ---------- Fim e próximo episódio
function linkProximo(t, e) {
  const q = new URLSearchParams();
  q.set('tipo', 'series');
  q.set('id', id);
  q.set('s', String(t));
  q.set('e', String(e));
  if (nome) q.set('nome', nome);
  if (fundo) q.set('fundo', fundo);
  q.set('seguinte', '1');
  if (VISITA) q.set('visita', '1');
  return '?' + q.toString();
}
function irParaProximo() {
  if (!serie) return;
  salvar({ keepalive: true, fim: video.ended }).catch(() => {});
  fecharSessao();
  location.replace(linkProximo(temporada, episodio + 1));
}
let contagem = 0;
video.addEventListener('ended', async () => {
  await salvar({ fim: true }).catch(() => {});
  if (!serie) {
    const box = $('proximo');
    box.hidden = false;
    box.innerHTML = '<p>Fim do filme.</p><div class="acoes" style="margin:0"></div>';
    const b = document.createElement('button');
    b.className = 'btn forte';
    b.textContent = 'Voltar ao Pipoca';
    b.addEventListener('click', voltar);
    box.querySelector('.acoes').appendChild(b);
    return;
  }
  let falta = 10;
  const box = $('proximo');
  box.hidden = false;
  const desenhar = () => {
    box.innerHTML = `<p>Próximo episódio em ${falta} s</p><div class="acoes" style="margin:0"></div>`;
    const ag = document.createElement('button');
    ag.className = 'btn forte';
    ag.textContent = 'Assistir agora';
    ag.addEventListener('click', irParaProximo);
    const nao = document.createElement('button');
    nao.className = 'btn';
    nao.textContent = 'Voltar ao Pipoca';
    nao.addEventListener('click', () => {
      clearInterval(contagem);
      voltar();
    });
    box.querySelector('.acoes').append(ag, nao);
  };
  desenhar();
  contagem = setInterval(() => {
    falta -= 1;
    if (falta <= 0) {
      clearInterval(contagem);
      irParaProximo();
    } else desenhar();
  }, 1000);
});

// ---------- Entrar na conta do Nuvio: aqui mesmo (e-mail e senha), ou pelo site do Nuvio numa aba ao lado
function mostrarLogin() {
  const f = $('login');
  f.hidden = false;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const botao = f.querySelector('button');
    botao.disabled = true;
    $('lErro').textContent = '';
    try {
      await conta.entrarComEmail($('lEmail').value, $('lSenha').value);
      $('lSenha').value = '';
      f.hidden = true;
      esperandoLogin = false;
      comecar();
    } catch (erro) {
      $('lErro').textContent = erro.message;
    } finally {
      botao.disabled = false;
    }
  };
}
function entrarNoNuvio() {
  const aba = window.open('../nuvio/', '_blank');
  if (!aba) location.assign('../nuvio/');
}
let esperandoLogin = false;
function esperarLogin() {
  if (esperandoLogin) return;
  esperandoLogin = true;
  const tentar = async () => {
    if (!esperandoLogin) return;
    if (await conta.token().catch(() => null)) {
      esperandoLogin = false;
      window.removeEventListener('storage', aoMudar);
      clearInterval(relogio);
      comecar();
    }
  };
  const aoMudar = (e) => {
    if (e.key === 'access_token' && e.newValue) tentar();
  };
  window.addEventListener('storage', aoMudar);
  const relogio = setInterval(tentar, 3000);
}

// ---------- Começo
async function comecar() {
  if (!/^tt\d+$|^tmdb:\d+$/.test(id)) {
    status('Endereço sem o título.', { parado: true });
    acoesAbertura([['Voltar ao Pipoca', voltar, true]]);
    return;
  }
  try {
    if (VISITA) {
      status('Preparando…');
      addons = await Visita.fontes();
      if (!addons.length) {
        status('Este convite não dá play agora.', { parado: true, detalhe: 'O convite pode ter vencido, ou a casa ainda não liberou as fontes.' });
        acoesAbertura([['Voltar', voltar, true]]);
        return;
      }
    } else if (!(await conta.token())) {
      status('Entre com a sua conta do Nuvio', {
        parado: true,
        detalhe: 'Uma vez só neste aparelho, com o mesmo e-mail e senha do app do Nuvio. O Pipoca Player usa os add-ons e o Continuar dessa conta.'
      });
      mostrarLogin();
      acoesAbertura([['Entrar pelo site do Nuvio', entrarNoNuvio], ['Voltar ao Pipoca', voltar]]);
      esperarLogin();
      return;
    }
    if (!VISITA) status('Lendo os seus add-ons…');
    if (!VISITA) addons = await conta.addons();
    if (!addons.length) {
      status('A conta do Nuvio não tem add-ons ligados.', { parado: true });
      acoesAbertura([['Voltar ao Pipoca', voltar, true]]);
      return;
    }
    // De onde começar: o que o Pipoca mandou, ou o ponto salvo na conta.
    if (!inicioMs && !VISITA) {
      const p = await conta.progresso({ id, temporada, episodio }).catch(() => null);
      if (p && p.fracao > 0.02 && p.fracao < 0.92 && p.posicaoMs > 60000) inicioMs = p.posicaoMs;
    }
    status(`Procurando fontes em ${addons.length} add-on${addons.length > 1 ? 's' : ''}…`);
    const todas = await buscarFontes(addons, {
      tipo,
      videoId,
      aoChegar: (n) => status(`Procurando fontes… ${n} até agora`)
    });
    const telaPequena = Math.min(screen.width || 9999, screen.height || 9999) < 600 || /iPhone|Android.+Mobile/.test(navigator.userAgent);
    fontes = ordenar(todas, { telaPequena });
    if (!fontes.length) {
      if (P.has('seguinte') && serie && episodio > 1) {
        // Acabou a temporada? Tenta o primeiro da seguinte.
        if (!P.has('virou')) {
          const q = new URLSearchParams(location.search);
          q.set('s', String(temporada + 1));
          q.set('e', '1');
          q.set('virou', '1');
          location.replace('?' + q.toString());
          return;
        }
      }
      status(todas.length ? 'Nenhuma fonte que este navegador toque.' : 'Nenhuma fonte encontrada.', {
        parado: true,
        detalhe: todas.length ? `${todas.length} fontes, mas nenhuma com link direto pronto (cache).` : 'Os add-ons não devolveram nada para este título.'
      });
      acoesAbertura([['Voltar ao Pipoca', voltar, true]]);
      return;
    }
    status(`${fontes.length} fontes. Abrindo a melhor…`, { detalhe: inicioMs ? `Continuando de ${hora(inicioMs / 1000)}` : '' });
    acoesAbertura([['Pular esta fonte', () => pularAtual?.()], ['Ver as fontes', () => abrirPainel('fontes')], ['Voltar ao Pipoca', voltar]]);
    await corridaDeFontes();
    await tocarAPartirDe(0, inicioMs / 1000);
  } catch (e) {
    console.error('[Pipoca Player]', e);
    status('Não consegui abrir.', { parado: true, detalhe: String(e?.message || e) });
    acoesAbertura([['Tentar de novo', () => location.reload(), true], ['Voltar ao Pipoca', voltar]]);
  }
}
comecar();
