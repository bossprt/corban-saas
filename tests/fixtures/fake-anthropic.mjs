// Fake Anthropic Messages API for local tests of the AI assistant (ADR-0074). Never used in production
// (ANTHROPIC_BASE_URL_DEV is ignored when NODE_ENV=production).
//   node tests/fixtures/fake-anthropic.mjs <port> <payload-log-file>
// First call of a question: asks for one tool chosen by keywords. After a tool result: answers with a short text that
// quotes the tool result, so the screen shows real data from the local database.
import { createServer } from 'node:http'
import { appendFileSync, writeFileSync } from 'node:fs'

const port = Number(process.argv[2] || 4799)
const log = process.argv[3]
if (log) writeFileSync(log, '')

function pickTool(text) {
  const t = text.toLowerCase()
  if (t.includes('comiss')) return ['minha_comissao', {}]
  if (t.includes('receber')) return ['a_receber_dos_bancos', {}]
  if (t.includes('parad')) return ['contratos_parados', { dias_minimos: 5 }]
  return ['buscar_contratos', t.includes('pago') ? { situacao: 'paid' } : {}]
}

createServer((req, res) => {
  let body = ''
  req.on('data', c => { body += c })
  req.on('end', () => {
    const json = body ? JSON.parse(body) : {}
    if (log) appendFileSync(log, JSON.stringify({ path: req.url, messages: json.messages }) + '\n')
    res.setHeader('content-type', 'application/json')
    if (req.url.startsWith('/v1/messages/count_tokens')) return res.end(JSON.stringify({ input_tokens: 1200 + body.length / 4 }))
    const last = json.messages[json.messages.length - 1]
    const usage = { input_tokens: 300, output_tokens: 80, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 }
    if (Array.isArray(last.content) && last.content[0]?.type === 'tool_result') {
      const data = String(last.content[0].content).slice(0, 400)
      return res.end(JSON.stringify({ id: 'msg_fake2', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: `Resposta de teste (IA falsa). Dados recebidos: ${data}` }], usage }))
    }
    const text = typeof last.content === 'string' ? last.content : ''
    const [name, input] = pickTool(text)
    res.end(JSON.stringify({ id: 'msg_fake1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'tool_use', stop_sequence: null,
      content: [{ type: 'tool_use', id: 'toolu_fake1', name, input }], usage }))
  })
}).listen(port, '127.0.0.1', () => console.log(`fake anthropic on ${port}`))
