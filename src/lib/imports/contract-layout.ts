import { isValidCpf } from '../cpf'
import { normalizeCep } from '../cep'
import { parseMoneyInput } from '../money-input'

// Contract import layouts (owner request 02/10/2026): a bank's spreadsheet of contracts becomes proposals without typing
// them one by one. A layout fixes the bank and may teach its own column names (the NASP export, for example). Every known
// column is read when present; a missing optional column never refuses the file (owner rule). A line is refused only for
// what makes the contract meaningless (no CPF, table, term or amount) or a malformed value in a contract column. Client
// data (birth, RG, address, bank account, registration) only enriches the client record: a bad value there is skipped
// with a warning, never refusing the contract. Unknown columns that look like money refuse the file, so an amount is
// never silently dropped; a layout lists the money columns it ignores on purpose.

export type ContractField =
  | 'cpf' | 'name' | 'table' | 'term' | 'released' | 'requested' | 'installment' | 'ade' | 'type' | 'stage' | 'paidOn'
  | 'seller' | 'originBank' | 'originContract' | 'outstanding' | 'phone' | 'email' | 'note' | 'agreement' | 'category'
  | 'birthDate' | 'gender' | 'maritalStatus' | 'birthplace' | 'motherName' | 'fatherName' | 'rgNumber' | 'rgIssuer' | 'rgState'
  | 'rgIssuedOn' | 'whatsapp' | 'zip' | 'street' | 'number' | 'complement' | 'district' | 'city' | 'state'
  | 'bankCode' | 'bankName' | 'branch' | 'account' | 'accountDigit' | 'accountType' | 'registration' | 'agency'
  // The contract's bank, on a layout whose lines name it (lineBank); bankName is the client's account bank.
  | 'lineBank'
  // The seller's login at the bank (Usuários nos bancos): the import finds the seller by it when the line names none.
  | 'bankLogin'

export type ContractLayout = {
  key: string; label: string; bankName: string
  // The layout's own column names (after normalize): a field, or 'ignore' for a column it knows and does not use.
  columns?: Record<string, ContractField | 'ignore'>
  // The bank's own product names (after normalize) for the company's table names, when the export shortens them.
  tables?: Record<string, string>
  // The file is the bank's PDF report (lib/imports/valor-pdf), not a spreadsheet; it names no table, so the owner
  // picks the table (and the seller) on each line.
  pdf?: 'valor'
  // The contracts come from a partner's webservice (lib/imports/bevicred-production), not a file; each line names its
  // own bank, and a line without a known table waits for the owner's pick, which is remembered.
  // 'valor': the Banco Valor Titan portal (lib/imports/valor-portal): one bank (bankName), its own tables only.
  api?: 'bevicred' | 'valor'
  // The file is a promoter's report (Efetiva Mais): each line names its bank ("Banco") and only the company's tables of
  // this promoter (provider name) are matched, so the same bank code under another promoter is never picked.
  provider?: string
}

// The company's promoter for a promoter layout: the one with the layout's name; otherwise the only one whose name starts
// with the layout's first word (MAIS VALOR registered Efetiva Mais as "Efetiva Kessy", 16/12/2026). Two candidates and
// no exact name: none, so two promoters' tables are never mixed (ADR-0067).
export const resolveProvider = (layoutProvider: string, providers: string[]): string | null => {
  const want = normalize(layoutProvider)
  const exact = providers.find(p => normalize(p) === want)
  if (exact) return exact
  const word = want.match(/^efetiva/)?.[0]
  const near = word ? providers.filter(p => new RegExp(`^${word}\\b`).test(normalize(p))) : []
  return near.length === 1 ? near[0] : null
}

// The NASP contract export ("contratos pagos"), as the bank sends it (owner request 03/10/2026).
const NASP_COLUMNS: Record<string, ContractField | 'ignore'> = {
  // "Tipo" (emprestimo) stays a type column after "Operação" (novo, refin): the first non-empty one wins, and the
  // Corban template, which has only "Tipo", keeps working with this layout.
  operacao: 'type', fase: 'stage', situacao: 'ignore', 'n proposta': 'ignore', origem: 'ignore',
  'data do pagamento': 'ignore', 'forma de pagamento': 'ignore', 'data da liberacao': 'paidOn', 'data do contrato': 'ignore',
  'data 1a parcela': 'ignore', 'data ultima parcela': 'ignore', 'qtd parcelas': 'term',
  'valor liquido pago': 'released', 'valor bruto liberado': 'requested', 'valor final': 'ignore',
  'saldo por dentro (refin)': 'outstanding', 'quitacao externa (compra divida)': 'outstanding',
  'taxa juros mensal (%)': 'ignore', 'cet a.m. (%)': 'ignore', 'cet a.a. (%)': 'ignore', iof: 'ignore',
  'observacoes do contrato': 'note', 'recurso financeiro': 'ignore', parceiro: 'ignore', agente: 'seller',
  'categoria servidor': 'category', secretaria: 'agency', lotacao: 'ignore', cargo: 'ignore', salario: 'ignore',
  'regime de contratacao': 'ignore', 'data de admissao': 'ignore',
  'titular da conta': 'ignore', 'cpf do titular': 'ignore', 'tipo chave pix': 'ignore', 'chave pix': 'ignore', 'digito agencia': 'ignore',
  'comissao base': 'ignore', 'comissao %': 'ignore', 'comissao valor': 'ignore', 'comissao status': 'ignore',
  'mensalidade (contrato)': 'ignore', 'mensalidade ade': 'ignore', 'mensalidade data averbacao': 'ignore',
  'mensalidade valor da ade': 'ignore', 'mensalidade valor anterior': 'ignore', 'mensalidade valor liquido (diferenca)': 'ignore',
  'mensalidade e migracao': 'ignore', 'telefone conjuge': 'ignore',
}

// The PROSESP report from WorkBank ("Gestão de Créditos", owner request 05/10/2026). A title row sits above the header.
// "Operação" is the operation date: it is the only date in the report, so it stands for "Pago ao cliente em".
// "Digitador" is a WorkBank login: when it is in Cadastros › Usuários nos bancos it sets the seller (15/12/2026),
// otherwise the seller is set in the contract. "Agente" is the company itself and is left out. "Proposta" is the ADE: the PROSESP commission report ("Acerto da Produção") names the
// contract by it (owner request 05/10/2026); "Contrato" goes to the note.
const PROSESP_COLUMNS: Record<string, ContractField | 'ignore'> = {
  banco: 'ignore', operacao: 'paidOn', proposta: 'ade', contrato: 'note', produto: 'table', bruto: 'requested', liquido: 'released',
  repasse: 'ignore', 'vr. parcela': 'installment', fisico: 'ignore', comissao: 'ignore', digitador: 'bankLogin', agente: 'ignore',
}
// WorkBank cuts the product name at 20 characters ("PREF. RIO BRANCO EFE").
const PROSESP_TABLES: Record<string, string> = {
  'gov. ac temporario': 'PROSESP - Governo do Acre - Temporário',
  'gov. ac efetivo': 'PROSESP - Governo do Acre - Efetivo',
  'gov. ac comissionado': 'PROSESP - Governo do Acre - Comissionado',
  'pref. rio branco efe': 'PROSESP - Pref. Rio Branco - Efetivo',
  'pref. rio branco efetivo': 'PROSESP - Pref. Rio Branco - Efetivo',
  // Aposentados of the Prefeitura de Rio Branco use the Efetivo table (same conditions, owner 20/10/2026).
  'pref. rio branco apo': 'PROSESP - Pref. Rio Branco - Efetivo',
  'pref. rio branco aposentado': 'PROSESP - Pref. Rio Branco - Efetivo',
}

// The FINTECH CORBAN production report ("Relatório", owner request 07/10/2026). "Id" is the bank's contract number (the
// ADE); "IdTableComissao" is the bank's main table id ("Id Tabela Principal", kept when the tables were registered), so
// the table is found by it and not by the short "Tabela" text ("NORMAL- TX 1,85" fits several tables). "DataFinalização"
// is the date the contract was finished: with the status FINALIZADA / PAGA it is "Pago ao cliente em". The bank's
// team columns (gerente, supervisor, consultor) and its control columns are left out; the seller is set in the contract.
const FINTECH_COLUMNS: Record<string, ContractField | 'ignore'> = {
  id: 'ade', idtablecomissao: 'table', tabela: 'ignore', data: 'ignore', datafinalizacao: 'paidOn', substatus: 'ignore',
  cpfcliente: 'cpf', nomecliente: 'name', datanascimento: 'birthDate', celularcliente: 'phone',
  idfintech: 'ignore', nomefintech: 'ignore', idcorban: 'ignore', nomecorban: 'ignore', nomegerente: 'ignore',
  nomesupervisor: 'ignore', nomeconsultor: 'ignore', loginconsultor: 'ignore', cpfconsultor: 'ignore',
  'prazo total': 'ignore', 'prazo quitado': 'ignore', valorliquido: 'released', valoroperacao: 'requested',
  valorparcela: 'installment', tipoproduto: 'ignore', valortotal: 'ignore', entranteinss: 'ignore', token: 'ignore',
  descbanco: 'ignore', dataquitacao: 'ignore', uf: 'ignore', ufdigitador: 'ignore', statusanuencia: 'ignore',
  prazolimiteanuencia: 'ignore',
}
// Main table id of the bank -> the company's FINTECH CORBAN table (20261007170241_fintech_corban_tables_v1).
const FINTECH_TABLES: Record<string, string> = {
  '632': 'SAQUE - FGTS - BFFUNDO - TX 1,80 - NORMAL',
  '945': 'PORTABILIDADE ENTRADA',
  '948': 'FIXO 10',
  '949': 'FIXO 15',
  '961': 'FIXO 30',
  '963': 'FIXO 25',
  '976': 'FLEX FGTS',
  '991': 'NOVO - INSS - FP - NORMAL- TX 1,85',
  '994': 'PORT + REFIN - 1,85',
  '996': 'FIXO 20',
  '1005': 'PORT + REFIN - 1,80',
  '1011': 'PORT + REFIN - 1,75',
  '1015': 'PRIVADO - C',
  '1019': 'PRIVADO - C-SEGURO',
  '1021': 'PORT + REFIN ESPECIAL 2',
  '1023': 'PORT + REFIN ESPECIAL 3',
  '1066': 'NOVO - INSS - FP - NORMAL- TX 1,85 - CARÊNCIA 90',
  '1067': 'NOVO - INSS - FP - NORMAL- TX 1,85 - INVALIDEZ',
  '1068': 'NOVO - INSS - FP - NORMAL- TX 1,85 - INVALIDEZ CARÊNCIA 90',
  '1070': 'J17 - FIXO 10',
  '1071': 'J17 - FIXO 15',
  '1072': 'J17 - FIXO 20',
  '1073': 'J17 - FIXO 25',
  '1074': 'J17 - FIXO 30',
  '1089': 'INSS NOVO 20 MIL - CARENCIA',
  '1090': 'INSS NOVO 20 MIL',
  '1091': 'PORTABILIDADE PURA - 1,66',
  '1092': 'PORTABILIDADE PURA - 1,68',
  '1093': 'PORTABILIDADE PURA - 1,70',
  '1094': 'PORTABILIDADE PURA - 1,72',
  '1095': 'PORTABILIDADE PURA - 1,75',
  '1096': 'PORTABILIDADE PURA - 1,78',
  '1097': 'PORTABILIDADE PURA - 1,80',
  '1098': 'PORTABILIDADE PURA - 1,83',
  '1099': 'PORTABILIDADE PURA - 1,85',
}

// The Hope contract report ("BuscaContrato", owner request 08/10/2026). "NumeroContrato" is the ADE; "Tabela" carries
// the bank's full table name, the same as the company's Hope tables. "StatusProposta" (PAGO, ANDAMENTO, CANCELADO) is
// the stage (owner, 04/11/2026: "StatusBancoCliente" has "NÃO PAGO AO CLIENTE", which is no stage) and
// "DataStatusBancoCliente" the date it was paid to the client: "Pago ao cliente em", kept only on a paid line. "Banco" is the bank itself, not
// the client's account, and "NomeCorretor" is the company itself: both are left out, and the seller is set in the
// contract. The commission, bonus and deferred columns are the promoter system's own numbers: the company's commission
// comes from its tables, so they are ignored. "TelefoneCliente" comes masked ("Dados não disponíveis").
const HOPE_COLUMNS: Record<string, ContractField | 'ignore'> = {
  contratoid: 'ignore', numeroproposta: 'ignore', numerocontrato: 'ade', usuariodigitacaobanco: 'ignore', datacontrato: 'ignore',
  datainclusao: 'ignore', nomecliente: 'name', cpfcliente: 'cpf', bcvid: 'ignore', banco: 'ignore', convenio: 'agreement',
  tabela: 'table', tipocontrato: 'type', prazo: 'term', valorbruto: 'requested', valorliquido: 'released', valorparcela: 'installment',
  valorbase: 'ignore', valorbasebonus: 'ignore', margemempresa: 'ignore', spreadempresa: 'ignore',
  comissaoempresavistaperc: 'ignore', comissaoempresavistavalor: 'ignore', bonusempresaperc: 'ignore', bonusempresavalor: 'ignore',
  bonusrecebido: 'ignore', diferidoempresaperc: 'ignore', diferidoempresavalor: 'ignore', comissaorepassepercentual: 'ignore',
  comissaorepassevalor: 'ignore', bonusrepasseperc: 'ignore', bonusrepassevalor: 'ignore', diferidorepasseperc: 'ignore',
  diferidorepassevalor: 'ignore', basecalculocomissao: 'ignore', basecalculobonus: 'ignore', filial: 'ignore', codigocorretor: 'ignore',
  nomecorretor: 'ignore', statusbloqueiocorretor: 'ignore', situacaovendedor: 'ignore', fisicoempresa: 'ignore', datafisico: 'ignore',
  horafisico: 'ignore', usuariofisicoempresa: 'ignore', fisicobanco: 'ignore', datafisicobanco: 'ignore', horafisicobanco: 'ignore',
  usuariofisicobanco: 'ignore', statusbancocliente: 'ignore', datastatusbancocliente: 'paidOn', statusempresavendedor: 'ignore',
  datastatusempresavendedor: 'ignore', statuspendencia: 'ignore', colecaotags: 'ignore', statusproposta: 'stage',
  statusfisicounico: 'ignore', clientepossuianexo: 'ignore', qtdanexocliente: 'ignore', nomegrupovendedor: 'ignore',
  telefonecliente: 'ignore', descricaocomissionamento: 'ignore', vigenciaid: 'ignore', correspondenteid: 'ignore',
  nomecorrespondente: 'ignore', inclusao: 'ignore', operador: 'ignore',
  // Newer exports (Efetiva Mais, 04/11/2026) add a second and third company bonus.
  bonusempresaperc2: 'ignore', bonusempresavalor2: 'ignore', bonusempresaperc3: 'ignore', bonusempresavalor3: 'ignore',
  ...Object.fromEntries([1, 2, 3, 4].flatMap(n => [`percbonusempresa${n}`, `valorbonusempresa${n}`, `percbonusrepasse${n}`, `valorbonusrepasse${n}`].map(k => [k, 'ignore' as const]))),
  ...Object.fromEntries([1, 2, 3, 4, 5].flatMap(n => [`empresavalorfixo${n}`, `repassevalorfixo${n}`].map(k => [k, 'ignore' as const]))),
}

// The Efetiva Mais contract report (owner request 04/11/2026) is the same "BuscaContrato" export, for every bank the
// promoter serves: "Banco" names the contract's bank and "Tabela" starts with the bank's table code ("831124 - GOV.
// ACRE 5 DIG - AOL"), the name the company's Efetivamais tables carry.
// UsuarioDigitacaoBanco is the seller's login at the bank: Cadastros > Usuários nos bancos sets the seller (16/12/2026).
const EFETIVA_COLUMNS: Record<string, ContractField | 'ignore'> = { ...HOPE_COLUMNS, banco: 'lineBank', usuariodigitacaobanco: 'bankLogin' }

// Banco Valor commission report (PDF), owner request 03/11/2026. "Codigo" and "Contrato" carry the same number; the
// commission columns belong to the receipt import.
const VALOR_COLUMNS: Record<string, ContractField | 'ignore'> = {
  creditado: 'paidOn', codigo: 'ade', contrato: 'ignore', 'vlr bruto': 'requested', 'vlr liquido': 'released', 'tit.': 'term',
  '% com.': 'ignore', comissao: 'ignore', aceite: 'ignore', 'tp contrato': 'type',
}

export const CONTRACT_LAYOUTS: ContractLayout[] = [
  { key: 'nasp', label: 'NASP', bankName: 'NASP', columns: NASP_COLUMNS },
  { key: 'prosesp', label: 'PROSESP (WorkBank)', bankName: 'PROSESP', columns: PROSESP_COLUMNS, tables: PROSESP_TABLES },
  { key: 'fintech', label: 'FINTECH CORBAN', bankName: 'FINTECH CORBAN', columns: FINTECH_COLUMNS, tables: FINTECH_TABLES },
  { key: 'hope', label: 'Hope', bankName: 'Hope', columns: HOPE_COLUMNS },
  { key: 'valor', label: 'Valor Financiamento (PDF)', bankName: 'Valor Financiamento', columns: VALOR_COLUMNS, pdf: 'valor' },
  { key: 'efetivamais', label: 'Efetiva Mais', bankName: '', provider: 'Efetivamais', columns: EFETIVA_COLUMNS },
  { key: 'bevicred', label: 'Bevicred (API)', bankName: '', api: 'bevicred' },
  { key: 'valor-portal', label: 'Banco Valor (portal)', bankName: 'Valor Financiamento', api: 'valor' },
]
// The layouts a company can use: a bank layout only when the company has that bank (the import looks the bank up by
// this exact name), a promoter layout only when it has that promoter, the Bevicred layout only when it has a Bevicred
// credential. Smart's banks stay out of MAIS VALOR.
// The Valor portal layout only when the company has the bank and a portal login.
export const layoutsFor = (bankNames: string[], bevicred: boolean, providers: string[] = [], valorPortal = false) =>
  CONTRACT_LAYOUTS.filter(l => (l.api === 'bevicred' ? bevicred : l.api === 'valor' ? valorPortal && bankNames.includes(l.bankName)
    : l.provider ? resolveProvider(l.provider, providers) !== null : bankNames.includes(l.bankName)))
export const MAX_CONTRACT_LINES = 500

// Header aliases, compared after normalize(). When several columns feed one field (Telefone and Celular), the first
// non-empty value wins, in the order of this list.
const ALIASES: Record<ContractField, string[]> = {
  cpf: ['cpf', 'cpf do cliente', 'cpf cliente'],
  name: ['nome', 'nome do cliente', 'cliente', 'nome cliente'],
  table: ['tabela', 'nome da tabela', 'tabela comercial'],
  term: ['prazo', 'prazo (meses)', 'prazo meses', 'parcelas', 'qtd parcelas', 'quantidade de parcelas'],
  released: ['valor liberado', 'liberado', 'valor liquido', 'valor do cliente'],
  requested: ['valor solicitado', 'solicitado', 'valor bruto', 'valor do contrato', 'valor contrato', 'valor financiado'],
  installment: ['valor da parcela', 'parcela', 'valor parcela'],
  ade: ['n contrato/ade', 'no contrato/ade', 'nº contrato/ade', 'ade', 'contrato', 'n contrato', 'numero do contrato', 'numero contrato', 'n ade', 'proposta', 'n proposta'],
  type: ['tipo', 'tipo de contrato', 'operacao', 'tipo operacao', 'tipo de operacao'],
  stage: ['etapa', 'status', 'situacao', 'fase'],
  paidOn: ['pago ao cliente em', 'data pagamento', 'data de pagamento', 'pago em', 'data do pagamento', 'data da liberacao'],
  seller: ['vendedor', 'corretor', 'digitador', 'consultor', 'agente'],
  bankLogin: ['usuario no banco', 'usuario do banco', 'login no banco', 'login do banco', 'usuario banco'],
  originBank: ['banco de origem', 'banco origem'],
  originContract: ['contrato de origem', 'contrato origem'],
  outstanding: ['saldo devedor', 'saldo'],
  phone: ['celular', 'telefone', 'fone'],
  email: ['e-mail', 'email'],
  note: ['observacao', 'observacoes', 'obs'],
  agreement: ['convenio'],
  category: ['categoria', 'vinculo'],
  birthDate: ['data de nascimento', 'nascimento', 'data nascimento'],
  gender: ['sexo', 'genero'],
  maritalStatus: ['estado civil'],
  birthplace: ['naturalidade'],
  motherName: ['nome da mae', 'mae'],
  fatherName: ['nome do pai', 'pai'],
  rgNumber: ['rg', 'numero do rg'],
  rgIssuer: ['rg orgao emissor', 'orgao emissor', 'orgao expedidor'],
  rgState: ['rg uf', 'uf do rg'],
  rgIssuedOn: ['rg data expedicao', 'data de expedicao', 'data de emissao', 'rg data emissao'],
  whatsapp: ['whatsapp'],
  zip: ['cep'],
  street: ['logradouro', 'endereco', 'rua'],
  number: ['numero'],
  complement: ['complemento'],
  district: ['bairro'],
  city: ['cidade', 'municipio'],
  state: ['uf', 'estado'],
  bankCode: ['banco (codigo)', 'codigo do banco', 'cod banco'],
  bankName: ['banco', 'nome do banco'],
  branch: ['agencia'],
  account: ['conta', 'numero da conta'],
  accountDigit: ['digito conta', 'digito da conta', 'dv conta'],
  accountType: ['tipo de conta'],
  registration: ['matricula'],
  agency: ['orgao', 'secretaria'],
  lineBank: [],
}

// Contract columns: one column each, a second one is refused (two "CPF" columns cannot be guessed).
const SINGLE: ContractField[] = ['cpf', 'table', 'term', 'released', 'requested', 'installment', 'ade']

export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[*º°ª]/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim()
// Headers keep the ordinal letter: "Data 1ª parcela" is "data 1a parcela", "Nº proposta" is "n proposta".
const headerKey = (s: string) => normalize(s.replace(/ª/g, 'a').replace(/º/g, ''))

const ALIAS_INDEX = new Map<string, { field: ContractField; rank: number }>()
for (const [field, names] of Object.entries(ALIASES) as [ContractField, string[]][])
  names.forEach((n, rank) => ALIAS_INDEX.set(headerKey(n), { field, rank }))

// Columns that look like money but are not recognised: refusing beats ignoring an amount.
const MONEY_HINT = /(valor|saldo|r\$|comiss|repasse|tarifa|iof|seguro|troco)/

export type HeaderIssue = { code: 'missing_column' | 'duplicate_column' | 'unknown_money_column'; column: string }
export type Columns = Partial<Record<ContractField, number[]>>
export type HeaderMap = { columns: Columns; ignored: string[]; issues: HeaderIssue[] }

export function mapContractHeader(header: string[], layout?: ContractLayout): HeaderMap {
  const found: Partial<Record<ContractField, { i: number; rank: number }[]>> = {}
  const ignored: string[] = []
  const issues: HeaderIssue[] = []
  header.forEach((raw, i) => {
    const h = headerKey(raw)
    if (!h) return
    const own = layout?.columns?.[h]
    if (own === 'ignore') { ignored.push(raw.trim()); return }
    const hit = own ? { field: own, rank: -1 } : ALIAS_INDEX.get(h)
    if (!hit) {
      if (MONEY_HINT.test(h)) issues.push({ code: 'unknown_money_column', column: raw.trim() })
      else ignored.push(raw.trim())
      return
    }
    const list = (found[hit.field] ??= [])
    if (SINGLE.includes(hit.field) && list.length) { issues.push({ code: 'duplicate_column', column: raw.trim() }); return }
    list.push({ i, rank: hit.rank })
  })
  const columns: Columns = {}
  for (const [f, list] of Object.entries(found) as [ContractField, { i: number; rank: number }[]][])
    columns[f] = list.sort((a, b) => a.rank - b.rank || a.i - b.i).map(x => x.i)
  for (const f of layout?.pdf || layout?.api ? ['cpf', 'term'] as const : ['cpf', 'table', 'term'] as const) if (!columns[f]) issues.push({ code: 'missing_column', column: FIELD_LABEL[f] })
  if (!columns.released && !columns.requested) issues.push({ code: 'missing_column', column: 'Valor liberado ou Valor solicitado' })
  return { columns, ignored, issues }
}

export const FIELD_LABEL: Record<ContractField, string> = {
  cpf: 'CPF', name: 'Nome', table: 'Tabela', term: 'Prazo (meses)', released: 'Valor liberado', requested: 'Valor solicitado',
  installment: 'Valor da parcela', ade: 'Nº contrato/ADE', type: 'Tipo', stage: 'Etapa', paidOn: 'Pago ao cliente em',
  seller: 'Vendedor', originBank: 'Banco de origem', originContract: 'Contrato de origem', outstanding: 'Saldo devedor',
  phone: 'Telefone', email: 'E-mail', note: 'Observação', agreement: 'Convênio', category: 'Categoria',
  birthDate: 'Data de nascimento', gender: 'Sexo', maritalStatus: 'Estado civil', birthplace: 'Naturalidade', motherName: 'Nome da mãe',
  fatherName: 'Nome do pai', rgNumber: 'RG', rgIssuer: 'Órgão emissor do RG', rgState: 'UF do RG', rgIssuedOn: 'Data de expedição do RG',
  lineBank: 'Banco', bankLogin: 'Usuário no banco', whatsapp: 'WhatsApp', zip: 'CEP', street: 'Logradouro', number: 'Número', complement: 'Complemento', district: 'Bairro', city: 'Cidade',
  state: 'UF', bankCode: 'Código do banco', bankName: 'Banco', branch: 'Agência', account: 'Conta', accountDigit: 'Dígito da conta',
  accountType: 'Tipo de conta', registration: 'Matrícula', agency: 'Órgão / secretaria',
}

// Contract types by what people write; the value is contract_types.tech_key.
const TYPE_KEYS: Record<string, string> = {
  novo: 'novo', 'contrato novo': 'novo', 'margem livre': 'novo', 'emprestimo novo': 'novo',
  refin: 'refinanciamento', refinanciamento: 'refinanciamento', 'refin normal': 'refinanciamento',
  compra: 'compra_de_divida', 'compra de divida': 'compra_de_divida', 'compra normal': 'compra_de_divida', 'compra divida': 'compra_de_divida',
  portabilidade: 'portabilidade', port: 'portabilidade',
  'refin/portabilidade': 'refin_portabilidade', 'refin portabilidade': 'refin_portabilidade', 'refin de portabilidade': 'refin_portabilidade', 'refin-portabilidade': 'refin_portabilidade', 'refin - portabilidade': 'refin_portabilidade', 'refin da portabilidade': 'refin_portabilidade',
  // Hope sells refin and portability together as "COMBO" tables.
  combo: 'refin_portabilidade', 'refin + portabilidade': 'refin_portabilidade', 'portabilidade + refin': 'refin_portabilidade', 'refin + port': 'refin_portabilidade',
}
// Stages by code, name or common spelling ("credito_liberado" reads as "credito liberado"); the value is the canonical state.
const STAGE_KEYS: Record<string, string> = {
  fila: 'digitization_queue', 'fila de digitacao': 'digitization_queue', 'aguardando digitacao': 'digitization_queue', 'fila digitacao': 'digitization_queue',
  digitando: 'digitizing', 'em digitacao': 'digitizing',
  enviada: 'submitted', 'em analise': 'submitted', 'em analise no banco': 'submitted', digitada: 'submitted', digitado: 'submitted',
  pendencia: 'pending_external', pendente: 'pending_external',
  aprovada: 'approved', aprovado: 'approved',
  paga: 'paid', pago: 'paid', 'credito liberado': 'paid', liberado: 'paid', 'pago ao cliente': 'paid', concretizado: 'paid', concretizada: 'paid',
  // WorkBank (PROSESP): "CR CLIENTE" is the credit paid to the client; "ANDAMENTO" and "CONFERÊNCIA" are still in
  // analysis at the bank (owner, 13/10/2026).
  'cr cliente': 'paid', andamento: 'submitted', conferencia: 'submitted',
  // FINTECH CORBAN: "FINALIZADA / PAGA" is the contract paid to the client.
  'finalizada / paga': 'paid', 'finalizada/paga': 'paid',
  recusada: 'rejected', recusado: 'rejected', reprovada: 'rejected', reprovado: 'rejected',
  cancelada: 'cancelled', cancelado: 'cancelled',
}
const keyOf = (s: string) => normalize(s.replace(/_/g, ' '))

export type LineIssue =
  | 'cpf_required' | 'cpf_invalid' | 'table_required' | 'term_required' | 'term_invalid' | 'amount_required' | 'amount_invalid'
  | 'type_unknown' | 'stage_unknown' | 'paid_on_invalid' | 'paid_on_required'

// What the line adds to the client record. Only filled in empty fields when the client already exists.
export type ClientExtra = {
  profile: Partial<Record<'birth_date' | 'father_name' | 'mother_name' | 'rg_number' | 'rg_issuer' | 'rg_state' | 'rg_issued_on'
    | 'gender' | 'marital_status' | 'birthplace_city' | 'birthplace_state' | 'whatsapp', string>>
  address: { postal_code: string; street: string | null; number: string | null; complement: string | null; neighborhood: string | null; city: string | null; state: string | null } | null
  account: { bank_code: string; bank_name: string; branch: string; account_number: string; account_digit: string | null; account_type: string } | null
  registration: { number: string; agency: string | null } | null
}

export type ContractLine = {
  line: number
  cpf: string; name: string; table: string; term: number | null
  released: string | null; requested: string | null; installment: string | null; outstanding: string | null
  ade: string; typeKey: string | null; stage: string | null; stageRaw: string; paidOn: string | null
  seller: string; bankLogin: string; lineBank: string; originBank: string; originContract: string; phone: string; email: string; note: string
  client: ClientExtra
  issues: LineIssue[]
  warnings: string[]
}

const isoDate = (raw: string): string | null | 'invalid' => {
  const s = raw.trim()
  if (!s) return null
  let y: number, m: number, d: number
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  const iso = /^(\d{4})-(\d{2})-(\d{2})(T.*)?$/.exec(s)
  if (br) [d, m, y] = [Number(br[1]), Number(br[2]), Number(br[3])]
  else if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
  else return 'invalid'
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return 'invalid'
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const GENDER: Record<string, string> = { masculino: 'M', m: 'M', homem: 'M', feminino: 'F', f: 'F', mulher: 'F' }
const MARITAL: [RegExp, string][] = [
  [/^solteir/, 'single'], [/^casad/, 'married'], [/^uniao estavel|^companheir|^amasiad/, 'stable_union'],
  [/^divorciad/, 'divorced'], [/^separad|^desquitad/, 'separated'], [/^viuv/, 'widowed'],
]
const ACCOUNT_TYPE: [RegExp, string][] = [[/^corrente|^cc$/, 'checking'], [/^poupanca|^cp$/, 'savings'], [/^salario/, 'salary'], [/^pagamento/, 'payment']]
const UF = /^[A-Z]{2}$/

// Client fields of one row. Bad values are dropped with a warning: they never block the contract.
function clientExtra(get: (f: ContractField) => string, today: string, warnings: string[]): ClientExtra {
  const profile: ClientExtra['profile'] = {}
  const skip = (f: ContractField) => warnings.push(`${FIELD_LABEL[f]} inválido: não gravado na ficha`)
  const text = (f: ContractField, key: keyof ClientExtra['profile'], min: number, max: number, pattern?: RegExp) => {
    const v = get(f).replace(/\s+/g, ' ').trim()
    if (!v) return
    if (v.length < min || v.length > max || (pattern && !pattern.test(v))) skip(f)
    else profile[key] = v
  }
  const date = (f: ContractField, key: keyof ClientExtra['profile']) => {
    const d = isoDate(get(f))
    if (d === 'invalid' || (d && (d > today || d < '1900-01-01'))) skip(f)
    else if (d) profile[key] = d
  }
  date('birthDate', 'birth_date')
  text('motherName', 'mother_name', 3, 160)
  text('fatherName', 'father_name', 3, 160)
  text('rgNumber', 'rg_number', 3, 20, /^[0-9A-Za-z.\-/ ]+$/)
  text('rgIssuer', 'rg_issuer', 2, 20)
  const rgState = get('rgState').toUpperCase()
  if (rgState) { if (UF.test(rgState)) profile.rg_state = rgState; else skip('rgState') }
  date('rgIssuedOn', 'rg_issued_on')
  const g = normalize(get('gender'))
  if (g) { if (GENDER[g]) profile.gender = GENDER[g]; else skip('gender') }
  const ms = normalize(get('maritalStatus'))
  if (ms) { const hit = MARITAL.find(([re]) => re.test(ms)); if (hit) profile.marital_status = hit[1]; else skip('maritalStatus') }
  // "MANCIO LIMA - AC" or "RIO BRANCO-AC": city and state; "RIO BRANCO": city only.
  const bp = get('birthplace').replace(/\s+/g, ' ').trim()
  if (bp) {
    const m = /^(.*?)\s*[-/]\s*([A-Za-z]{2})$/.exec(bp)
    const city = (m ? m[1] : bp).trim()
    if (city.length >= 2 && city.length <= 120) profile.birthplace_city = city; else skip('birthplace')
    if (m) profile.birthplace_state = m[2].toUpperCase()
  }
  const wa = get('whatsapp').replace(/\D/g, '')
  if (wa) {
    const full = wa.length === 10 || wa.length === 11 ? `55${wa}` : wa
    if (/^55\d{10,11}$/.test(full)) profile.whatsapp = full; else skip('whatsapp')
  }

  let address: ClientExtra['address'] = null
  if (get('zip')) {
    const zip = normalizeCep(get('zip'))
    const state = get('state').toUpperCase()
    const cap = (f: ContractField, n: number) => get(f).replace(/\s+/g, ' ').trim().slice(0, n) || null
    if (!zip) skip('zip')
    else address = { postal_code: zip, street: cap('street', 160), number: cap('number', 20), complement: cap('complement', 80),
      neighborhood: cap('district', 120), city: cap('city', 120), state: UF.test(state) ? state : null }
  }

  let account: ClientExtra['account'] = null
  const number = get('account').replace(/\D/g, '')
  if (number) {
    const code = get('bankCode').replace(/\D/g, '')
    const branch = get('branch').replace(/[^0-9Xx-]/g, '')
    const at = normalize(get('accountType'))
    if (!code || code.length > 3 || !branch) warnings.push('Conta bancária incompleta: não gravada na ficha')
    else account = {
      bank_code: code.padStart(3, '0'), bank_name: get('bankName').slice(0, 120) || code.padStart(3, '0'), branch, account_number: number,
      account_digit: get('accountDigit').replace(/[^0-9Xx]/g, '').toUpperCase() || null,
      account_type: ACCOUNT_TYPE.find(([re]) => re.test(at))?.[1] ?? 'checking',
    }
  }

  const reg = get('registration').replace(/\s+/g, ' ').trim()
  const registration = reg ? { number: reg.slice(0, 40), agency: get('agency').replace(/\s+/g, ' ').trim().slice(0, 160) || null } : null
  return { profile, address, account, registration }
}

// One spreadsheet row into a contract line. `today` (yyyy-mm-dd, Brasília) bounds "Pago ao cliente em".
export function parseContractLine(row: string[], columns: Columns, line: number, today: string): ContractLine {
  const get = (f: ContractField) => {
    for (const i of columns[f] ?? []) { const v = String(row[i] ?? '').trim(); if (v) return v }
    return ''
  }
  const issues: LineIssue[] = []
  const warnings: string[] = []
  const money = (f: ContractField) => {
    const v = parseMoneyInput(get(f))
    if (v === 'invalid') { issues.push('amount_invalid'); return null }
    return v
  }
  // Excel drops leading zeros of a CPF typed as a number: 1234567890 is 01234567890.
  const cpfDigits = get('cpf').replace(/\D/g, '')
  const cpf = cpfDigits && cpfDigits.length < 11 ? cpfDigits.padStart(11, '0') : cpfDigits
  if (!cpf) issues.push('cpf_required')
  else if (!isValidCpf(cpf)) issues.push('cpf_invalid')
  const table = get('table')
  if (!table) issues.push('table_required')
  const termText = get('term').replace(/\s*(meses|x)$/i, '')
  let term: number | null = null
  if (!termText) issues.push('term_required')
  else if (!/^\d{1,3}$/.test(termText) || Number(termText) < 1 || Number(termText) > 420) issues.push('term_invalid')
  else term = Number(termText)
  const released = money('released')
  const requested = money('requested')
  // A zero installment is "not informed" (the Hope report sends 0), never a R$ 0,00 installment.
  const installmentRaw = money('installment')
  const installment = installmentRaw === '0.00' ? null : installmentRaw
  // Saldo devedor: the first non-zero of its columns ("Saldo por dentro" for a refin, "Quitação externa" for a purchase).
  let outstanding: string | null = null
  for (const i of columns.outstanding ?? []) {
    const v = parseMoneyInput(String(row[i] ?? '').trim())
    if (v === 'invalid') { issues.push('amount_invalid'); break }
    if (v && v !== '0.00') { outstanding = v; break }
  }
  if (!released && !requested && !issues.includes('amount_invalid')) issues.push('amount_required')
  const typeText = keyOf(get('type'))
  const typeKey = typeText ? TYPE_KEYS[typeText] ?? null : null
  if (typeText && !typeKey) issues.push('type_unknown')
  const stageText = keyOf(get('stage'))
  const stage = stageText ? STAGE_KEYS[stageText] ?? null : null
  if (stageText && !stage) issues.push('stage_unknown')
  const paid = isoDate(get('paidOn'))
  // A paid date belongs to a paid contract: a report that dates every status (BuscaContrato) does not date the others.
  const paidOn = paid === 'invalid' || (stage && stage !== 'paid') ? null : paid
  if (paid === 'invalid' || (paidOn && paidOn > today)) issues.push('paid_on_invalid')
  if (stage === 'paid' && !paidOn && paid !== 'invalid') issues.push('paid_on_required')
  const email = get('email').toLowerCase()
  const validEmail = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  if (!validEmail) warnings.push('E-mail inválido: não gravado na ficha')
  return {
    line, cpf, name: get('name'), table, term, released, requested, installment, outstanding,
    ade: get('ade'), typeKey, stage, stageRaw: get('stage'), paidOn, seller: get('seller'), bankLogin: get('bankLogin'), lineBank: get('lineBank'), originBank: get('originBank'), originContract: get('originContract'),
    phone: get('phone'), email: validEmail ? email : '', note: get('note').slice(0, 500),
    client: clientExtra(get, today, warnings), issues, warnings,
  }
}

// The whole sheet, blank lines skipped. The header is the first row with a CPF column among the first five (a report
// title may sit above it); without one, the first row, so its missing columns are reported.
export function parseContractSheet(rows: string[][], today: string, layout?: ContractLayout) {
  const found = rows.slice(0, 5).findIndex(r => mapContractHeader(r, layout).columns.cpf)
  const at = found < 0 ? 0 : found
  const header = rows[at] ?? []
  const body = rows.slice(at + 1)
  const map = mapContractHeader(header, layout)
  if (map.issues.length) return { map, lines: [] as ContractLine[], tooMany: false }
  const tooMany = body.length > MAX_CONTRACT_LINES
  const lines = body.slice(0, MAX_CONTRACT_LINES).map((r, i) => {
    const line = parseContractLine(r, map.columns, at + i + 2, today)
    // A PDF layout names no table, and a webservice line may not: the owner picks it on the line.
    if (layout?.pdf || layout?.api) return { ...line, issues: line.issues.filter(x => x !== 'table_required') }
    const table = layout?.tables?.[normalize(line.table)]
    return table ? { ...line, table } : line
  })
  return { map, lines, tooMany }
}

// Match the sheet's "Tabela" against the bank's table names ("NASP - Gov. Acre - Temporário (4 a 7 meses)" for
// "Temporário (4 a 7 meses)"). Ambiguous matches are refused.
// The promoter name of the company's Bevicred tables: a contract fetched from Bevicred is matched only against the
// tables of this promoter.
export const BEVICRED_PROVIDER = 'Bevicred'

// Which of the company's tables a layout may offer or pick (owner, 03/12/2026): a bank's own layout takes that bank's
// tables; a promoter layout (Efetiva Mais) and the Bevicred search take the tables of the line's banks under that
// promoter only, since the same bank under another promoter has its own commission (and often the same bank code).
export function tableFitsLayout(layout: Pick<ContractLayout, 'api' | 'provider'>, row: { bank_id: string; provider_name: string | null },
  bankIds: Set<string>, layoutBankId: string, providerName?: string): boolean {
  const provider = layout.api === 'bevicred' ? BEVICRED_PROVIDER : layout.api ? undefined : providerName ?? layout.provider
  if (!provider) return row.bank_id === layoutBankId
  return bankIds.has(row.bank_id) && normalize(row.provider_name ?? '') === normalize(provider)
}

export function matchTable<T extends { name: string }>(sheetName: string, tables: T[]): T | 'none' | 'ambiguous' {
  const want = normalize(sheetName)
  // Tiers, first hit wins: the full name; the last " - " part of the name ("Temporário (4 a 7 meses)" is the Governo do
  // Acre table, not "Prefeitura Temporário (4 a 7 meses)"); any name ending with it.
  const tiers: ((n: string) => boolean)[] = [
    n => n === want,
    n => n.split(' - ').at(-1) === want,
    n => n.endsWith(` ${want}`) || n.endsWith(`-${want}`),
  ]
  for (const hit of tiers) {
    const found = tables.filter(t => hit(normalize(t.name)))
    if (found.length === 1) return found[0]
    if (found.length > 1) return 'ambiguous'
  }
  return 'none'
}

// A promoter's table name starts with the bank's table code ("761118 GOV ACRE ESPECIAL DIG - AOL"): when the name does
// not match, the one table whose name starts with the same code.
export function matchTableByCode<T extends { name: string }>(sheetName: string, tables: T[]): T | 'none' | 'ambiguous' {
  const codeOf = (s: string) => s.trim().match(/^(\d{5,})\b/)?.[1]
  const code = codeOf(sheetName)
  if (!code) return 'none'
  const found = tables.filter(t => codeOf(t.name) === code)
  return found.length === 1 ? found[0] : found.length > 1 ? 'ambiguous' : 'none'
}
