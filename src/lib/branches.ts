export type Branch = {
  id: string
  name: string
  code: string
  branch_type: string
  updated_at: string
}

export function branchFields(rawName: unknown, rawCode: unknown) {
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : ''
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : ''
  if (!name || name.length > 120 || /^matriz$/i.test(name)) return { error: 'Informe um nome de filial diferente de Matriz, com até 120 caracteres.' }
  if (!/^[A-Z0-9][A-Z0-9_-]{0,29}$/.test(code) || code === 'MATRIZ') return { error: 'Use até 30 letras sem acento, números, hífen ou sublinhado. MATRIZ é reservado.' }
  return { fields: { name, code } }
}
