#!/usr/bin/env bash
# Guarda as chaves da IA neste computador, em dados/ia.env (fora do git, so voce le). Nao mostra as chaves na tela.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p dados
antes() { sed -n "s/^$1=//p" dados/ia.env 2>/dev/null || true; }
echo "Cole cada chave e aperte Enter. Ela nao aparece na tela. Enter vazio mantem a que ja estava (ou pula)."
read -r -s -p "Chave da Groq (comeca com gsk_): " G; echo; G="${G//[[:space:]]/}"; G="${G:-$(antes GROQ_API_KEY)}"
read -r -s -p "Chave da API do Claude (comeca com sk-ant-): " C; echo; C="${C//[[:space:]]/}"; C="${C:-$(antes ANTHROPIC_API_KEY)}"
read -r -s -p "Chave da OpenAI, so para audio (comeca com sk-): " O; echo; O="${O//[[:space:]]/}"; O="${O:-$(antes OPENAI_API_KEY)}"
[[ -z "$G" || "$G" == gsk_* ]] || { echo "A chave da Groq deveria comecar com gsk_. Nada foi salvo."; exit 1; }
[[ -z "$C" || "$C" == sk-ant-* ]] || { echo "A chave do Claude deveria comecar com sk-ant-. Nada foi salvo."; exit 1; }
[[ -z "$O" || ( "$O" == sk-* && "$O" != sk-ant-* ) ]] || { echo "A chave da OpenAI deveria comecar com sk- (e nao sk-ant-). Nada foi salvo."; exit 1; }
[[ -n "$G$C$O" ]] || { echo "Nenhuma chave. Nada foi salvo."; exit 1; }
printf 'GROQ_API_KEY=%s\nANTHROPIC_API_KEY=%s\nOPENAI_API_KEY=%s\nCLAUDE_LIMITE_DIA=200\n' "$G" "$C" "$O" > dados/ia.env.novo
mv dados/ia.env.novo dados/ia.env
echo "Salvo: Groq $([[ -n "$G" ]] && echo sim || echo nao), Claude $([[ -n "$C" ]] && echo sim || echo nao), OpenAI (audio) $([[ -n "$O" ]] && echo sim || echo nao). Agora reinicie o programa: Ctrl+C no terminal dele e ./iniciar.sh"
