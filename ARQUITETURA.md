# Como o projeto é organizado

Uma pasta por assunto. Quem procura "onde muda X" deve achar pela pasta, sem abrir vários arquivos.

```
src/
  index.js            partida: lê a configuração, monta as peças e abre a tela
  whatsapp/           ligação com o WhatsApp
    conexao.js          conecta, recebe e envia (Baileys, não oficial)
    conversas.js        contatos e mensagens guardados (SQLite)
    envio.js            único lugar que manda mensagem, com limites
    saude.js            percebe quando a ligação para
  documentos/         ler documento e montar a ficha
    leitor.js           foto, PDF e Word viram texto (Tesseract)
    foto.js             foto borrada, escura ou pequena
    tipos.js            que documento é: CNH, CRLV, ANTT...
    leitura-campos.js   tira os campos de cada documento
    validadores.js      CPF, CNPJ, PIS, RENAVAM, datas e placas
    separar.js          documentos de várias pessoas: qual é de quem
    ficha.js            monta a ficha do motorista
  extracao/           extrair e guardar o resultado
    extracao.js         busca, baixa, lê e monta
    fila.js             fila das leituras, dividida entre as contas
    historico.js        extrações já feitas
  atendimento/        atendimento automático
    robo.js             conduz a conversa do começo ao fim
    conversador.js      confere o que a IA entendeu e respondeu
    pedido.js           o que falta pedir ao motorista
    pergunta.js         um dado por vez, e entende a resposta
    digitado.js         dado escrito na conversa vai para a ficha
    alertas.js          documento trocado ou vencido
    intencoes.js        sim, não, cumprimento, recado
    falas.js            textos prontos
  ia/                 inteligência artificial
    assistente.js       escolhe a IA, limites e áudio
    provedores.js       Groq e Claude
    instrucoes.js       como a IA deve falar e se comportar
  contas/             quem entra e o que cada conta enxerga
    contas.js           um WhatsApp, uma pasta e um banco por conta
    acesso.js           contas de teste e limite de tentativas
  portal/             ligação com o Portal JBG
    portal.js           login e envio das fichas
    campos.js           campos que o Portal espera
    planilha.js         gera o .xlsx
  armazenamento/      arquivos
    armazem.js          no computador
    nuvem.js            no S3
    copia.js            cópia de segurança do histórico
  tela/               o que aparece no navegador
    servidor.js         entrega a tela e confere quem está pedindo
    rotas.js            o que cada botão faz
    publico/            index.html, estilos/ e js/ (um arquivo por tela)
testes/               um arquivo por assunto; rodar com `npm test`
dados/                conversas, documentos e chaves. Nunca vai para o Git
```

## Onde mexer

| Quero mudar | Arquivo |
| --- | --- |
| O jeito da IA falar | `src/ia/instrucoes.js` |
| Os textos prontos | `src/atendimento/falas.js` |
| Quais documentos e dados são pedidos | `src/atendimento/pedido.js` |
| A leitura de um documento | `src/documentos/leitura-campos.js` |
| Uma tela | `src/tela/publico/js/` e `src/tela/publico/estilos/` |
| O que um botão faz | `src/tela/rotas.js` |
| O envio ao Portal | `src/portal/portal.js` |

## Regras

- Só `whatsapp/envio.js` manda mensagem. Nenhum outro arquivo chama o envio da conexão.
- `documentos/` não conhece WhatsApp, IA nem tela: recebe texto e devolve ficha.
- Número de documento e foto não vão para a IA (veja o README, "O que vai para fora").
- Os arquivos de `publico/js/` são carregados na ordem do `index.html` e dividem as mesmas variáveis: `util.js` e `estado.js` primeiro, `iniciar.js` por último.
- Formatação: Prettier, com as regras de `.prettierrc.json`. Para formatar: `npx prettier@3 --write src testes`.
