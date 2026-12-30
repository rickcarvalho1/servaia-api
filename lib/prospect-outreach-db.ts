import { createAdminClient } from '@/lib/supabase/server'
import { isMissingOutreachSchemaError } from '@/lib/prospect-outreach'

export async function outreachSchemaReady(): Promise<boolean> {
  try {
    const supabase = await createAdminClient()
    const { error } = await supabase
      .from('prospects')
      .select('id, sms_consent, sms_consent_at, sms_consent_source, sms_opted_out, email_unsubscribed')
      .limit(1)
    if (!error) return true
    if (isMissingOutreachSchemaError(error)) return false
    return false
  } catch {
    return false
  }
}
