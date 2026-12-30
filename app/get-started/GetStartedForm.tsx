'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

const INDUSTRIES = [
  'HVAC',
  'Plumbing',
  'Electrical',
  'Landscaping / Lawn Care',
  'Pool Cleaning / Pool Service',
  'General Contractor / Handyman',
  'Pressure Washing',
  'Window Cleaning',
  'Gutter Cleaning',
  'Roofing',
  'Hardscaping',
  'Pest Control',
  'Carpet Cleaning',
  'House Cleaning / Maid Service',
  'Junk Removal',
  'Tree Service / Arborist',
  'Painting',
  'Appliance Repair',
  'Garage Door Service',
  'Irrigation / Sprinkler Service',
  'Snow Removal',
  'Auto Detailing',
  'Moving Services',
  'Locksmith',
  'Other',
] as const

type Industry = (typeof INDUSTRIES)[number]
type Step = 1 | 2 | 3

export default function GetStartedForm() {
  const router = useRouter()
  const supabase = createClient()

  const [step, setStep] = useState<Step>(1)
  const [companyName, setCompanyName] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [industry, setIndustry] = useState<Industry>('HVAC')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleNext(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!companyName || !ownerName || !email || !password || !phone || !industry) {
      setError('Please fill in all of the required fields.')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    setStep(2)
  }

  async function handleCreateAccount(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: ownerName,
          phone,
        },
      },
    })

    if (error || !data.user) {
      setError(error?.message || 'Unable to create your account.')
      setLoading(false)
      return
    }

    const onboardRes = await fetch('/api/onboarding/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName,
        ownerName,
        phone,
        industry,
        trade: industry,
      }),
    })
    const onboardData = await onboardRes.json()
    if (!onboardRes.ok) {
      setError(onboardData.error || 'Unable to create your company record. Please try again.')
      setLoading(false)
      return
    }

    await fetch('/api/onboarding/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: ownerName, company: companyName, phone }),
    })

    router.push('/dashboard')
  }

  return (
    <div className="min-h-screen bg-white text-[#111111] px-4 py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-10 text-center">
          <div className="mb-4 flex justify-center"><ServaiaLogo /></div>
          <p className="text-sm font-semibold text-[#15803D]">Get started free</p>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight" style={{ fontFamily: 'Poppins, sans-serif' }}>Get started with Servaia</h1>
          <p className="mt-3 text-base text-[#3F3F46]">Start free with up to 10 customers. Pro is $99 a month when you need more. No long-term contract.</p>
          <div className="rounded-[28px] border border-[#E6E6E6] bg-[#F6F7F6] p-8 shadow-sm">
            {step === 1 && (
              <form onSubmit={handleNext} className="space-y-6">
                <div>
                  <div className="text-sm font-semibold text-[#15803D]">Step 1</div>
                  <h2 className="mt-3 text-2xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Business information</h2>
                </div>

                <label className="block text-sm font-medium text-[#111111]">Company name</label>
                <input value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="Example Service Co" className="w-full rounded-2xl border border-[#E6E6E6] bg-white px-4 py-3 text-[#111111] outline-none focus:border-[#111111]" />

                <label className="block text-sm font-medium text-[#111111]">Owner name</label>
                <input value={ownerName} onChange={e => setOwnerName(e.target.value)} placeholder="Jordan Brown" className="w-full rounded-2xl border border-[#E6E6E6] bg-white px-4 py-3 text-[#111111] outline-none focus:border-[#111111]" />

                <label className="block text-sm font-medium text-[#111111]">Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="owner@serviceco.com" className="w-full rounded-2xl border border-[#E6E6E6] bg-white px-4 py-3 text-[#111111] outline-none focus:border-[#111111]" />

                <label className="block text-sm font-medium text-[#111111]">Password</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Strong password" className="w-full rounded-2xl border border-[#E6E6E6] bg-white px-4 py-3 text-[#111111] outline-none focus:border-[#111111]" />

                <label className="block text-sm font-medium text-[#111111]">Phone</label>
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="(555) 123-4567" className="w-full rounded-2xl border border-[#E6E6E6] bg-white px-4 py-3 text-[#111111] outline-none focus:border-[#111111]" />

                <label className="block text-sm font-medium text-[#111111]">Industry</label>
                <select value={industry} onChange={e => setIndustry(e.target.value as Industry)} className="w-full rounded-2xl border border-[#E6E6E6] bg-white px-4 py-3 text-[#111111] outline-none focus:border-[#111111]">
                  {INDUSTRIES.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>

                {error && <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-[#B42318]">{error}</div>}

                <button type="submit" className="w-full rounded-2xl bg-[#1DB954] px-5 py-3 text-sm font-semibold text-[#111111] hover:bg-[#19A34B] transition">Continue</button>
              </form>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <div className="text-sm font-semibold text-[#15803D]">Step 2</div>
                  <h2 className="mt-3 text-2xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>How it works</h2>
                  <p className="mt-2 text-[#3F3F46]">Your customer saves a card once. Your crew marks the job done. The card is charged.</p>
                </div>

                <div className="rounded-3xl border border-[#E6E6E6] bg-white p-6">
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#15803D]">Pricing</p>
                      <p className="mt-4 text-5xl font-extrabold text-[#111111]" style={{ fontFamily: 'Poppins, sans-serif' }}>Free</p>
                      <p className="mt-2 text-sm text-[#3F3F46]">Up to 10 customers. Pro is $99 a month when you need more.</p>
                    </div>
                  </div>

                  <div className="mt-6 space-y-3 text-[#111111]">
                    <p>• Customer saves a card once, or approves a quote</p>
                    <p>• Crew marks the job done on their phone</p>
                    <p>• The card is charged, and the money usually reaches your bank about 2 business days later</p>
                    <p>• Scheduling, job tracking, photo documentation</p>
                    <p>• Unlimited team members</p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <button onClick={() => setStep(1)} className="flex-1 rounded-2xl border border-[#111111] px-5 py-3 text-sm text-[#111111] hover:bg-[#F6F7F6] transition">Back</button>
                  <button onClick={() => setStep(3)} className="flex-1 rounded-2xl bg-[#1DB954] px-5 py-3 text-sm font-semibold text-[#111111] hover:bg-[#19A34B] transition">Create account</button>
                </div>
              </div>
            )}

            {step === 3 && (
              <form onSubmit={handleCreateAccount} className="space-y-6">
                <div>
                  <div className="text-sm font-semibold text-[#15803D]">Step 3</div>
                  <h2 className="mt-3 text-2xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Create your account</h2>
                </div>

                <div className="rounded-3xl border border-[#E6E6E6] bg-white p-6">
                  <p className="text-sm text-[#3F3F46]">You will create an account with:</p>
                  <ul className="mt-4 space-y-2 text-[#111111]">
                    <li><strong>Company:</strong> {companyName}</li>
                    <li><strong>Owner:</strong> {ownerName}</li>
                    <li><strong>Email:</strong> {email}</li>
                    <li><strong>Industry:</strong> {industry}</li>
                  </ul>
                </div>

                {error && <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-[#B42318]">{error}</div>}

                <button type="submit" disabled={loading} className="w-full rounded-2xl bg-[#1DB954] px-5 py-3 text-sm font-semibold text-[#111111] hover:bg-[#19A34B] transition disabled:cursor-not-allowed disabled:opacity-60">
                  {loading ? 'Creating account…' : 'Get Started Free →'}
                </button>
              </form>
            )}
          </div>

          <aside className="rounded-[28px] border border-[#E6E6E6] bg-white p-8 text-[#3F3F46] shadow-sm">
            <div className="space-y-5">
              <div>
                <p className="text-sm font-semibold text-[#15803D]">Why Servaia</p>
                <h2 className="mt-3 text-2xl font-bold text-[#111111]" style={{ fontFamily: 'Poppins, sans-serif' }}>A professional platform built for service teams</h2>
              </div>
              <div className="space-y-3 text-sm leading-7 text-[#3F3F46]">
                <p>Centralize payments, scheduling, and job completion in one place.</p>
                <p>Designed for teams that want a confident, modern experience without the startup fluff.</p>
                <p>Set up your account yourself, or book a welcome call if you'd like help.</p>
              </div>
              <div className="rounded-3xl bg-[#F6F7F6] p-5 border border-[#E6E6E6]">
                <p className="text-xs font-semibold text-[#15803D]">Billing</p>
                <p className="mt-3 text-lg font-semibold text-[#111111]">Connect Stripe after first login</p>
                <p className="mt-2 text-[#3F3F46] text-sm">Sign up now and connect your bank account from the dashboard. Takes 5 minutes.</p>
              </div>
            </div>
          </aside>
        </div>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 text-sm text-[#3F3F46] sm:flex-row">
          <span>Already have an account?</span>
          <Link href="/login" className="text-[#15803D] hover:text-[#111111]">Sign in</Link>
          <span className="hidden sm:inline">•</span>
          <Link href="/privacy" className="text-[#111111] hover:text-[#15803D]">Privacy</Link>
          <Link href="/terms" className="text-[#111111] hover:text-[#15803D]">Terms</Link>
        </div>
        <p className="mt-4 text-center text-xs text-[#3F3F46]">Servaia is a service of Well Served Financial, LLC · PO Box 109, Hollis, NH 03049 · support@servaiapay.com</p>
      </div>
    </div>
  )
}