import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isStale, lastRunText, nextRunText, runCountsText, runMessage, whenText } from '../../src/lib/valor-auto-text'

test('valor auto: next run in São Paulo time (job at 00, 03, ... UTC)', () => {
  assert.equal(nextRunText(new Date('2026-12-05T18:10:00Z')), '18:00') // 15:10 SP -> 18:00
  assert.equal(nextRunText(new Date('2026-12-05T21:00:00Z')), '21:00') // 18:00 SP just ran -> 21:00
  assert.equal(nextRunText(new Date('2026-12-06T02:30:00Z')), '00:00') // 23:30 SP -> midnight
  assert.equal(nextRunText(new Date('2026-12-06T03:00:00Z')), '03:00') // 00:00 SP -> 03:00
})

test('valor auto: counts in words', () => {
  const base = { status: 'done', origin: 'auto', started_at: '', finished_at: null, message: null }
  assert.equal(runCountsText({ ...base, created_count: 1, moved_count: 0, existed_count: 0, waiting_count: 0, failed_count: 0 }), '1 contrato novo · 0 mudaram de etapa')
  assert.equal(runCountsText({ ...base, created_count: 3, moved_count: 1, existed_count: 2, waiting_count: 2, failed_count: 1 }),
    '3 contratos novos · 1 mudou de etapa · 2 já estavam no Corban · 2 esperando você · 1 não gravou')
  assert.equal(runCountsText({ ...base, created_count: 0, moved_count: 0, existed_count: 1, waiting_count: 0, failed_count: 0 }), '0 contratos novos · 0 mudaram de etapa · 1 já estava no Corban')
})

test('valor auto: when', () => {
  const now = new Date('2026-12-05T20:00:00Z')
  assert.equal(whenText('2026-12-05T18:00:00Z', now), 'hoje, 15:00')
  assert.equal(whenText('2026-12-05T02:00:00Z', now), 'ontem, 23:00')
  assert.equal(whenText('2026-12-02T12:00:00Z', now), '02/12, 09:00')
})

test('valor auto: short last run line, zeros hidden, never hides a failure', () => {
  const now = new Date('2026-12-06T03:05:00Z')
  const r = { origin: 'auto', started_at: '2026-12-06T03:00:00Z', finished_at: null, created_count: 0, moved_count: 0, existed_count: 2, waiting_count: 0, failed_count: 0, message: null }
  assert.equal(lastRunText({ ...r, status: 'done' }, '03:00', now), 'Busca na Valor: hoje, 00:00 · 2 já no Corban · próxima 03:00')
  assert.equal(lastRunText({ ...r, status: 'done', existed_count: 0 }, '03:00', now), 'Busca na Valor: hoje, 00:00 · nada novo · próxima 03:00')
  assert.equal(lastRunText({ ...r, status: 'done', created_count: 1, moved_count: 2, waiting_count: 1 }, '03:00', now),
    'Busca na Valor: hoje, 00:00 · 1 novo · 2 mudaram de etapa · 2 já no Corban · 1 esperando você · próxima 03:00')
  const failed = 'Busca na Valor: hoje, 00:00 · falhou (veja em Configuração > Banco Valor) · próxima 03:00'
  assert.equal(lastRunText({ ...r, status: 'failed', message: 'O portal da Valor recusou o e-mail ou a senha.' }, '03:00', now), failed)
  assert.equal(lastRunText({ ...r, status: 'abandoned' }, '03:00', now), failed)
})

test('valor auto: a search that stopped running says so (more than 6 hours without a run)', () => {
  const r = { status: 'done', origin: 'auto', started_at: '2026-12-10T21:00:00Z', finished_at: null, created_count: 0, moved_count: 0, existed_count: 0, waiting_count: 0, failed_count: 0, message: null }
  assert.equal(isStale(r, new Date('2026-12-11T02:59:00Z')), false) // 5h59: one run missed at most
  assert.equal(isStale(r, new Date('2026-12-11T03:01:00Z')), true)
  assert.equal(lastRunText(r, '03:00', new Date('2026-12-12T12:00:00Z')), 'Busca na Valor parada: não roda desde 10/12, 18:00. Avise o suporte.')
  assert.equal(lastRunText({ ...r, status: 'failed' }, '03:00', new Date('2026-12-12T12:00:00Z')), 'Busca na Valor parada: não roda desde 10/12, 18:00. Avise o suporte.')
})

test('valor auto: run record message keeps what the portal said; a quiet week is not a failure', () => {
  assert.equal(runMessage({}, false), 'Concluída.')
  assert.equal(runMessage({ quiet: true, error: 'O portal da Valor não trouxe contratos com número do banco nos últimos 7 dias.', notices: ['2 operação(ões) ainda sem o número do banco (código externo): entram numa próxima busca, quando o portal sincronizar.'] }, false),
    'Nada novo no portal. 2 operação(ões) ainda sem o número do banco (código externo): entram numa próxima busca, quando o portal sincronizar.')
  assert.equal(runMessage({ notices: ['Foram lidas só as 500 mais recentes.'] }, false), 'Concluída. Foram lidas só as 500 mais recentes.')
  assert.equal(runMessage({ error: 'O portal da Valor recusou o e-mail ou a senha.' }, true), 'O portal da Valor recusou o e-mail ou a senha.')
  assert.equal(runMessage({ stopped: true }, false), 'Parou no meio (outra busca assumiu).')
  assert.equal(runMessage({ notices: ['x'.repeat(400)] }, false).length, 300)
})
