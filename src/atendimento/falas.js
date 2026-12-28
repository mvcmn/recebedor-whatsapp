// Textos prontos do atendimento. Para mudar o que o assistente diz sem IA, e aqui.
export const LISTA =
  '• CNH do motorista\n• CRLV do caminhão e, se tiver, da carreta\n• ANTT (RNTRC)\n• Comprovante de residência\n\nPode ser foto, mas o PDF é melhor.'
export const INICIAIS = ['CNH do motorista', 'CRLV do cavalo', 'ANTT', 'Comprovante de residência']
export const FALAS = {
  lembrete: f =>
    `Oi! Seu cadastro na JBG ficou pela metade${f ? `: ainda falta ${f}` : ''}. Quer terminar agora? Se tiver dúvida, é só perguntar.`,
  oi: 'Olá! Sou o assistente automático da JBG Logística.\n\nVocê é motorista ou transportador e quer fazer o cadastro para carregar com a gente?\n\nResponda *sim* ou *não*.',
  documentos:
    'Ótimo! Para o cadastro, mande aqui a foto ou o PDF destes documentos:\n• CNH do motorista\n• CRLV do caminhão e, se tiver, da carreta\n• ANTT (RNTRC)\n• Comprovante de residência\n\n*O PDF é melhor que a foto.* O da CNH e o do CRLV dá para baixar no aplicativo Carteira Digital de Trânsito.\n\nSe for foto, tire com o documento inteiro, de perto e sem reflexo.',
  naoE: 'Sem problema! Este atendimento automático é só para cadastro de motorista. Já avisei a equipe da JBG: escreva aqui o que você precisa, que alguém responde.',
  audio: 'Ainda não consigo ouvir áudio. Pode escrever ou mandar a foto do documento, por favor?',
  pronto:
    'Recebi os documentos, obrigado! Agora alguém da equipe da JBG vai conferir o seu cadastro. Se faltar mais alguma coisa, avisamos por aqui.',
  jaRecebi:
    'Olá! Seus documentos já chegaram, e o cadastro está com a equipe da JBG para conferência.\n\nSe quiser cadastrar outro motorista ou veículo, é só mandar os documentos por aqui.',
  humano: 'Certo! Avisei a equipe da JBG. Alguém responde você por aqui.',
  desisto:
    'Obrigado! Ainda ficou faltando documento, então vou passar para alguém da equipe, que fala com você por aqui.'
}
