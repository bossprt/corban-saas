import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

test('tab rows that may not fit on the phone show arrows and open the current tab in view', () => {
  const c = read('src/components/ui/ScrollTabs.tsx')
  assert.ok(c.startsWith("'use client'"))
  assert.match(c, /aria-label="Ver mais abas"/)
  assert.match(c, /aria-label="Ver abas anteriores"/)
  assert.match(c, /\[aria-current="page"\]/)
  assert.match(c, /<nav ref=\{ref\} aria-label=\{label\}/)
  assert.match(read('src/app/app/propostas/page.tsx'), /<ScrollTabs label="Etapas"/)
  assert.match(read('src/app/app/crm/LeadDetail.tsx'), /<ScrollTabs label="Seções do lead"/)
})
