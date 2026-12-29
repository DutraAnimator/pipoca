// Pipoca Player para uma visita (modo visita): a visita não tem a conta do Nuvio. As fontes
// (os add-ons da casa) vêm pelo convite, conferido no banco da casa a cada vez. Nada é gravado
// na conta do Nuvio (nem o "Continuar").

function script(src) {
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = erro;
    document.head.appendChild(s);
  });
}

/** O convite guardado neste aparelho: { c: código, id: a pessoa }. */
export function lerVisita() {
  try {
    const v = JSON.parse(localStorage.getItem('pipoca.visita') || 'null');
    return v && v.c && v.id ? v : null;
  } catch (_) {
    return null;
  }
}

/** Este play é de uma visita? (o Pipoca da visita manda ?visita=1) */
export const ehVisita = () => new URLSearchParams(location.search).get('visita') === '1' && !!lerVisita();

let sbPronto = null;
async function banco() {
  if (!sbPronto) {
    sbPronto = (async () => {
      if (!window.PIPOCA_CONFIG) await script('../config.js');
      if (!window.supabase) await script('../vendor/supabase.js');
      const CFG = window.PIPOCA_CONFIG;
      return window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
    })();
    sbPronto.catch(() => { sbPronto = null; });
  }
  return sbPronto;
}

/** Os add-ons da casa para este convite: [{ url, nome }] (vazio se venceu ou não pode dar play). */
export async function fontes() {
  const v = lerVisita();
  if (!v) return [];
  const sb = await banco();
  const { data, error } = await sb.rpc('visita_fontes', { p_codigo: v.c, p_id: v.id });
  if (error) throw error;
  return (Array.isArray(data) ? data : [])
    .filter((a) => a && a.url)
    .map((a) => ({ url: String(a.url), nome: a.nome || '' }));
}

/** Para onde o "Voltar" leva a visita: o Pipoca dela. */
export function enderecoDaVisita() {
  const v = lerVisita();
  return new URL('../visita/' + (v ? '?c=' + encodeURIComponent(v.c) : ''), location.href).href;
}
