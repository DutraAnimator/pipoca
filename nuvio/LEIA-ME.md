# Nuvio no navegador (cópia para uso da casa)

Esta pasta é o **Nuvio TV** (versão web para Smart TVs) compilado a partir do código-fonte oficial,
hospedado aqui para abrir no navegador do carro e do celular, junto com o Pipoca.

- Código-fonte original: https://github.com/NuvioMedia/NuvioTVSmart, commit `8d4e8a0` (licença GPL-3.0, ver `LICENSE`)
- Configuração dos servidores do Nuvio (`nuvio.env.js`): a mesma da versão oficial publicada 1.8.1 (pacote webOS)
- Mudanças no código, todas em `pipoca-mudancas.patch`:
  - um endereço como `?abrir=nuvio://detail/movie/tt0133093` abre a tela do título; com `&tocar=1`, vai direto à lista de fontes
    (é assim que o Pipoca usa o Nuvio como player);
  - no navegador comum, toque e mouse funcionam como o ponteiro do controle da LG (para escolher a fonte, por exemplo);
  - **som no navegador do carro**: o navegador não toca áudio Dolby (AC-3, E-AC-3), DTS nem TrueHD e o filme ficava mudo.
    Agora o Nuvio lê o arquivo por partes, converte o áudio para estéreo (Opus, ou AAC) no próprio navegador e toca tudo
    pelo mesmo player (Media Source Extensions). O vídeo não é recodificado. Dá para trocar a faixa de áudio no menu de áudio.
    Só funciona quando o servidor do arquivo permite leitura pelo navegador (CORS); senão o filme toca como antes.
    Código em `js/core/player/playerControllerMethods-21-pipoca-audio.js` (no patch) e `assets/libs/pipoca-audio/`
    (fonte em `fonte/`, licenças em `licencas/`). Usa as bibliotecas mediabunny e @mediabunny/ac3, dts, truehd e
    aac-encoder (MPL-2.0; codecs do FFmpeg/libavcodec, LGPL-2.1). A ideia veio do fork NuvioWeb
    (https://gitea.com/moon_light/NuvioWeb, GPL-3.0).
    Para diagnóstico: no console aparecem linhas "[Pipoca áudio]"; `localStorage["pipoca.audio.forcar"]="1"` força a conversão.
  - **fonte automática para o Pipoca**: um filme aberto pelo Pipoca com `&tocar=1` não mostra a lista de fontes. O Nuvio espera
    as fontes (até 10 s, ou até todas responderem), escolhe a melhor e, se ela não começar em 25 s, tenta a próxima (até 6).
    Ordem: uma que o navegador toca (HEVC/Dolby Vision só se o navegador decodificar), até 25 Mbps primeiro, maior resolução,
    Remux > Blu-ray > WEB-DL, legenda em português (ou lançamento brasileiro) > inglês, maior bitrate. Fontes ainda baixando (⏳)
    e CAM nunca. Só vale para esse título; o resto segue os ajustes de reprodução automática do perfil.
    Código em `js/core/streams/pipocaAutoPlay.js` (no patch).
  - **o Nuvio como player do Pipoca**: com `&tocar=1` o Nuvio vai direto à reprodução (o mesmo caminho do "Continuar
    assistindo"), sem a página do título. `&ep=T:E` escolhe o episódio da série e `&pos=ms` o ponto de onde começar.
    Voltar do player ou da lista de fontes sai do Nuvio e volta para o Pipoca (`../?voltou=1`).
  - **no celular**, a tela é desenhada como uma TV de 1600 px reduzida, com o celular deitado; em pé aparece "Vire o celular de lado"
    (script e estilo no começo do `index.html`).
- Não é um app oficial hospedado pelo Nuvio; todo o crédito é dos autores do projeto.
