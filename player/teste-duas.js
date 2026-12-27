// Teste: o servidor das fontes aguenta duas conexões ao mesmo tempo?
// 1) a melhor fonte sozinha; 2) a melhor e a menor juntas; 3) a melhor duas vezes, em pontos diferentes.
// Cada leitura baixa só PEDACO bytes e para.
import * as conta from './conta.js';
import { buscarFontes } from './addons.js';
import { ordenar, resumo, textoDa, tocavel } from './escolha.js';

const PEDACO = 4 * 1024 * 1024;
const $ = (id) => document.getElementById(id);
const saida = $('saida');

function caixa(titulo, html) {
  const d = document.createElement('div');
  d.className = 'caixa';
  d.innerHTML = `<h3>${titulo}</h3><div>${html}</div>`;
  saida.appendChild(d);
  return d.lastChild;
}

/** Tamanho em bytes escrito na descrição da fonte ("12.4 GB", "900 MB"), ou null. */
function tamanho(fonte) {
  const t = textoDa(fonte);
  const m = /([0-9]+(?:[.,][0-9]+)?)\s*(TB|GB|MB)\b/i.exec(t);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return n * ({ tb: 1e12, gb: 1e9, mb: 1e6 }[m[2].toLowerCase()]);
}

/** Lê PEDACO bytes a partir de "inicio"; responde tempo até o primeiro byte e velocidade. */
async function ler(url, inicio) {
  const t0 = performance.now();
  const ctrl = new AbortController();
  const prazo = setTimeout(() => ctrl.abort(), 45000);
  try {
    const r = await fetch(url, { headers: { Range: `bytes=${Math.floor(inicio)}-${Math.floor(inicio) + PEDACO - 1}` }, signal: ctrl.signal });
    if (!r.ok && r.status !== 206) throw new Error('HTTP ' + r.status);
    const leitor = r.body.getReader();
    let recebido = 0, t1 = null;
    while (recebido < PEDACO) {
      const { done, value } = await leitor.read();
      if (done) break;
      if (t1 === null) t1 = performance.now();
      recebido += value.length;
    }
    try { await leitor.cancel(); } catch (_) {}
    const t2 = performance.now();
    return { ok: recebido > 0, status: r.status, recebido, espera: (t1 ?? t2) - t0, mbps: (recebido * 8 / 1e6) / Math.max(0.001, (t2 - (t1 ?? t0)) / 1000) };
  } catch (e) {
    return { ok: false, erro: e.name === 'AbortError' ? 'demorou demais' : (e.message || String(e)) };
  } finally {
    clearTimeout(prazo);
    ctrl.abort();
  }
}

const linha = (nome, r) => r.ok
  ? `<span class="ok">ok</span> ${nome}: começou em ${(r.espera / 1000).toFixed(1)} s, ${r.mbps.toFixed(0)} Mbps <small>(${(r.recebido / 1e6).toFixed(1)} MB, HTTP ${r.status})</small>`
  : `<span class="ruim">falhou</span> ${nome}: ${r.erro || 'sem dados'}`;

async function testar() {
  const botao = $('testar');
  botao.disabled = true;
  saida.innerHTML = '';
  try {
    const imdb = $('imdb').value.trim();
    if (!/^tt\d+$/.test(imdb)) { caixa('Código inválido', 'Use o código do IMDb, como tt0816692.'); return; }
    if (!(await conta.token())) { caixa('Entre na conta do Nuvio', 'Abra o Pipoca Player uma vez e entre na conta do Nuvio; depois volte aqui.'); return; }
    const st = caixa('Procurando as fontes…', '');
    const addons = await conta.addons();
    const todas = await buscarFontes(addons, { tipo: 'movie', videoId: imdb });
    const diretas = todas.filter(tocavel);
    const boas = ordenar(diretas, { noNavegador: false });
    if (!boas.length) { st.textContent = 'Nenhuma fonte direta para esse filme.'; return; }
    const melhor = boas[0];
    const comTamanho = boas.map((f) => ({ f, b: tamanho(f) })).filter((x) => x.b && x.b > 2e8).sort((a, b) => a.b - b.b);
    const menor = (comTamanho.find((x) => x.f.url !== melhor.url) || {}).f || boas[boas.length - 1];
    const bMelhor = tamanho(melhor) || 8e9, bMenor = tamanho(menor) || 2e9;
    st.innerHTML = `${diretas.length} fontes diretas.<br>Melhor: <b>${resumo(melhor) || 'sem descrição'}</b><br>Menor: <b>${resumo(menor) || 'sem descrição'}</b>`;

    const c1 = caixa('1. A melhor, sozinha', 'Lendo…');
    const r1 = await ler(melhor.url, bMelhor * 0.3);
    c1.innerHTML = linha('melhor', r1);

    const c2 = caixa('2. A melhor e a menor, juntas', 'Lendo…');
    const [r2a, r2b] = await Promise.all([ler(melhor.url, bMelhor * 0.35), ler(menor.url, bMenor * 0.35)]);
    c2.innerHTML = linha('melhor', r2a) + '<br>' + linha('menor', r2b);

    const c3 = caixa('3. A melhor duas vezes, em pontos diferentes', 'Lendo…');
    const [r3a, r3b] = await Promise.all([ler(melhor.url, bMelhor * 0.2), ler(melhor.url, bMelhor * 0.7)]);
    c3.innerHTML = linha('conexão 1', r3a) + '<br>' + linha('conexão 2', r3b);

    const juntasOk = r2a.ok && r2b.ok;
    const mesmaOk = r3a.ok && r3b.ok;
    const v = caixa('Resultado', '');
    v.id = 'veredito';
    v.innerHTML = juntasOk
      ? `<span class="ok">Aguenta.</span> Dá para fazer as miniaturas com a versão menor ao lado da melhor${mesmaOk ? ', e até com a própria melhor' : ''}.`
      : mesmaOk
        ? '<span class="ok">Aguenta duas na mesma fonte,</span> mas não a menor junto. As miniaturas usariam a própria melhor.'
        : '<span class="ruim">Não aguenta duas conexões.</span> As miniaturas ficam de fora; a barra mostra só o tempo.';
  } finally {
    botao.disabled = false;
  }
}

$('testar').onclick = testar;
