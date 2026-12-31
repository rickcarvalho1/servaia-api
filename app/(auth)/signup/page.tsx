import { Suspense } from 'react'
import SignupForm from './SignupForm'

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="sv-page sv-muted">Loading…</div>}>
      <SignupForm />
    </Suspense>
  )
}
