// The Apps Script program with fake Google services. All names, numbers and keys here are invented.
const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')

const source = ['Leitor.js', 'Code.js'].map(f => ({ f, code: () => readFileSync(join(__dirname, '..', f), 'utf8') }))
const DAY = 86_400_000
const KEY = 'ck_live_chave_inventada_para_o_teste'
const sha = s => createHash('sha256').update(s, 'utf8').digest('hex')
const subject = 'Confira os detalhes da transação.'
const sent = (value, name, doc = 'CNPJ 12.345.678/0001-90') => `Pix enviado no valor de R$ ${value}, para ${name}, ${doc}, em 03/12/2026.`

// A message as the Gmail API gives it (format "full"): headers as a list, bodies as signed bytes.
const bytes = text => Array.from(new Int8Array(Buffer.from(text, 'utf8')))
let nextId = 0
function mail(body, { from = 'C6 Bank <no-reply@c6bank.com.br>', title = subject, age = 1, dkim = 'pass', trash = false, html = false } = {}) {
  const id = `id${++nextId}`
  const type = html ? 'text/html' : 'text/plain'
  const resource = {
    id,
    internalDate: String(Date.now() - age * DAY),
    labelIds: trash ? ['TRASH'] : ['INBOX'],
    payload: {
      mimeType: 'multipart/alternative',
      headers: [
        { name: 'Authentication-Results', value: `mx.google.com; dkim=${dkim} header.i=@c6bank.com.br` },
        { name: 'From', value: from },
        { name: 'Subject', value: title },
      ],
      body: { size: 0 },
      parts: [{ mimeType: type, headers: [{ name: 'Content-Type', value: `${type}; charset="UTF-8"` }], body: { data: bytes(body) } }],
    },
  }
  return { getId: () => id, resource }
}

// postCode is read at each call, so a test can bring the system back up between runs.
function program(messages, options = {}) {
  const { mode = 'rehearsal', names = ['EMPRESA EXEMPLO'], getCode = 200, status = () => 'received', props, getText, askFrom = null } = options
  const store = new Map(Object.entries(props ?? { CORBAN_URL: 'https://corban.exemplo.test/', CORBAN_KEY: KEY }))
  const world = { calls: [], logs: [], searches: [], reads: [], triggers: [{ handler: 'rodar' }, { handler: 'outra' }], store }
  const reply = (code, data) => ({ getResponseCode: () => code, getContentText: () => (typeof data === 'string' ? data : JSON.stringify(data)) })
  const context = vm.createContext({
    console: { log: line => world.logs.push(String(line)) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => store.get(k) ?? null,
        setProperty: (k, v) => store.set(k, String(v)),
        deleteProperty: k => store.delete(k),
        getProperties: () => Object.fromEntries(store),
      }),
    },
    // Only reading exists here: anything else the program tried would fail.
    Gmail: {
      Users: {
        Messages: {
          list: (user, { q, maxResults, pageToken }) => {
            assert.equal(user, 'me')
            world.searches.push(q)
            const found = messages.filter(m => !m.resource.labelIds.includes('TRASH'))
            const start = Number(pageToken ?? 0)
            const next = start + maxResults < found.length ? { nextPageToken: String(start + maxResults) } : {}
            return found.length ? { messages: found.slice(start, start + maxResults).map(m => ({ id: m.getId() })), ...next } : {}
          },
          get: (user, id, { format }) => {
            assert.deepEqual([user, format], ['me', 'full'])
            world.reads.push(id)
            return messages.find(m => m.getId() === id).resource
          },
        },
      },
    },
    UrlFetchApp: {
      fetch: (url, request) => {
        world.calls.push({ url, ...request })
        if (request.method === 'get') return reply(getCode, getText ?? (getCode === 200 ? { mode, fingerprints: names.map(n => sha(`name:${n}`)), ask_from: askFrom } : { error: 'invalid_api_key' }))
        const { proofs } = JSON.parse(request.payload)
        const postCode = options.postCode ?? 200
        return reply(postCode, postCode === 200 ? { mode, results: proofs.map(p => ({ message_id: p.message_id, status: status(p) })) } : { error: 'unavailable' })
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      // Apps Script gives signed bytes.
      computeDigest: (algorithm, value, charset) => Array.from(new Int8Array(createHash(algorithm).update(value, charset).digest())),
      formatDate: date => date.toISOString().slice(0, 16),
      newBlob: data => ({ getDataAsString: charset => new TextDecoder(charset || 'utf-8').decode(Int8Array.from(data)) }),
      base64Decode: text => Array.from(new Int8Array(Buffer.from(text, 'base64'))),
      base64DecodeWebSafe: text => Array.from(new Int8Array(Buffer.from(text, 'base64url'))),
    },
    ScriptApp: {
      getProjectTriggers: () => world.triggers.map(t => ({ ...t, getHandlerFunction: () => t.handler, ref: t })),
      deleteTrigger: trigger => world.triggers.splice(world.triggers.indexOf(trigger.ref), 1),
      newTrigger: handler => {
        const made = { handler }
        const builder = {
          timeBased: () => builder,
          everyDays: n => ((made.every = n), builder),
          atHour: h => ((made.hour = h), builder),
          inTimezone: z => ((made.zone = z), builder),
          create: () => world.triggers.push(made),
        }
        return builder
      },
    },
  })
  for (const { f, code } of source) vm.runInContext(code(), context, { filename: f })
  world.run = name => vm.runInContext(`${name}()`, context)
  world.posted = () => world.calls.filter(c => c.method === 'post').flatMap(c => JSON.parse(c.payload).proofs)
  world.reset = () => (world.calls.length = 0)
  return world
}

test('sends only registered receivers, with no CPF, and the key in the header', () => {
  const a = mail(sent('1.234,56', 'Empresa Exemplo'))
  const other = mail(sent('10,00', 'Mercado do Bairro'))
  const person = mail(sent('50,00', 'Fulano de Tal 12345678901', 'CPF ***.456.789-**'))
  const w = program([a, other, person], { names: ['EMPRESA EXEMPLO', 'FULANO DE TAL'] })
  w.run('rodar')
  assert.deepEqual(w.posted(), [
    { message_id: a.getId(), kind: 'sent', payee_name: 'Empresa Exemplo', cnpj: '12345678000190', amount: '1234.56', paid_on: '2026-12-03', received_at: w.posted()[0].received_at, seen: false },
    { message_id: person.getId(), kind: 'sent', payee_name: 'Fulano de Tal', amount: '50.00', paid_on: '2026-12-03', received_at: w.posted()[1].received_at, seen: false },
  ])
  assert.match(w.posted()[0].received_at, /^\d{4}-\d{2}-\d{2}T.*Z$/)
  const everything = JSON.stringify(w.calls)
  assert.doesNotMatch(everything, /Mercado|456\.789|12345678901/)
  assert.deepEqual(w.calls.map(c => c.url), ['https://corban.exemplo.test/api/v1/payment-proofs/receivers', 'https://corban.exemplo.test/api/v1/payment-proofs'])
  for (const call of w.calls) {
    assert.equal(call.headers.Authorization, `Bearer ${KEY}`)
    assert.equal(call.followRedirects, false)
    assert.equal(call.muteHttpExceptions, true)
  }
  assert.equal(w.calls[1].contentType, 'application/json')
  assert.match(w.searches[0], /label:Comprovantes .*from:no-reply@c6bank\.com\.br .*newer_than:14d/)
})

test('sends the whole window every run and marks what was already reported', () => {
  const w = program([mail(sent('1,00', 'Empresa Exemplo'))])
  w.run('rodar')
  w.reset()
  w.run('rodar')
  assert.deepEqual(w.posted().map(p => p.seen), [true])
})

test('nothing registered or nothing to send: no receipt call', () => {
  const w = program([mail(sent('1,00', 'Outro Nome'))])
  w.run('rodar')
  assert.equal(w.calls.length, 1)
})

test('a refusal or failure stops the run out loud, and the receipt goes again as new', () => {
  const options = { postCode: 500 }
  const w = program([mail(sent('1,00', 'Empresa Exemplo'))], options)
  assert.throws(() => w.run('rodar'), /500/)
  options.postCode = 200
  w.reset()
  w.run('rodar')
  assert.deepEqual(w.posted().map(p => p.seen), [false])
})

test('says in Portuguese why the system refused, without showing the key', () => {
  for (const [code, words] of [[401, /chave/], [402, /mensalidade/], [403, /módulo/], [409, /Recebedores do Pix/], [429, /tentativas/], [301, /endereço/]]) {
    const w = program([mail(sent('1,00', 'Empresa Exemplo'))], { getCode: code })
    assert.throws(() => w.run('rodar'), e => words.test(e.message) && e.message.includes(String(code)) && !e.message.includes(KEY))
    assert.equal(w.calls.length, 1)
  }
  assert.throws(() => program([], { mode: null }).run('rodar'), /configurar/)
  assert.throws(() => program([], { getText: '<html>' }).run('rodar'), /não é do Corban/)
})

test('without a proper address and key nothing is called', () => {
  for (const props of [{}, { CORBAN_URL: 'http://corban.exemplo.test', CORBAN_KEY: KEY }, { CORBAN_URL: 'https://corban.exemplo.test/app', CORBAN_KEY: KEY }, { CORBAN_URL: 'https://corban.exemplo.test', CORBAN_KEY: 'abc' }]) {
    const w = program([mail(sent('1,00', 'Empresa Exemplo'))], { props })
    assert.throws(() => w.run('rodar'), /CORBAN_/)
    assert.equal(w.calls.length, 0)
  }
})

test('an e-mail it cannot read: the others are sent, it warns once, the next run is quiet', () => {
  const w = program([mail('Pix agendado no valor de R$ 9,00.'), mail(sent('1,00', 'Empresa Exemplo'))])
  assert.throws(() => w.run('rodar'), /1 e-mail.*não conhece/s)
  assert.equal(w.posted().length, 1)
  w.reset()
  w.run('rodar')
  assert.equal(w.posted().length, 1)
})

const got = (value, name = 'CLIENTE QUALQUER') => `Sua empresa recebeu um Pix no valor de R$ ${value}, de ${name}, CNPJ 98.765.432/0001-10, em 03/12/2026.`

test('money coming in from a registered receiver is warned once: it may be a return', () => {
  const w = program([mail(got('9,00', 'Empresa Exemplo')), mail(sent('1,00', 'Empresa Exemplo'))])
  assert.throws(() => w.run('rodar'), e => /recebedor cadastrado/.test(e.message) && /devolução/.test(e.message) && !/dê a baixa/.test(e.message))
  assert.equal(w.posted().length, 1)
  assert.doesNotMatch(JSON.stringify(w.calls), /9\.00/)
  w.run('rodar')
})

test('a Pix received is set aside without a warning, unless the bank did not sign it', () => {
  const w = program([mail(got('9,00')), mail(sent('1,00', 'Empresa Exemplo'))])
  w.run('rodar')
  assert.equal(w.posted().length, 1)
  assert.deepEqual([...w.store.keys()].filter(k => k.startsWith('erro:')), [])
  // Only received e-mails: nothing to send, and the bank was heard, so no silence warning either.
  const only = program([mail(got('9,00'))])
  only.run('rodar')
  assert.equal(only.posted().length, 0)
  assert.throws(() => program([mail(got('9,00'), { dkim: 'fail' })]).run('rodar'), /assinatura do banco/)
})

test('an e-mail without the bank signature is never sent, and is warned once', () => {
  const w = program([mail(sent('1,00', 'Empresa Exemplo'), { dkim: 'fail' })])
  assert.throws(() => w.run('rodar'), /assinatura do banco/)
  assert.equal(w.posted().length, 0)
  w.run('rodar')
})

test('a receipt the system calls invalid is warned once', () => {
  const w = program([mail(sent('1,00', 'Empresa Exemplo'))], { status: () => 'invalid' })
  assert.throws(() => w.run('rodar'), /não aceitou/)
  w.run('rodar')
})

// A message of no interest, so that a run with nothing to send is not a silent week.
const usual = () => mail(sent('1,00', 'Nome Sem Cadastro'))

test('other senders, old and deleted messages are not even read', () => {
  const body = sent('1,00', 'Empresa Exemplo')
  const w = program([
    usual(),
    mail(body, { from: 'Alguém <alguem@exemplo.test>' }),
    mail(body, { from: '"no-reply@c6bank.com.br" <golpe@exemplo.test>' }),
    mail(body, { from: 'x@c6bank.com.br.exemplo.test' }),
    mail(body, { age: 20 }),
    mail(body, { trash: true }),
  ])
  w.run('rodar')
  assert.equal(w.posted().length, 0)
})

test('a bank e-mail with another sender or subject is not sent, and is warned once', () => {
  const body = sent('1,00', 'Empresa Exemplo')
  const w = program([mail(body, { title: 'Pix devolvido' }), mail(body, { from: 'C6 <avisos@mail.c6bank.com.br>' }), mail(body)])
  assert.throws(() => w.run('rodar'), /2 e-mail.*remetente ou assunto/s)
  assert.equal(w.posted().length, 1)
  assert.ok(w.searches.some(q => q === 'label:Comprovantes newer_than:14d'))
  w.run('rodar')
})

test('a week without any bank e-mail is warned, once a week', () => {
  for (const messages of [[], [mail(sent('1,00', 'Empresa Exemplo'), { age: 9 })]]) {
    const w = program(messages)
    assert.throws(() => w.run('rodar'), /7 dias.*parada/s)
    w.run('rodar')
    w.store.set('erro:silencio', String(Date.now() - 8 * DAY))
    assert.throws(() => w.run('rodar'), /7 dias/)
  }
  // When the e-mails come back, the next silence is warned again.
  const w = program([usual()], { props: { CORBAN_URL: 'https://corban.exemplo.test', CORBAN_KEY: KEY, 'erro:silencio': String(Date.now()) } })
  w.run('rodar')
  assert.equal(w.store.has('erro:silencio'), false)
})

test('more than 50 receipts go in more than one call', () => {
  const w = program(Array.from({ length: 120 }, (_, i) => mail(sent(`${i + 1},00`, 'Empresa Exemplo'))))
  w.run('rodar')
  assert.deepEqual(w.calls.filter(c => c.method === 'post').map(c => JSON.parse(c.payload).proofs.length), [50, 50, 20])
})

test('forgets marks older than 30 days and keeps the settings', () => {
  const old = String(Date.now() - 31 * DAY)
  const w = program([usual()], { props: { CORBAN_URL: 'https://corban.exemplo.test', CORBAN_KEY: KEY, 'visto:a': old, 'erro:b': old, 'visto:c': String(Date.now()) } })
  w.run('rodar')
  assert.deepEqual([...w.store.keys()].sort(), ['CORBAN_KEY', 'CORBAN_URL', 'visto:c'])
})

test('listarRecebedores sends nothing and shows who was paid and which wordings it cannot read', () => {
  const w = program([
    mail(sent('1,00', 'Empresa Exemplo'), { age: 40 }),
    mail(sent('2,00', 'EMPRESA EXEMPLO'), { age: 2 }),
    mail(sent('3,00', 'Fulano de Tal 12345678901', 'CPF ***.456.789-**')),
    mail('Pix recebido no valor de R$ 7,00, de Beltrano.'),
    mail('Pix de Beltrano chegou.'),
    mail(got('7,77')),
  ], { props: {} })
  w.run('listarRecebedores')
  const log = w.logs.join('\n')
  assert.equal(w.calls.length, 0)
  assert.match(w.searches[0], /newer_than:60d/)
  assert.equal(log.match(/empresa exemplo/gi).length, 1)
  assert.match(log, /Empresa Exemplo — CNPJ 12345678000190/i)
  assert.match(log, /Fulano de Tal — pessoa/)
  assert.match(log, /1 × texto que o programa não conhece: Pix recebido$/m)
  assert.doesNotMatch(log, /456\.789|\*\*\*|12345678901|Beltrano|7,00|7,77|Pix no\b/)
})

test('criarGatilho leaves exactly three runs a day', () => {
  const w = program([])
  w.run('criarGatilho')
  w.run('criarGatilho')
  assert.deepEqual(w.triggers.map(t => [t.handler, t.hour]), [['outra', undefined], ['rodar', 9], ['rodar', 14], ['rodar', 20]])
  assert.equal(w.triggers[1].zone, 'America/Sao_Paulo')
})

test('with the questions on, a receiver not registered goes too, from that day on only', () => {
  const unknown = mail(sent('120,00', 'Maria Exemplo 12345678901', 'CPF ***.456.789-**'))
  const messages = [unknown, mail(sent('1,00', 'Empresa Exemplo'))]
  const off = program(messages)
  off.run('rodar')
  assert.deepEqual(off.posted().map(p => p.payee_name), ['Empresa Exemplo'])
  const later = program(messages, { askFrom: '2026-12-04' })
  later.run('rodar')
  assert.deepEqual(later.posted().map(p => p.payee_name), ['Empresa Exemplo'])
  const on = program(messages, { askFrom: '2026-12-03' })
  on.run('rodar')
  assert.deepEqual(on.posted().map(p => p.payee_name), ['Maria Exemplo', 'Empresa Exemplo'])
  assert.equal(on.posted()[0].cnpj, undefined)
  assert.doesNotMatch(JSON.stringify(on.calls), /456\.789|\*\*\*|12345678901/)
})

test('an e-mail written only as a page is read the same way', () => {
  const page = '<html><head><style>p { color: red }</style></head><body><p>Ol&aacute;!</p><table><tr><td>Pix enviado no valor de <b>R$&nbsp;1.234,56</b>, para ' +
    '<strong>Jo&atilde;o &amp; Cia</strong>, CNPJ 12.345.678/0001-90, em 03/12/2026.</td></tr></table><!-- Pix recebido --></body></html>'
  const w = program([mail(page, { html: true })], { names: ['JOAO CIA'] })
  w.run('rodar')
  assert.deepEqual(w.posted().map(p => [p.payee_name, p.amount]), [['João & Cia', '1234.56']])
})

test('an encoded subject is the same subject', () => {
  const encoded = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`
  const quoted = '=?utf-8?Q?Confira_os_detalhes_da_transa=C3=A7=C3=A3o.?='
  const w = program([mail(sent('1,00', 'Empresa Exemplo'), { title: encoded }), mail(sent('2,00', 'Empresa Exemplo'), { title: quoted })])
  w.run('rodar')
  assert.equal(w.posted().length, 2)
})

test('a message is opened once per run', () => {
  const w = program([mail(sent('1,00', 'Empresa Exemplo')), mail(sent('2,00', 'Empresa Exemplo'))])
  w.run('rodar')
  assert.equal(w.reads.length, 2)
})

test('Google is asked for permission to read the e-mail, never to change it', () => {
  const manifest = JSON.parse(readFileSync(join(__dirname, '..', 'appsscript.json'), 'utf8'))
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.scriptapp',
  ])
  assert.deepEqual(manifest.dependencies.enabledAdvancedServices, [{ userSymbol: 'Gmail', serviceId: 'gmail', version: 'v1' }])
  assert.doesNotMatch(readFileSync(join(__dirname, '..', 'Code.js'), 'utf8'), /GmailApp|Messages\.(?:send|trash|delete|modify|batch|insert|import)/)
})
