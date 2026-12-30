import Link from 'next/link'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-white text-[#111111] px-4 py-16">
      <div className="mx-auto max-w-4xl rounded-[28px] border border-[#E6E6E6] bg-[#F6F7F6] p-10 shadow-sm">
        <div className="space-y-4">
          <ServaiaLogo />
          <h1 className="text-4xl font-extrabold tracking-tight" style={{ fontFamily: 'Poppins, sans-serif' }}>Privacy Policy</h1>
          <p className="text-[#3F3F46]">Servaia is committed to protecting your privacy and handling your data responsibly.</p>
        </div>

        <section className="mt-10 space-y-6 text-[#111111]">
          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Data collection</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">We collect the information needed to create and operate your account, including business details, owner contact information, and any customer data entered into the platform.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Stripe payments</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Payments are processed through Stripe. We do not store card details on our servers. Stripe handles payment authorization and secure card storage.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>SMS and email communications</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">We may send emails and text messages related to account activity, service notifications, and transaction updates. You can manage communication preferences from your dashboard.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Data retention</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">We retain your information as long as your account exists and as needed to provide the service, comply with legal obligations, and resolve disputes.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Contact</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Servaia | Contact: <a href="mailto:support@servaiapay.com" className="text-[#15803D] hover:text-[#111111]">support@servaiapay.com</a></p>
          </div>
        </section>

        <div className="mt-10 border-t border-[#E6E6E6] pt-6 text-sm text-[#3F3F46] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/get-started" className="text-[#15803D] hover:text-[#111111]">Get started</Link>
          <Link href="/terms" className="text-[#111111] hover:text-[#15803D]">Terms of Service</Link>
        </div>
      </div>
    </div>
  )
}
