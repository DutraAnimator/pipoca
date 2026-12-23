# Pipoca

Sugestões de filmes, séries, animações, animes e documentários para a casa, no estilo Tinder.
Direita: quero ver. Esquerda: já vi, com nota. Lixeira: sem interesse. Para cima: pular.
Cada pessoa tem seu perfil; a aba Casa junta o que todos querem ver e as notas da casa.

Filmes, cartazes, elenco e trailers vêm do [TMDB](https://www.themoviedb.org/).
Este app usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.

## Como funciona

- Página estática (`index.html`, `app.js`), publicada no GitHub Pages. Vira app no iPhone com "Adicionar à Tela de Início".
- Listas e notas ficam no Supabase (`setup.sql` cria as tabelas e as regras). Só quem entra com a conta da casa lê e grava.
- A chave do TMDB fica guardada no banco da casa, não neste repositório. O app pede a chave na primeira vez.
- Sem `config.js` preenchido, ou com `?demo` no endereço, o app roda em modo demonstração.

## Configuração (uma vez)

1. **TMDB**: crie a conta, vá em Configurações > API, peça uma chave (uso pessoal) e copie o "Token de leitura da API".
2. **Supabase**: crie um projeto, abra o SQL Editor, cole o `setup.sql` e rode.
   - Authentication > Users > Add user: crie a conta da casa (e-mail e senha), marcando para confirmar automaticamente.
   - Authentication > Sign In / Providers: desligue "Allow new users to sign up".
   - Project Settings > API: copie a Project URL e a chave anon (ou publishable) para o `config.js`.
3. **GitHub Pages**: Settings > Pages > Deploy from a branch > `main` / `(root)`.
4. No iPhone: abra o endereço no Safari, Compartilhar > Adicionar à Tela de Início. Entre com a conta da casa e escolha quem você é.

## Importar do IMDb

No IMDb, exporte "Suas avaliações" ou a "Watchlist" (três pontinhos > Exportar). No app, toque no seu nome > Importar do IMDb e escolha o arquivo CSV.
