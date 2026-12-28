// O que a pessoa quis dizer, sem IA: sim, nao, cumprimento, recado, pergunta sobre o cadastro.
export const RECADO =
  /^\W*(?:(?:ok(?:ay)?|blz|beleza|certo|t[aá]|bom|sim|j[oó]ia|valeu|vlw|obrigad[oa]|obg|bom dia|boa tarde|boa noite|oi+|ol[aá]|opa|perfeito|show|combinado|tudo bem|(?:s[oó] )?(?:um|1) (?:momento|minuto|minutinho)|(?:j[aá] )?(?:vou|to|t[oô]|estou) (?:te )?(?:mandar|enviar|mandando|enviando|ver|olhar|procurar|procurando|pegar|pegando|conferir|buscar)[^?]{0,40}|(?:per)?a[ií]|espera(?: a[ií])?|calma|(?:mando|envio|segue|aguarde?) ?[^?]{0,40}|j[aá])(?![\p{L}\d])[\s!.,👍🙏]*)+$/iu
export const SIM =
  /^\W*(sim|s|1|isso( mesmo)?|sou|sou sim|quero|quero sim|claro|com certeza|positivo|exato|ok|blz|beleza|certo|pode ser|👍)(\W+(sim|sou|quero|motorista|quero sim|por favor|pfv|isso|obrigado|fazer( o)? cadastro))*\W*$/iu
export const OI = /^\W*(oi+|ol[aá]|opa|bom dia|boa tarde|boa noite)(?![\p{L}\d])/iu
// Pergunta sobre o proprio cadastro: como fazer, quais documentos, como esta.
export const DO_CADASTRO =
  /\b(como|onde|quais?|que|quero|queria|preciso|posso|fazer|falta|est[aá]|cad[eê])(?![\p{L}\d]).{0,40}\b(cadastro|cadastrar|documentos?|documenta[cç][aã]o)(?![\p{L}\d])/iu
export const DUVIDA_DO_DADO = /\b(onde|que [eé]|qual|como assim|espelho|registro|fica|significa)(?![\p{L}])/iu
export const NAO = /^\W*(n[aã]o|nao|n|2|negativo)(\W+(sou|quero|obrigad[oa]|motorista|n[aã]o|preciso))*\W*$/iu
// Ja disse na primeira mensagem: nao precisa perguntar.
export const QUER_CADASTRO =
    /\b(fazer|quero|preciso|para|pra|enviar|mandar|sobre)\b.{0,25}\b(cadastro|cadastrar|documentos|check-?in)\b/i,
  NEGA = /\bn[aã]o\b|\?/i
