'use client'

import { useRouter } from 'next/navigation'
import CancelJobSheet from '@/components/ui/CancelJobSheet'

export default function CancelJobButton({ jobId }: { jobId: string }) {
  const router = useRouter()
  return <CancelJobSheet jobId={jobId} onDone={() => router.refresh()} />
}
