import Link from 'next/link'
import ServaiaLogo from '@/components/ui/ServaiaLogo'
import AdsOptOutButton from '@/components/AdsOptOutButton'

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
            <p className="mt-3 leading-8 text-[#3F3F46]">We send emails and, if you opt in, text messages about your account, services and payments, such as receipts, refunds, visit reminders and &quot;on the way&quot; updates. You can opt out of texts at any time by replying STOP.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">No mobile information will be shared with third parties or affiliates for marketing or promotional purposes. Text messaging originator opt-in data and consent will not be shared with any third parties. We may share information with service providers, such as our messaging provider, only as needed to deliver these messages and support the service.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">Contact: Well Served Financial, LLC (Servaia), PO Box 109, Hollis, NH 03049 · support@servaiapay.com · (603) 207-8782</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Cookies, analytics, and advertising</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Servaia uses cookies and similar tools on the marketing site and signup pages. Some cookies remember a first visit so we can tell which ad or campaign a business signup came from. That first-visit record can include campaign tags in the link (such as utm_source, utm_medium, utm_campaign, and utm_content), ad click IDs (such as fbclid and gclid), the referring page, and the landing page. We keep that first-visit record for about 90 days and save it on the business account at signup.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">We also use Google Analytics and Google Ads tags, and we may load the Meta Pixel (Facebook and Instagram) when a Meta pixel ID is configured. Those tools can set cookies such as _fbp and _fbc, see pages you visit, and receive a signup conversion event when a business account is created. We use this to measure ads and understand which campaigns lead to signups.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">You can opt out of ads cookies with the button below, which stops the Meta Pixel in this browser. You can also block or delete cookies in your browser settings. Meta ad preferences are available from Meta if you have a Facebook or Instagram account. First-visit campaign tags stored by Servaia are used for our own signup reporting.</p>
            <AdsOptOutButton />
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
          <p>Servaia is a service of Well Served Financial, LLC · PO Box 109, Hollis, NH 03049 · support@servaiapay.com</p>
          <Link href="/terms" className="text-[#111111] hover:text-[#15803D]">Terms of Service</Link>
        </div>
      </div>
    </div>
  )
}
