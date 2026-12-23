FROM node:22-bookworm-slim
ENV NODE_ENV=production TZ=America/Sao_Paulo DADOS=/dados PORTA=3010
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY src ./src
RUN mkdir /dados && chown node:node /dados
USER node
EXPOSE 3010
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD ["node", "-e", "fetch('http://127.0.0.1:3010/vivo').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "--max-old-space-size=512", "src/index.js"]
