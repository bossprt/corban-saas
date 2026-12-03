// Who sees the "Assistente" button (ADR-0074). Hidden when the database says the user may not use the assistant at all
// (not a member, not staff — role agent —, company off, user not enabled) and on any failure; shown for limits reached
// so the panel can explain them.
const HIDDEN_REASONS = ['ai_not_member', 'ai_not_staff', 'ai_org_disabled', 'ai_not_enabled']

export function assistantButtonVisible(status: unknown): boolean {
  if (!status || typeof status !== 'object') return false
  const reason = (status as { reason?: unknown }).reason
  if (reason !== null && reason !== undefined && typeof reason !== 'string') return false
  return !HIDDEN_REASONS.includes(reason ?? '')
}
