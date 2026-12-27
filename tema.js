// Pipoca: temas. A cor de destaque muda e o resto acompanha (o fundo, os painéis e os textos
// ganham o tom da cor escolhida, na mesma escala do rosa). Guardado só neste aparelho.
(function () {
  var TEMAS = {"rosa": {"nome": "Rosa", "fundo": "#17080d", "painel": "#26101a", "linha": "#3b1b29", "tinta": "#fbeff2", "suave": "#c9a9b4", "quero": "#ff4d6d", "sobre": "#ffffff", "claro": "#ffb3c1", "escuro": "#c92547"}, "laranja": {"nome": "Laranja", "fundo": "#180905", "painel": "#28110d", "linha": "#3e1c16", "tinta": "#fbf0ec", "suave": "#cbaaa3", "quero": "#e87200", "sobre": "#ffffff", "claro": "#feb99b", "escuro": "#ac5500"}, "dourado": {"nome": "Dourado", "fundo": "#150b02", "painel": "#251404", "linha": "#392106", "tinta": "#f9f1e9", "suave": "#c5ae99", "quero": "#eeb400", "sobre": "#150b02", "claro": "#ecc488", "escuro": "#b98d00"}, "verde": {"nome": "Verde", "fundo": "#091004", "painel": "#141b06", "linha": "#202c0c", "tinta": "#eff5ec", "suave": "#abb89e", "quero": "#00b749", "sobre": "#091004", "claro": "#acdaa3", "escuro": "#00883b"}, "turquesa": {"nome": "Turquesa", "fundo": "#01110d", "painel": "#011e15", "linha": "#002f23", "tinta": "#eaf6f2", "suave": "#9abcb0", "quero": "#00c4bf", "sobre": "#01110d", "claro": "#83dfd2", "escuro": "#009694"}, "azul": {"nome": "Azul", "fundo": "#030f18", "painel": "#021b27", "linha": "#032b3d", "tinta": "#ebf4fb", "suave": "#9bb8c9", "quero": "#4398ff", "sobre": "#030f18", "claro": "#a0d1ff", "escuro": "#006cdc"}, "roxo": {"nome": "Roxo", "fundo": "#0c0b19", "painel": "#14162a", "linha": "#222441", "tinta": "#f1f1fc", "suave": "#aeb1cd", "quero": "#ad73ff", "sobre": "#ffffff", "claro": "#ccc2ff", "escuro": "#8749ce"}};
  function aplicar(id) {
    var t = TEMAS[id] || TEMAS.rosa, s = document.documentElement.style;
    var vars = {
      // Pipoca (index.html)
      '--bg': t.fundo, '--panel': t.painel, '--line': t.linha, '--ink': t.tinta, '--mut': t.suave,
      // Pipoca Player (player/index.html)
      '--fundo': t.fundo, '--painel': t.painel, '--tinta': t.tinta, '--suave': t.suave,
      // os dois
      '--quero': t.quero, '--sobre': t.sobre, '--quero-claro': t.claro, '--quero-escuro': t.escuro
    };
    for (var k in vars) s.setProperty(k, vars[k]);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && meta.dataset.tema !== 'nao') meta.setAttribute('content', t.fundo);
  }
  function atual() {
    try { return localStorage.getItem('pipoca.tema') || 'rosa'; } catch (e) { return 'rosa'; }
  }
  window.PipocaTema = {
    lista: Object.keys(TEMAS).map(function (id) { return { id: id, nome: TEMAS[id].nome, quero: TEMAS[id].quero, fundo: TEMAS[id].fundo }; }),
    atual: atual,
    escolher: function (id) {
      try { localStorage.setItem('pipoca.tema', id); } catch (e) {}
      aplicar(id);
    }
  };
  aplicar(atual());
  // Outra aba (o player) trocou o tema: acompanha.
  window.addEventListener('storage', function (e) { if (e.key === 'pipoca.tema') aplicar(atual()); });
})();
