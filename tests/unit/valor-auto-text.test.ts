import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lastRunText, nextRunText, runCountsText, whenText } from '../../src/lib/valor-auto-text'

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

test('valor auto: last run line never hides a failure behind zeros', () => {
  const now = new Date('2026-12-06T03:05:00Z')
  const r = { origin: 'auto', started_at: '2026-12-06T03:00:00Z', finished_at: null, created_count: 0, moved_count: 0, existed_count: 2, waiting_count: 0, failed_count: 0, message: null }
  assert.equal(lastRunText({ ...r, status: 'done' }, now), 'Última busca na Valor: hoje, 00:00 — 0 contratos novos · 0 mudaram de etapa · 2 já estavam no Corban.')
  assert.equal(lastRunText({ ...r, status: 'failed', message: 'O portal da Valor recusou o e-mail ou a senha. Confira e salve de novo.' }, now),
    'Última busca na Valor: hoje, 00:00 — falhou: O portal da Valor recusou o e-mail ou a senha. Confira e salve de novo.')
  assert.equal(lastRunText({ ...r, status: 'abandoned' }, now), 'Última busca na Valor: hoje, 00:00 — falhou. Interrompida antes de terminar.')
  assert.equal(lastRunText({ ...r, status: 'running' }, now), 'Busca na Valor rodando agora (começou hoje, 00:00).')
})
