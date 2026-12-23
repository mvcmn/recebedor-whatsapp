#!/usr/bin/env bash
# Guarda a chave do S3 neste computador, em dados/s3.env (fora do git, so voce le). Nao mostra a chave na tela.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p dados
BUCKET_PADRAO="$(sed -n 's/^S3_BUCKET=//p' dados/s3.env 2>/dev/null || true)" # o que ja estava configurado
REGIAO_PADRAO="$(sed -n 's/^S3_REGIAO=//p' dados/s3.env 2>/dev/null || true)"; REGIAO_PADRAO="${REGIAO_PADRAO:-us-east-2}"
read -r -p "Nome do bucket [$BUCKET_PADRAO]: " BUCKET; BUCKET="${BUCKET:-$BUCKET_PADRAO}"
read -r -p "Regiao [$REGIAO_PADRAO]: " REGIAO; REGIAO="${REGIAO:-$REGIAO_PADRAO}"
read -r -p "Access key: " ID; ID="${ID//[[:space:]]/}"
read -r -s -p "Secret access key (nao aparece ao colar): " SEGREDO; echo; SEGREDO="${SEGREDO//[[:space:]]/}"
[[ -n "$BUCKET" && -n "$ID" && -n "$SEGREDO" ]] || { echo "Faltou o bucket ou a chave. Nada foi salvo."; exit 1; }
echo "Os documentos que ja estao neste computador ficam so aqui, a menos que voce diga sim."
read -r -p "Enviar tambem os que ja estao aqui? [s/N]: " R
ANTIGOS=0; [[ "$R" =~ ^[sS] ]] && ANTIGOS=1
printf 'S3_BUCKET=%s\nS3_REGIAO=%s\nS3_ACCESS_KEY_ID=%s\nS3_SECRET_ACCESS_KEY=%s\nS3_ANTIGOS=%s\n' "$BUCKET" "$REGIAO" "$ID" "$SEGREDO" "$ANTIGOS" > dados/s3.env.novo
mv dados/s3.env.novo dados/s3.env
echo "Salvo. Agora reinicie o programa: Ctrl+C no terminal dele e ./iniciar.sh"
