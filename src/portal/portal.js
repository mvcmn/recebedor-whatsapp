// Manda as fichas para a importacao em rascunho do Portal, com o login de quem esta usando. So o Portal local.
import { CAMPOS } from './campos.js'
import { gerarXlsx } from './planilha.js'

// Nome na ficha => campo do modulo Transportes do Portal.
const COMUNS = {
  Endereço: 'endereco',
  Bairro: 'bairro',
  Cidade: 'cidade',
  Estado: 'uf',
  CEP: 'cep',
  'Órgão expedidor RG': 'rg_orgao',
  'Data expedição RG': 'rg_expedicao',
  WhatsApp: 'whatsapp'
}
const PROPRIETARIO = {
  ...COMUNS,
  CPF: 'documento',
  CNPJ: 'documento',
  'Nome / Razão social': 'nome',
  ANTT: 'antt',
  RG: 'rg',
  'Nº CNH': 'cnh_registro',
  'Vencimento CNH': 'cnh_vencimento',
  'Data expedição CNH': 'cnh_expedicao',
  Nascimento: 'nascimento',
  PIS: 'pis'
}
const VEICULO = {
  Placa: 'placa',
  Modelo: 'modelo',
  Tipo: 'tipo',
  Eixos: 'eixos',
  'Cor predominante': 'cor',
  Cidade: 'cidade',
  Estado: 'uf',
  'Ano fabricação': 'ano_fabricacao',
  'Ano modelo': 'ano_modelo',
  'Nº chassi': 'chassi',
  RENAVAM: 'renavam',
  ANTT: 'antt',
  'Proprietário no CRLV': 'crlv_proprietario',
  'CPF/CNPJ no CRLV': 'crlv_documento'
}
const MOTORISTA = {
  ...COMUNS,
  CPF: 'cpf',
  Nome: 'nome',
  'Nº registro CNH (Detran)': 'cnh_registro',
  'Nº CNH (espelho)': 'cnh_numero',
  'Categoria CNH': 'cnh_categoria',
  'Data 1ª habilitação': 'cnh_primeira',
  'Data expedição CNH': 'cnh_expedicao',
  'UF Detran': 'cnh_uf',
  'Expedidor CNH': 'cnh_expedidor',
  'Vencimento CNH': 'cnh_vencimento',
  'Nº RG': 'rg',
  'Data de nascimento': 'nascimento',
  'Nome do pai': 'nome_pai',
  'Nome da mãe': 'nome_mae',
  'Nº Repom (código de barras)': 'cartao_repom'
}
const VALE = {
  'Números das notas': 'notas',
  'Nº vale-pedágio (Id viagem)': 'id_viagem',
  'Protocolo VPO': 'protocolo',
  'Valor pago': 'valor'
}
const TAG = { 'Sem Parar': 'SEM_PARAR', Veloe: 'VELOE', MoveMais: 'MOVEMAIS', Taggy: 'TAGGY' }
// secoes: [{ titulo, campos: { nome: valor }, estado: { nome: 'conferir' | 'manual' } }], como a pessoa deixou na tela.
export function paraTransportes(secoes) {
  const pegar = (mapa, campos) =>
    Object.fromEntries(
      Object.entries(mapa)
        .map(([n, k]) => [k, String(campos[n] ?? '').trim()])
        .filter(([, v]) => v)
    )
  const r = { proprietario: {}, proprietario_carreta: {}, veiculos: [], motorista: {}, vale: {} },
    estado = { proprietario: {}, proprietario_carreta: {}, veiculos: [], motorista: {}, vale: {} }
  for (const { titulo, campos, estado: e = {} } of secoes) {
    if (titulo.startsWith('1.')) {
      const k = /carreta/.test(titulo) ? 'proprietario_carreta' : 'proprietario'
      r[k] = pegar(PROPRIETARIO, campos)
      estado[k] = pegar(PROPRIETARIO, e)
    }
    if (titulo.startsWith('2.') && campos.Placa?.trim()) {
      const tipo = campos.Tipo ?? ''
      estado.veiculos.push(pegar(VEICULO, e))
      r.veiculos.push({
        categoria: /carreta/i.test(titulo)
          ? 'CARRETA'
          : /CAMINHAO/i.test(tipo) && !/TRATOR/i.test(tipo)
            ? 'CAMINHAO'
            : 'CAVALO',
        ...pegar(VEICULO, campos)
      })
    }
    if (titulo.startsWith('3.')) {
      r.motorista = pegar(MOTORISTA, campos)
      estado.motorista = pegar(MOTORISTA, e)
    }
    if (titulo.startsWith('4.')) {
      r.vale = pegar(VALE, campos)
      estado.vale = pegar(VALE, e)
      const cavalo = r.veiculos.find(v => v.categoria !== 'CARRETA')
      if (cavalo)
        Object.assign(
          cavalo,
          TAG[campos['Emissor da TAG']?.trim()] && { tag_emissor: TAG[campos['Emissor da TAG'].trim()] },
          campos['Número da TAG']?.trim() && { tag_numero: campos['Número da TAG'].trim() }
        )
    }
  }
  // So o telefone do contato nao vira motorista.
  if (!r.motorista.cpf && !r.motorista.nome) r.motorista = {}
  if (!r.proprietario.documento && !r.proprietario.nome) r.proprietario = {}
  return { ...r, estado }
}
// Como no Portal: o papel antigo (admin/master) ou um perfil de nivel ADMIN.
const ehAdmin = u => ['admin', 'master'].includes(u?.role) || u?.perfil?.nivel === 'ADMIN'
export class Portal {
  constructor(url = process.env.PORTAL_API ?? 'http://127.0.0.1:8001/tools/local/api.php') {
    if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
      throw new Error('Este piloto só grava no Portal local (127.0.0.1).')
    this.url = url
    this.token = null // so na memoria: fecha o programa, sai do Portal
    this.usuario = this.id = null
    this.admin = false
  }

  async chamar(acao, corpo) {
    const form = corpo instanceof FormData
    let r
    try {
      r = await fetch(`${this.url}?action=${acao}`, {
        method: 'POST',
        body: form ? corpo : JSON.stringify(corpo),
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
        headers: {
          ...(form ? {} : { 'Content-Type': 'application/json' }),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {})
        }
      })
    } catch {
      throw new Error('O Portal local não respondeu. Rode "dev/jbg.sh subir" na pasta GLPI.')
    }
    const j = await r.json().catch(() => {
      throw new Error('O Portal respondeu algo inesperado.')
    })
    if (j.success) return j
    if (/Autenticação/.test(j.error ?? '')) {
      this.token = null
    }
    throw new Error([j.error ?? 'O Portal recusou.', ...(j.faltantes ?? [])].join(' '))
  }

  async entrar(email, senha) {
    const j = await this.chamar('user_login', { email, password: senha })
    if (j.must_change_password) throw new Error('Troque a senha no Portal antes de usar aqui.')
    this.token = j.token
    this.usuario = j.user?.name ?? email
    this.id = j.user?.id
    this.admin = ehAdmin(j.user) || ehAdmin((await this.chamar('user_me', {})).data)
  }

  // Conta bloqueada, sem papel de admin ou com sessao encerrada perde o acesso. Portal fora do ar nao derruba ninguem.
  async aindaVale() {
    try {
      const { data } = await this.chamar('user_me', {})
      return ehAdmin(data) && data.user_status !== 'BLOQUEADO'
    } catch (e) {
      return /não respondeu|inesperado/.test(e.message)
    }
  }

  async sair() {
    if (this.token) await this.chamar('user_logout', {}).catch(() => {})
    this.token = null
  }

  // Manda os arquivos e a ficha para Transportes > Documentos recebidos. La, uma pessoa confere e aprova.
  async enviarMotorista({ secoes, avisos, documentos, contatoNome, contatoNumero }, armazem) {
    if (!this.token) throw new Error('Entre no Portal primeiro.')
    const dados = paraTransportes(secoes ?? [])
    if (!dados.proprietario.documento && !dados.veiculos.length && !dados.motorista.nome && !dados.motorista.cpf)
      throw new Error('A ficha ainda não tem motorista, veículo nem proprietário para enviar.')
    const enviados = [],
      fora = []
    for (const d of new Map((documentos ?? []).map(d => [d.arquivo, d])).values()) {
      // PDF dividido por pagina vai uma vez so
      const a = armazem.obter(d.arquivo)
      if (!a || a.ext === 'docx') {
        if (a) fora.push(d.origem)
        continue
      } // o Portal nao guarda Word
      const form = new FormData()
      form.append(
        'file',
        new Blob([await armazem.conteudo(a)], { type: a.mime }),
        `${
          String(d.tipo)
            .normalize('NFD')
            .replace(/[^A-Za-z0-9]+/g, '-')
            .slice(0, 60) || 'documento'
        }.${a.ext}`
      )
      enviados.push({ file_id: (await this.chamar('file_upload', form)).id, tipo: d.tipo })
    }
    const { id } = await this.chamar('tp_ficha_receber', {
      contato_nome: contatoNome,
      contato_numero: contatoNumero,
      avisos,
      dados,
      documentos: enviados
    })
    return { id, documentos: enviados.length, fora }
  }

  async enviar(fichas) {
    if (!this.token) throw new Error('Entre no Portal primeiro.')
    const linhas = fichas.map(f => CAMPOS.map(c => (c === 'Situação' ? f[c] || 'Ativo' : (f[c] ?? ''))))
    if (!linhas.length || !fichas.every(f => String(f['Nome Completo'] ?? '').trim()))
      throw new Error('O nome completo é necessário para criar o rascunho.')
    const form = new FormData()
    form.append(
      'arquivo',
      new Blob([gerarXlsx(CAMPOS, linhas)]),
      `whatsapp-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}.xlsx`
    )
    return (await this.chamar('colaboradores_importacao_enviar', form)).data
  }
}
