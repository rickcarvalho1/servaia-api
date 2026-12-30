export type ClaimJob = {
  job_status?: string | null
  payment_status?: string | null
  completion_claimed_at?: string | null
}

export function completionDecision(job: ClaimJob): 'claim' | 'already' | 'busy' {
  if (job.job_status === 'completed') return 'already'
  if (job.job_status === 'completing' || job.completion_claimed_at) return 'busy'
  return 'claim'
}

export function cashMarkBlocked(job: ClaimJob): string | null {
  if (job.job_status === 'completing' || job.completion_claimed_at) {
    return 'This job is being finished right now. Wait a moment and try again.'
  }
  if (job.payment_status === 'charged' || job.payment_status === 'succeeded') {
    return 'This job was already charged to the card.'
  }
  return null
}
