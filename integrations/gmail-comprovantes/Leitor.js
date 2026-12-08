// Reads the receipt of a Pix sent from the bank e-mail. Pure functions: no Google service is used here, so the same file
// runs in Apps Script and in the tests.

// A name without CPF (MEI legal names carry the owner's CPF): same rule as private.fin_clean_name in the database.
function cleanName(s) {
  return String(s)
    .replace(/(?<![0-9*])[0-9*]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9*]{2}(?![0-9*])/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[ -]+|[ -]+$/g, '')
}

// How names are compared: same as private.fin_norm_name in the database.
function normName(s) {
  return cleanName(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
}

// The words of an e-mail written as a page: what is not shown goes away, a line or cell break becomes a space.
function htmlToText(html) {
  const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  const MARKS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327' }
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:br|p|div|tr|td|th|table|tbody|li|ul|ol|h[1-6])\b[^>]*>/gi, ' ')
    .replace(/<[a-z\/!][^>]*>/gi, '')
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, name) => {
      if (name[0] === '#') {
        const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole
      }
      const accented = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(name)
      if (accented) return (accented[1] + MARKS[accented[2].toLowerCase()]).normalize('NFC')
      return NAMED[name.toLowerCase()] || whole
    })
}

// The text of the e-mail in one line, without the invisible characters a page may carry.
function oneLine(body) {
  return String(body).replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').replace(/\s+/g, ' ')
}

// The only wording known: "Pix enviado no valor de R$ X, para NAME, CNPJ|CPF NUMBER, em DD/MM/AAAA". Anything else, or a
// text with two of these, is not read.
function parseProof(body) {
  const text = oneLine(body)
  const found = Array.from(text.matchAll(/Pix enviado no valor de R\$ ?(\d{1,3}(?:\.\d{3})*|\d+),(\d{2}), para (.{1,200}?), (?:CNPJ|CPF)(?:\/(?:CNPJ|CPF))?:? ?([0-9Xx*•./ -]{6,20}?), em (\d{2})\/(\d{2})\/(\d{4})(?!\d)/g))
  if (found.length !== 1) return null
  // Whoever sends a Pix writes free text, which the bank may repeat in the e-mail about a Pix received. So the sentence
  // only counts when it opens the subject matter: no value and no other kind of operation before it.
  const before = text.slice(0, found[0].index)
  if (/R\$/.test(before) || /receb|agend|devol|estorn|cancel/i.test(before)) return null
  if (/Pix (?:recebido|agendado|devolvido|estornado|cancelado)|recebeu um Pix/i.test(text)) return null
  const [, whole, cents, name, document, day, month, year] = found[0]
  const amount = `${whole.replace(/\./g, '')}.${cents}`
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const payee = cleanName(name)
  if (!/[1-9]/.test(amount) || date.getUTCDate() !== Number(day) || date.getUTCMonth() !== Number(month) - 1) return null
  if (payee.length > 120 || normName(payee).length < 2) return null
  return { kind: 'sent', amount, payee, cnpj: onlyCnpj(document), paid_on: `${year}-${month}-${day}` }
}

// The bank's e-mail about a Pix received has the same sender and subject. Gives who sent it, so that the program can set
// it aside. Only when its first value is the one of that sentence, and never when it speaks of a return or the sender
// cannot be read: those must reach the owner.
function parseReceived(body) {
  const text = oneLine(body)
  const value = text.indexOf('R$')
  if (value < 0 || !text.slice(0, value).endsWith('Sua empresa recebeu um Pix no valor de ') || /devol|estorn/i.test(text)) return null
  const found = /^R\$ ?[\d.]+,\d{2}, de (.{1,200}?), (?:CNPJ|CPF)(?:\/(?:CNPJ|CPF))?:? ?([0-9Xx*•./ -]{6,20}?), em \d{2}\/\d{2}\/\d{4}(?!\d)/.exec(text.slice(value))
  if (!found) return null
  const payee = cleanName(found[1])
  return normName(payee).length < 2 ? null : { payee, cnpj: onlyCnpj(found[2]) }
}

// Only a full CNPJ is kept; a CPF (masked or not) is dropped here and never leaves.
function onlyCnpj(document) {
  const digits = document.replace(/[./ -]/g, '')
  return /^\d{14}$/.test(digits) ? digits : null
}

// True when Google itself checked the bank's signature. Only the first "Authentication-Results" written by Google counts:
// Gmail puts its own above anything the sender put in the message.
function isAuthenticC6(rawMessage) {
  const headers = String(rawMessage).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)
  for (const line of headers) {
    const header = /^Authentication-Results:(.*)$/i.exec(line)
    if (!header) continue
    // Quoted text and comments are free text from the sender's side: they cannot be read as results.
    const parts = header[1].replace(/"(?:[^"\\]|\\.)*"/g, ' ').replace(/\([^()]*\)/g, ' ').split(';')
    if (parts[0].trim().split(/\s+/)[0].toLowerCase() !== 'mx.google.com') continue
    return parts.slice(1).some(p => /^\s*dkim=pass\b/i.test(p) && /\sheader\.(?:i=[^\s@]*@|d=)(?:[a-z0-9-]+\.)*c6bank\.com\.br(?=\s|$)/i.test(p))
  }
  return false
}

// Only receivers registered in the system leave Gmail. The system gives fingerprints, never names.
function isRegistered(proof, fingerprints, sha256Hex) {
  return fingerprints.has(sha256Hex(`name:${normName(proof.payee)}`)) || (!!proof.cnpj && fingerprints.has(sha256Hex(`cnpj:${proof.cnpj}`)))
}

if (typeof module !== 'undefined') module.exports = { cleanName, normName, htmlToText, parseProof, parseReceived, isAuthenticC6, isRegistered }
