// All names, numbers and e-mail headers here are invented.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { normName, parseProof, parseReceived, isAuthenticC6, isRegistered } = require('../Leitor.js')

const sha = s => createHash('sha256').update(s, 'utf8').digest('hex')
const body = 'Pix enviado no valor de R$ 1.234,56, para EMPRESA EXEMPLO & CIA, LTDA, CNPJ 12.345.678/0001-90, em 03/12/2026.'
const parsed = { kind: 'sent', amount: '1234.56', payee: 'EMPRESA EXEMPLO & CIA, LTDA', cnpj: '12345678000190', paid_on: '2026-12-03' }

test('reads value with thousands separator and a name with comma and &', () => {
  assert.deepEqual(parseProof(body), parsed)
})

test('reads the sentence broken over lines, inside other text and with hard spaces', () => {
  const broken = 'Olá!\r\n\r\nPix enviado no valor de R$ 1.234,56, para EMPRESA\r\nEXEMPLO & CIA, LTDA,\r\nCNPJ 12.345.678/0001-90,\r\nem 03/12/2026.\r\n\r\nAbraços'
  assert.deepEqual(parseProof(broken), parsed)
})

test('keeps accents and a value in the millions', () => {
  const r = parseProof('Pix enviado no valor de R$ 1.000.000,00, para Comércio Exêmplo Ltda, CNPJ 12345678000190, em 29/02/2028.')
  assert.equal(r.amount, '1000000.00')
  assert.equal(r.payee, 'Comércio Exêmplo Ltda')
  assert.equal(r.paid_on, '2028-02-29')
})

test('a person is read by name only: no CPF digit leaves the reader', () => {
  const r = parseProof('Pix enviado no valor de R$ 50,00, para Fulano de Tal 12345678901, CPF ***.456.789-**, em 03/12/2026.')
  assert.deepEqual(r, { kind: 'sent', amount: '50.00', payee: 'Fulano de Tal', cnpj: null, paid_on: '2026-12-03' })
  assert.doesNotMatch(JSON.stringify(r), /456|789|12345678901/)
})

test('anything else is not read', () => {
  const no = [
    'Pix agendado no valor de R$ 10,00, para EMPRESA EXEMPLO, CNPJ 12.345.678/0001-90, em 03/12/2026.',
    'Pix recebido no valor de R$ 10,00, de EMPRESA EXEMPLO, CNPJ 12.345.678/0001-90, em 03/12/2026.',
    'Pix devolvido no valor de R$ 10,00.',
    'Sua fatura chegou.',
    '',
    'Pix enviado no valor de R$ 10,00, para EMPRESA EXEMPLO, CNPJ 12.345.678/0001-90, em 31/02/2026.',
    'Pix enviado no valor de R$ 0,00, para EMPRESA EXEMPLO, CNPJ 12.345.678/0001-90, em 03/12/2026.',
    'Pix enviado no valor de R$ 12.34,00, para EMPRESA EXEMPLO, CNPJ 12.345.678/0001-90, em 03/12/2026.',
    `${body} ${body.replace('1.234,56', '9,00')}`,
  ]
  for (const text of no) assert.equal(parseProof(text), null, text)
})

// A Pix message is free text typed by the payer: a received-Pix e-mail must never be read as a payment of ours.
test('a sentence written inside another e-mail is not read', () => {
  const no = [
    `Pix recebido no valor de R$ 0,01, de Beltrano, em 03/12/2026. Mensagem: ${body}`,
    `Você recebeu um Pix de R$ 0,01. Mensagem: ${body}`,
    `Recebimento confirmado. ${body}`,
    `Valor: R$ 0,01 Mensagem: ${body}`,
    `${body} Pix recebido`,
    `Pix agendado para amanhã. ${body}`,
    `Estorno. ${body}`,
  ]
  for (const text of no) assert.equal(parseProof(text), null, text)
  assert.deepEqual(parseProof(`Olá, Fulano. ${body} Esta é uma mensagem automática, não responda.`), parsed)
})

// The bank sends the Pix received with the same sender and subject: it is set aside, and nothing else is.
test("the bank's e-mail about a Pix received is recognised, and only that one", () => {
  const received = 'Sua empresa recebeu um Pix no valor de R$ 1.234,56, de EMPRESA EXEMPLO & CIA, LTDA, CNPJ 12.345.678/0001-90, em 03/12/2026.'
  const from = { payee: 'EMPRESA EXEMPLO & CIA, LTDA', cnpj: '12345678000190' }
  assert.deepEqual(parseReceived(`C6 Bank\n\nOlá,\n\n${received}\n\nAté mais,\n*Time C6 Empresas*\n\nCentral de Relacionamento 7h às 20h`), from)
  assert.deepEqual(parseReceived(`${received} Mensagem: ${body}`), from)
  // From a person: only the name, never the CPF.
  assert.deepEqual(parseReceived('Sua empresa recebeu um Pix no valor de R$ 5,00, de Fulano de Tal 12345678901, CPF ***.456.789-**, em 03/12/2026.'), { payee: 'Fulano de Tal', cnpj: null })
  assert.equal(parseProof(received), null)
  const no = [
    body,
    body.replace('EMPRESA', 'Sua empresa recebeu um Pix no valor de R$ 1,00'),
    `Valor: R$ 1,00. ${received}`,
    `${received} Devolução de Pix`,
    `${received} Valor estornado`,
    'Pix recebido no valor de R$ 7,00, de Beltrano.',
    'Sua empresa recebeu um Pix.',
    // Who sent it cannot be read: not set aside, so the owner is warned.
    'Sua empresa recebeu um Pix no valor de R$ 5,00.',
    '',
  ]
  for (const text of no) assert.equal(parseReceived(text), null, text)
})

// The owner installs by copy and paste: an invisible character lost on the way would change the rules.
test('the program files carry no invisible characters', () => {
  for (const file of ['Leitor.js', 'Code.js']) {
    const source = readFileSync(join(__dirname, '..', file), 'utf8')
    const hidden = Array.from(source).map(c => c.codePointAt(0)).filter(c => (c >= 0x300 && c <= 0x36f) || (c >= 0x200b && c <= 0x200d) || c === 0xfeff || c === 0xad || c === 0xa0)
    assert.deepEqual(hidden, [], file)
  }
})

const google = result =>`Authentication-Results: mx.google.com;\r\n       ${result};\r\n       spf=pass (google.com: domain designates 192.0.2.1 as permitted sender) smtp.mailfrom=no-reply@c6bank.com.br`
const raw = (...headers) => `Delivered-To: dono@exemplo.test\r\n${headers.join('\r\n')}\r\nFrom: C6 Bank <no-reply@c6bank.com.br>\r\nSubject: x\r\n\r\ncorpo`
const good = 'dkim=pass header.i=@c6bank.com.br header.s=s1 header.b=abc'

test("accepts only the bank's signature as checked by Google", () => {
  assert.equal(isAuthenticC6(raw(google(good))), true)
  assert.equal(isAuthenticC6(raw(google('dkim=pass header.d=c6bank.com.br'))), true)
  assert.equal(isAuthenticC6(raw(google('dkim=pass header.i=@mail.c6bank.com.br'))), true)
  assert.equal(isAuthenticC6(raw(google(`dkim=pass header.i=@envio.exemplo.test;\r\n       ${good}`))), true)
})

test('refuses forged, failed and look-alike signatures', () => {
  const no = [
    raw(google('dkim=fail header.i=@c6bank.com.br')),
    raw(google('dkim=pass header.i=@c6bank.com.br.evil.test')),
    raw(google('dkim=pass header.i=@evilc6bank.com.br')),
    raw(google('dkim=pass header.i=@evil.test'), google(good)), // forged one sits below Google's
    raw(`Authentication-Results: evil.test; ${good}`),
    raw(`ARC-Authentication-Results: i=1; mx.google.com; ${good}`),
    raw(google('dkim=neutral header.i=@evil.test'.concat(' (dkim=pass header.i=@c6bank.com.br)'))),
    raw('Authentication-Results: mx.google.com; spf=pass smtp.mailfrom="a;dkim=pass header.i=@c6bank.com.br "@evil.test'),
    raw() + `\r\n${google(good)}`, // in the body, not in the headers
    '',
  ]
  for (const message of no) assert.equal(isAuthenticC6(message), false, message)
})

test('compares names the way the database does', () => {
  assert.equal(normName('  Empresa Exêmplo & Cia. LTDA '), 'EMPRESA EXEMPLO CIA LTDA')
  assert.equal(normName('Ação'), 'ACAO')
  for (const cpf of ['12345678901', '123.456.789-01', '***.456.789-**']) assert.equal(normName(`Fulano de Tal ${cpf}`), 'FULANO DE TAL')
  assert.equal(normName('Loja 12345678000190'), 'LOJA 12345678000190')
})

test('only a registered receiver, by name or CNPJ, passes', () => {
  const byName = new Set([sha('name:EMPRESA EXEMPLO CIA LTDA')])
  const byCnpj = new Set([sha('cnpj:12345678000190')])
  assert.equal(isRegistered(parsed, byName, sha), true)
  assert.equal(isRegistered(parsed, byCnpj, sha), true)
  assert.equal(isRegistered({ ...parsed, cnpj: null }, byCnpj, sha), false)
  assert.equal(isRegistered(parsed, new Set([sha('name:OUTRA EMPRESA')]), sha), false)
  assert.equal(isRegistered(parsed, new Set(), sha), false)
})
