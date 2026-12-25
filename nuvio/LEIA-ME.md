# Nuvio no navegador (cópia para uso da casa)

Esta pasta é o **Nuvio TV** (versão web para Smart TVs) compilado a partir do código-fonte oficial,
hospedado aqui para abrir no navegador do carro e do celular, junto com o Pipoca.

- Código-fonte original: https://github.com/NuvioMedia/NuvioTVSmart, commit `8d4e8a0` (licença GPL-3.0, ver `LICENSE`)
- Configuração dos servidores do Nuvio (`nuvio.env.js`): a mesma da versão oficial publicada 1.8.1 (pacote webOS)
- Mudanças no código, todas em `pipoca-mudancas.patch`:
  - um endereço como `?abrir=nuvio://detail/movie/tt0133093` abre a tela do título; com `&tocar=1`, vai direto à lista de fontes
    (é assim que o Pipoca usa o Nuvio como player);
  - no navegador comum, toque e mouse funcionam como o ponteiro do controle da LG (para escolher a fonte, por exemplo).
- Não é um app oficial hospedado pelo Nuvio; todo o crédito é dos autores do projeto.
