#!/bin/bash
# Marca uma versão nova do Pipoca da web: os aparelhos abertos recarregam sozinhos ao voltar.
set -e
cd "$(dirname "$0")"
V=$(date -u +%Y%m%d%H%M)
sed -i -E "s/const VERSAO = '[0-9]+';/const VERSAO = '$V';/" app.js
sed -i -E "s/(tema|app)\.js\?v=[0-9]+/\1.js?v=$V/g" index.html
echo "$V" > versao.txt
echo "$V"
