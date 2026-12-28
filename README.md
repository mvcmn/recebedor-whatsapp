# WhatsApp para o Portal (piloto)

Lista os contatos do WhatsApp, extrai mensagens, imagens e documentos dos contatos e dias escolhidos, lê os dados e monta a ficha. A ficha do **motorista terceiro** vai para o Portal local, em Transportes › Documentos recebidos, e também dá para copiar ou baixar em planilha. O preenchimento de colaborador do RH continua no código, mas sem botão na tela. Só envia mensagem quando alguém clica em **Enviar pelo WhatsApp** ou liga o **Automático**.

Como os arquivos são organizados e onde mexer: [ARQUITETURA.md](ARQUITETURA.md).

## Antes de usar

- A ligação é **não oficial** (biblioteca [Baileys](https://github.com/WhiskeySockets/Baileys)) e contraria os termos do WhatsApp. O número pode ser bloqueado: use um chip só para isso.
- Ao conectar, as conversas individuais que o celular mandar (até 180 dias) ficam guardadas em `dados/`, **sem criptografia**. É o que permite escolher contato e data depois. Avise o dono do número.
- Existem cópias maliciosas do Baileys no npm. Use só o pacote `baileys`, na versão fixada aqui.

## Rodar

1. Portal local no ar: `~/GLPI/dev/jbg.sh subir`.
2. Nesta pasta: `./iniciar.sh`.
3. Abra http://127.0.0.1:3010 e entre com a sua conta de administrador do Portal.

## Uma conexão por administrador

- Cada conta de administrador do Portal (papel admin/master ou perfil de nível ADMIN) tem o próprio QR, contatos, conversas, arquivos e extração. Uma conta não vê nada da outra nesta tela.
- Vários WhatsApps ficam conectados ao mesmo tempo. **Sair** fecha só a tela: o WhatsApp da conta continua recebendo. Para desligar, remova o aparelho no celular.
- A conta é conferida no Portal a cada minuto de uso: bloqueada ou sem papel de admin, perde o acesso à tela. O WhatsApp dela continua ligado até remover o aparelho.
- As fichas enviadas ao Portal são compartilhadas: quem tem permissão em Transportes vê todas.
- Dados da versão anterior ficam parados até um admin clicar em **É meu, usar nesta conta**.
- A tela só abre neste computador, a menos que `ENDERECO` esteja definido (servidor com HTTPS na frente).

Quem já tinha a versão 0.1: o histórico só vem ao conectar. Clique em **Conectar de novo e trazer o histórico** e leia o QR.

## Pedir ao motorista o que faltou

- O botão **Pedir ao motorista**, na ficha, junta o que ficou vazio e o que não chegou, mede se a foto está borrada, escura ou pequena, e escreve a mensagem. Dá para mudar o texto. **Nada é enviado sem o clique.**
- Só para quem já escreveu para este número. Limites: 20 segundos entre mensagens, 5 por contato e 100 por conta em 24 horas.
- Quem escreve: Groq, depois Claude, depois um texto pronto. Sem chave nenhuma, vale o texto pronto. Chaves: `bash configurar-ia.sh` (ficam em `dados/ia.env`). O Claude é pago e para em 200 pedidos por dia (`CLAUDE_LIMITE_DIA`).
- Para a IA vai só o nome do documento e do campo, o motivo e as 3 últimas mensagens escritas pelo motorista, sem números, placas, links e e-mails. Um nome escrito por ele na mensagem vai. Fotos e valores da ficha nunca vão.

## Conversas

- **Conversas**, no menu lateral, mostra as conversas do WhatsApp da conta, com fotos, PDFs e áudios, e deixa responder por ali. Fotos e áudios são baixados só para mostrar; não ficam guardados nem vão para o S3.
- Escrever por ali conta como a equipe assumindo: o assistente para naquele contato até clicar em **Devolver ao assistente** ou passar 24 horas.
- Só responde a quem já escreveu. Até 200 mensagens por contato em 24 horas. Não marca como lida no celular do motorista, e grupos não aparecem.

## Atendimento automático

- Vem **desligado**. A tela **Automático**, no menu lateral, liga por conta, para todos que escreverem ou só para os contatos escolhidos.
- **A IA conversa e a ferramenta confere** (`src/atendimento/conversador.js`). A IA recebe as últimas 20 mensagens, o que falta e o que já foi preenchido (só os nomes dos campos), e devolve o que entendeu e a resposta. Um dado só entra se a pessoa escreveu mesmo aquilo e se passa na conferência do campo. Resposta com promessa, link, número comprido ou etiqueta não sai.
- **Segunda chance:** se a resposta da IA sai com defeito (promessa, número que não confere, mensagem repetida, documento e dado juntos), ela recebe o motivo e corrige uma vez. Isso gasta um segundo pedido. Só depois valem as regras e o texto pronto.
- **Alertas:** documentos de pessoas diferentes, CNH vencida e ANTT de outro dono vão para a IA sem nome nem número, para ela perguntar.
- **Ensinar a IA sobre a JBG** (tela Automático, até 2.500 letras): texto da equipe que vai inteiro para a IA. Telefone, link e valor só saem na resposta se estiverem nele.
- **O que vai para fora:** o texto da conversa, inclusive nomes e endereços escritos nela. Números de 5 dígitos ou mais, datas, placas, chassi, links e e-mails viram etiquetas (`«1»`). Fotos, PDFs e valores da ficha nunca vão. Ordem: Groq, depois Claude (até 1.000 mensagens por dia, `CLAUDE_LIMITE_CONVERSA`).
- **Sem IA** (sem chave, sem cota ou resposta ruim), valem as regras e os textos prontos (`src/atendimento/robo.js`, `src/atendimento/pergunta.js`).
- Correção: muda o que a pessoa digitou ou o que foi lido com menos certeza. Dado lido com certeza, ou confirmado pela equipe, não muda: vira aviso na ficha.
- Espera 45 segundos depois da última foto e lê tudo. Até 4 conversas ao mesmo tempo; a leitura das fotos entra em fila. Para em 3 pedidos de documento sem resposta e com documentos de mais de 3 pessoas. Nunca envia ao Portal.
- Pergunta fora do cadastro (frete, valor, prazo) aparece na lista como **Pergunta para a equipe**, e a conversa continua. Se a pessoa pede para falar com alguém, o assistente para.
- Para no contato por 24 horas quando alguém da equipe escreve na conversa. Limite de 60 mensagens por contato e 600 por conta em 24 horas.
- **Lembrete:** um só, de 2 a 20 horas depois que a pessoa parou no meio, entre 8h e 20h.
- **Áudio:** vem desligado. Ligado, vai para a Groq (Whisper) e, se ela falhar, para a OpenAI (`gpt-transcribe`, pago, até 300 áudios por dia, `OPENAI_AUDIOS_DIA`) virar texto, com tudo que a pessoa falar. O texto fica na conversa.

## Quando o WhatsApp muda

A ligação não é oficial e pode parar depois de uma atualização do WhatsApp. **Situação**, no menu lateral, mostra conexão, mensagens, arquivos e versão.

- **Versão recusada (erro 405):** o programa pergunta ao WhatsApp qual é a versão atual e tenta de novo sozinho. Se não resolver, avisa e tenta a cada 30 minutos.
- **Conexão travada:** a cada hora consulta o próprio número (não manda mensagem). Sem resposta duas vezes, reconecta.
- **Mensagens que não abrem e arquivos recentes que não baixam** geram aviso.
- **Biblioteca:** uma vez por dia confere se saiu versão nova no npm e avisa. Não atualiza sozinho, de propósito. Para atualizar: leia as mudanças, troque a versão do `baileys` no `package.json`, rode `npm install --ignore-scripts` e `npm test`, e teste com um chip antes de usar.

O aviso aparece só nesta tela. Se ela estiver fechada, ninguém é avisado.

## Regras

- Grupos, status e canais ficam de fora. Áudio e vídeo não são extraídos.
- O que você envia fica de fora, a menos que marque "Incluir o que eu enviei". Na conversa com o seu próprio número, tudo aparece.
- Arquivos: PDF, Word (.docx), JPG e PNG de até 10 MB. Arquivo antigo pode não existir mais no celular; o item mostra o erro.
- A leitura é feita neste computador (Tesseract). Nada vai para serviço externo.
- Motorista terceiro: reconhece CNH, CRLV, ANTT, comprovante de residência, PIS, RG, recibo de VPO e número de nota. CPF, CNPJ, CNH, RENAVAM e PIS só entram com dígito verificador certo. Placa e chassi não têm essa conferência: compare com o documento.
- Campo lido sem dúvida, ou digitado, já entra confirmado (verde). Leitura com menos certeza (só uma leitura achou, ou elas discordam) também entra verde, com o aviso embaixo. Amarelo (não se sabe de quem é o documento, ou há dois na mesma foto) espera o **✓** ou Enter. Vazio: preencher à mão. Clicar no ✓ de um verde o põe em dúvida
- Duas CNHs: a do proprietário é separada pelo nome do arquivo ou pelo CPF do dono do veículo. Duas ANTTs: a da carreta vira um segundo proprietário.
- Na conferência, o documento aparece ao lado dos campos, com zoom e giro. O botão **Ver** de cada campo abre o documento de onde o valor saiu.
- O programa não digita no Fleetcom nem na PAMCARD.
- O envio da ficha de motorista leva junto os PDFs e fotos. Precisa do módulo Transportes instalado no Portal. Nada vira cadastro sem alguém aprovar lá.
- Campo só é preenchido quando está escrito com rótulo ("Nome:", "Cargo:") ou passa na conferência (CPF, data). Na dúvida, fica vazio.
- Cada pessoa vira uma ficha, mesmo que um contato mande documentos de várias. A separação usa CPF, nome, placa e proprietário. Sem nenhuma dessas pistas, usa a ordem de envio e marca para confirmar; dá para trocar a pessoa na tela. A ANTT de uma empresa pode aparecer em mais de uma ficha.
- Com mais de uma pessoa no mesmo contato, telefone, notas e TAG das mensagens não são preenchidos: não dá para saber de quem são.
- **Histórico:** cada extração fica guardada por 180 dias, com fichas, correções e o que já foi enviado. Apagar do histórico apaga também os arquivos dela.
- Foto sem nenhuma palavra típica de documento (caminhão, rosto) fica fora da ficha, em **Fotos não usadas**, e pode ser posta de volta. Se nada do contato foi reconhecido, nenhuma é tirada.
- A lixeira de cada documento o apaga da extração, do computador e do S3 (se nenhuma outra extração usar). Os dados que vieram só dele saem; o que foi digitado ou conferido de outro documento fica.
- Uma foto com mais de um documento é lida como todos eles, com aviso e tudo em dúvida.
- Quando falta algum dado principal, o leitor tira a sombra, dá zoom na área do texto e relê; se ainda faltar, lê em três faixas.
- **Fila:** as leituras de todas as contas passam por uma fila só, alternando entre as contas. São duas fotos por vez em máquina com 4 núcleos e 4 GB ou mais, senão uma. `LEITURAS` (no `iniciar.sh`, acrescente `-e LEITURAS=1` ao lado de `-e PORTA`) muda isso, até 4; cada leitura usa um núcleo e com duas, a memória chega a uns 800 MB. A leitura começa assim que a extração termina e continua com a página fechada; o que alguém já pediu para preencher passa na frente. Se o programa reiniciar no meio, clique de novo: o que já foi lido não é lido outra vez.
- Cada foto usa um núcleo do processador inteiro por alguns segundos. O programa roda com prioridade baixa, nunca lê o mesmo arquivo duas vezes e devolve a memória depois de dois minutos parado.
- Cada contato gera ao menos uma ficha. O envio usa a importação em rascunho do Portal: nada vira cadastro sem revisão lá.
- Só grava no Portal local. Usar na produção depende de decisão da TI e do RH.
- Colaborador: o número da CNH e a validade não existem na importação do Portal: preencha na ficha do colaborador.

## Testar em uma VPS (Coolify)

Serve para testar sem o Portal: as contas são definidas na variável `CONTAS_TESTE` e o envio de fichas fica desligado (dá para baixar a planilha).

1. DNS: crie `whatsapp.seudominio` apontando para o IP da VPS.
2. Coolify: novo recurso a partir deste repositório, Build Pack **Docker Compose**.
3. Domínio do serviço `recebedor`: `https://whatsapp.seudominio:3010` (o `:3010` é a porta de dentro; na internet fica 443).
4. Variáveis: `ENDERECO=whatsapp.seudominio`, `CONTAS_TESTE=email:senha;email:senha` (12 caracteres ou mais). S3 é opcional: `S3_BUCKET`, `S3_REGIAO`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
5. Publique. Os dados ficam no volume `dados`: não o apague, ou será preciso ler o QR de novo.

Limites: 1,4 GB de memória e 0,8 núcleo (`docker-compose.yml`). Seis senhas erradas bloqueiam por 15 minutos. Trocar o e-mail de uma conta cria outra pasta. Não use a mesma ligação de WhatsApp em dois lugares copiando a pasta `dados`.

## Documentos no S3 (opcional)

`bash configurar-s3.sh` pergunta bucket, região e chave e guarda em `dados/s3.env`. Depois, reinicie o programa.

- Cada documento novo vai para `contas/<id>/` no bucket. Só depois de o S3 confirmar é que a cópia do computador pode sair: ficam aqui os usados por último, até 200 MB (`S3_CACHE_MB`).
- Os que já estavam no computador só sobem se você disser sim ao configurar.
- **Ver** e a leitura buscam no S3 o que não estiver no disco e conferem se voltou igual.
- Apagar no programa apaga no bucket. Com *Versioning* ligado, a AWS guarda a versão antiga: crie uma regra de ciclo de vida para expirar versões antigas.
- Sem S3 ou sem internet, tudo continua no computador e é enviado depois. A tela **Situação** mostra.
- **Cópia do histórico:** extrações, fichas e correções vão para `contas/<id>/historico/`, um arquivo por dia, refeito no máximo a cada hora e só se algo mudou. Ficam os dos últimos 30 dias. Só entram extrações feitas depois que a cópia passou a existir (ou todas, com `S3_ANTIGOS=1`). Uma extração apagada aqui ainda existe nas cópias antigas até elas vencerem; **Apagar dados** apaga as cópias.
- A cópia não leva o texto das mensagens, as legendas nem a sessão do WhatsApp. Leva nome e número do contato e os dados das fichas.
- **Histórico › Recuperar do S3** traz o que falta, sem trocar o que já está aqui. Em um computador novo: configure o S3, entre com a mesma conta e recupere.

## Dados

`dados/contas/<id do usuário no Portal>/`: `conversas.db`, `arquivos/`, `indice.json` e `sessao/`. **Quem copiar `sessao/` entra no WhatsApp do número.** O botão **Apagar dados**, na tela Situação, tem duas opções: só o que foi extraído (os contatos ficam) ou tudo, com contatos e conversas; para desligar de vez, remova o aparelho no celular e apague a pasta.

Opções: `PORTA=3020 ./iniciar.sh`. Sem Docker, com Node 22.13 ou mais novo: `npm ci --ignore-scripts && npm start` (aceita também `DIAS`, `LEITURAS` e `PORTAL_API`).

## Testes

`npm test`
