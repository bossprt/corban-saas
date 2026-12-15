import type { SupabaseClient } from '@supabase/supabase-js'

// The API key the Gmail reader uses (scope proofs.write, not revoked), most recently used first. Only the Administrador
// sees API keys (RLS), so for anyone else this is null and the "reader silent" warning is not shown.
export function proofReaderKey(supabase: SupabaseClient, org: string) {
  return supabase.from('api_keys').select('last_used_at,created_at').eq('organization_id', org).contains('scopes', ['proofs.write'])
    .is('revoked_at', null).order('last_used_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
}
