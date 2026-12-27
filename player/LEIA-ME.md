# Pipoca Player (protótipo)

O Pipoca tocando sozinho no navegador (Tesla, Mac, celular), sem abrir o Nuvio.

- **Fontes:** os mesmos add-ons da conta do Nuvio (lidos na hora, com o login do Nuvio do navegador que mora em `../nuvio/`). Nenhum endereço de add-on fica no código.
- **Escolha:** `escolha.js`, a mesma regra do Nuvio do navegador (toca no navegador → até 25 Mbps → resolução → Remux/Blu-ray/WEB-DL → português → bitrate). Se uma fonte não começa em 25 s, vai para a próxima (até 6).
- **Áudio:** `lib/` é a biblioteca de conversão do Pipoca (mediabunny + decodificadores do FFmpeg em WebAssembly): converte Dolby e DTS e deixa escolher a faixa de áudio. Fonte em `lib/fonte/`, licenças em `lib/licencas/`.
- **Legendas:** dos add-ons de legenda da conta (ou do OpenSubtitles público do Stremio), em SRT, WebVTT ou ASS; o Pipoca desenha as falas por cima do vídeo. A aparência (`estilo.js`) tem as opções do Nuvio: tamanho, cor, opacidade, negrito, fonte, contorno, sombra, fundo, cantos, posição, tirar descrições para surdos e idiomas preferidos; na primeira vez copia o estilo do Nuvio do navegador. Atraso por legenda. Legendas embutidas no arquivo MKV o navegador não mostra.
- **Continuar:** o ponto vai para a conta do Nuvio (`sync_push_watch_progress`), igual ao Nuvio.
- **Endereço:** `player/?tipo=movie|series&id=tt…[&s=3&e=6][&pos=ms][&nome=…][&ep=…][&fundo=…]`.

Atalhos: espaço (tocar/pausar), ← → (10 s), F (tela cheia), L (legendas), N (próximo episódio), Esc (voltar ao Pipoca).
