// Corban: reads the receipts of Pix sent that the bank e-mails and passes on only those of registered receivers.
// It only reads the Gmail: nothing is sent, changed or deleted there. All decisions are made by the system.
// The owner types CORBAN_URL and CORBAN_KEY in the script properties; neither is ever written in this file.

const MARCADOR = 'Comprovantes'
const REMETENTE = 'no-reply@c6bank.com.br'
const ASSUNTO = 'Confira os detalhes da transação.'
const JANELA_DIAS = 14
const GUARDAR_DIAS = 30
const LOTE = 50
const HORARIOS = [9, 14, 20]
const FUSO = 'America/Sao_Paulo'
const SILENCIO_DIAS = 7
const UM_DIA = 86400000

const RECUSAS = {
  401: 'a chave foi recusada (revogada ou digitada errada)',
  402: 'a empresa está bloqueada por mensalidade em atraso',
  403: 'a chave não serve para comprovantes ou o módulo está desligado',
  409: 'falta configurar em Cadastros › Recebedores do Pix (confira se a conta bancária está ativa)',
  429: 'houve tentativas demais em pouco tempo',
}

// ---- What the owner runs -------------------------------------------------------------------------------------------

// Reads the new receipts and sends them. The whole window goes every time: the system ignores what it already used.
function rodar() {
  const config = lerConfig_()
  const props = PropertiesService.getScriptProperties()
  esquecerAntigos_(props)
  const cadastro = chamar_(config, 'get', '/receivers')
  if (!cadastro.mode || !Array.isArray(cadastro.fingerprints)) {
    throw new Error('Falta configurar em Cadastros › Recebedores do Pix (conta bancária e modo). Nada foi enviado.')
  }
  const recebedores = new Set(cadastro.fingerprints)

  const enviar = []
  const problemas = []
  const voltas = []
  const quando = {}
  const doBanco = mensagensDoBanco_(JANELA_DIAS)
  for (const message of doBanco) {
    const id = message.getId()
    quando[id] = Utilities.formatDate(message.getDate(), FUSO, 'dd/MM HH:mm')
    const lido = lerMensagem_(message)
    if (lido.recebido) {
      // Money coming in from someone the company pays may be that payment coming back.
      if (isRegistered(lido.recebido, recebedores, sha256Hex_)) voltas.push(id)
      continue
    }
    if (lido.motivo) {
      problemas.push({ id, motivo: lido.motivo })
      continue
    }
    if (!isRegistered(lido.proof, recebedores, sha256Hex_)) continue
    const { kind, payee, cnpj, amount, paid_on } = lido.proof
    const item = { message_id: id, kind, payee_name: payee, amount, paid_on, received_at: message.getDate().toISOString(), seen: !!props.getProperty('visto:' + id) }
    if (cnpj) item.cnpj = cnpj
    enviar.push(item)
  }
  for (const message of mensagensEstranhas_(JANELA_DIAS)) {
    const id = message.getId()
    quando[id] = Utilities.formatDate(message.getDate(), FUSO, 'dd/MM HH:mm')
    problemas.push({ id, motivo: 'remetente ou assunto diferente do esperado' })
  }

  for (let i = 0; i < enviar.length; i += LOTE) {
    const resposta = chamar_(config, 'post', '', { proofs: enviar.slice(i, i + LOTE) })
    for (const r of resposta.results || []) {
      if (r.status === 'invalid') problemas.push({ id: r.message_id, motivo: 'o sistema não aceitou' })
      else props.setProperty('visto:' + r.message_id, String(Date.now()))
    }
  }
  console.log(enviar.length + ' comprovante(s) de recebedor cadastrado enviado(s). Modo: ' + (cadastro.mode === 'live' ? 'Valendo' : 'Ensaio') + '.')
  // A week with nothing from the bank usually means the filter, the sender or the subject changed.
  const calado = !doBanco.some(m => m.getDate().getTime() >= Date.now() - SILENCIO_DIAS * UM_DIA)
  avisarProblemas_(props, problemas, voltas, quando, calado)
}

// Sends nothing. Lists who was paid in the last 60 days, so that the receivers can be registered, and the beginning of
// the messages the program cannot read (two words, no values or numbers).
function listarRecebedores() {
  const nomes = {}
  const desconhecidos = {}
  for (const message of mensagensDoBanco_(60)) {
    const lido = lerMensagem_(message)
    if (lido.recebido) continue
    if (lido.proof) {
      const { payee, cnpj } = lido.proof
      nomes[normName(payee) + '|' + (cnpj || '')] = payee + ' — ' + (cnpj ? 'CNPJ ' + cnpj : 'pessoa')
      continue
    }
    // Only the first two words ("Pix recebido", "Pix agendado"): what follows could be a name or a value.
    const inicio = /Pix [A-Za-zÀ-ÿ]+/.exec(message.getPlainBody().replace(/\s+/g, ' '))
    const texto = lido.motivo + ': ' + (inicio ? inicio[0] : '(sem a palavra Pix)')
    desconhecidos[texto] = (desconhecidos[texto] || 0) + 1
  }
  const lista = Object.values(nomes).sort()
  console.log('Recebedores dos últimos 60 dias (' + lista.length + '):\n' + (lista.join('\n') || 'nenhum'))
  const outros = Object.entries(desconhecidos).map(([texto, n]) => n + ' × ' + texto)
  if (outros.length) console.log('E-mails do C6 que o programa não lê:\n' + outros.join('\n'))
}

// Three runs a day. Running it again does not add more.
function criarGatilho() {
  for (const gatilho of ScriptApp.getProjectTriggers()) {
    if (gatilho.getHandlerFunction() === 'rodar') ScriptApp.deleteTrigger(gatilho)
  }
  for (const hora of HORARIOS) ScriptApp.newTrigger('rodar').timeBased().atHour(hora).everyDays(1).inTimezone(FUSO).create()
  console.log('Pronto: o programa vai rodar sozinho três vezes por dia.')
}

// ---- Helpers (names ending in _ do not show in the Run menu) --------------------------------------------------------

function lerConfig_() {
  const props = PropertiesService.getScriptProperties()
  const url = String(props.getProperty('CORBAN_URL') || '').trim().replace(/\/+$/, '')
  const chave = String(props.getProperty('CORBAN_KEY') || '').trim()
  if (!/^https:\/\/[^\s/?#]+$/.test(url)) throw new Error('Confira CORBAN_URL nas propriedades do script: só o endereço do site, começando com https://, sem nada depois.')
  if (!/^ck_live_\S+$/.test(chave)) throw new Error('Confira CORBAN_KEY nas propriedades do script: é a chave que começa com ck_live_.')
  return { url, chave }
}

// Redirects are not followed: the key goes only to the address typed.
function chamar_(config, method, caminho, corpo) {
  const opcoes = { method, headers: { Authorization: 'Bearer ' + config.chave }, muteHttpExceptions: true, followRedirects: false }
  if (corpo) {
    opcoes.contentType = 'application/json'
    opcoes.payload = JSON.stringify(corpo)
  }
  const resposta = UrlFetchApp.fetch(config.url + '/api/v1/payment-proofs' + caminho, opcoes)
  const codigo = resposta.getResponseCode()
  if (codigo < 200 || codigo > 299) {
    const motivo = RECUSAS[codigo] || (codigo < 400 ? 'o endereço em CORBAN_URL redireciona para outro; use o endereço final' : 'o sistema não conseguiu responder')
    throw new Error('O Corban recusou os comprovantes (erro ' + codigo + '): ' + motivo + '. Enquanto isso, confira as baixas à mão.')
  }
  try {
    return JSON.parse(resposta.getContentText())
  } catch (e) {
    throw new Error('O endereço em CORBAN_URL respondeu algo que não é do Corban.')
  }
}

// Message by message: a conversation piles up many receipts, and may hold other messages.
function mensagens_(busca, dias) {
  const desde = Date.now() - dias * UM_DIA
  const achadas = []
  for (let inicio = 0; ; inicio += 100) {
    const conversas = GmailApp.search(busca, inicio, 100)
    for (const conversa of conversas) {
      for (const message of conversa.getMessages()) {
        if (!message.isInTrash() && message.getDate().getTime() >= desde) achadas.push(message)
      }
    }
    if (conversas.length < 100) return achadas
  }
}

function endereco_(message) {
  const de = message.getFrom()
  return (/<([^<>]*)>\s*$/.exec(de) || [null, de])[1].trim().toLowerCase()
}

function esperada_(message) {
  return endereco_(message) === REMETENTE && message.getSubject().trim() === ASSUNTO
}

function mensagensDoBanco_(dias) {
  return mensagens_('label:' + MARCADOR + ' from:' + REMETENTE + ' subject:"' + ASSUNTO + '" newer_than:' + dias + 'd', dias).filter(esperada_)
}

// E-mails of the bank that the search above never shows (a returned Pix may be one of them).
function mensagensEstranhas_(dias) {
  return mensagens_('label:' + MARCADOR + ' newer_than:' + dias + 'd', dias)
    .filter(m => /@(?:[a-z0-9-]+\.)*c6bank\.com\.br$/.test(endereco_(m)) && !esperada_(m))
}

function lerMensagem_(message) {
  if (!isAuthenticC6(message.getRawContent())) return { motivo: 'sem a assinatura do banco' }
  const texto = message.getPlainBody()
  const proof = parseProof(texto)
  if (proof) return { proof }
  const recebido = parseReceived(texto)
  return recebido ? { recebido } : { motivo: 'texto que o programa não conhece' }
}

function sha256Hex_(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8)
    .map(b => (b & 0xff).toString(16).padStart(2, '0'))
    .join('')
}

function esquecerAntigos_(props) {
  const limite = Date.now() - GUARDAR_DIAS * UM_DIA
  for (const [nome, valor] of Object.entries(props.getProperties())) {
    if (/^(visto|erro):/.test(nome) && Number(valor) < limite) props.deleteProperty(nome)
  }
}

// Failing the run is what makes Google e-mail the owner. Each message is warned about only once, a silence once a week.
function avisarProblemas_(props, problemas, voltas, quando, calado) {
  const avisos = []
  const entradas = voltas.filter(id => !props.getProperty('erro:' + id))
  if (entradas.length) {
    for (const id of entradas) props.setProperty('erro:' + id, String(Date.now()))
    avisos.push('Entrou Pix de recebedor cadastrado: pode ser devolução. Abra o(s) e-mail(s) de ' +
      entradas.slice(0, 5).map(id => quando[id]).join('; ') + (entradas.length > 5 ? ' e outros' : '') + ' e confira se a conta continua paga.')
  }
  const novos = problemas.filter(p => !props.getProperty('erro:' + p.id))
  if (novos.length) {
    for (const p of novos) props.setProperty('erro:' + p.id, String(Date.now()))
    const lista = novos.slice(0, 5).map(p => quando[p.id] + ' (' + p.motivo + ')').join('; ')
    avisos.push('O que dava para ler foi enviado. Mas ' + novos.length + ' e-mail(s) do C6 no marcador ' + MARCADOR +
      ' ficaram de fora; confira e, se for o caso, dê a baixa à mão. E-mail(s) de: ' + lista + (novos.length > 5 ? ' e outros' : '') + '.')
  }
  if (!calado) props.deleteProperty('erro:silencio')
  else if (Date.now() - Number(props.getProperty('erro:silencio')) >= SILENCIO_DIAS * UM_DIA) {
    props.setProperty('erro:silencio', String(Date.now()))
    avisos.push('Nenhum e-mail de Pix do C6 chegou ao marcador ' + MARCADOR + ' nos últimos ' + SILENCIO_DIAS +
      ' dias. Se você fez Pix, confira o filtro do Gmail: a baixa automática pode estar parada.')
  }
  if (avisos.length) throw new Error(avisos.join(' '))
}
