import Link from 'next/link'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

export default function SmsPage() {
  return (
    <div className="min-h-screen bg-white text-[#111111] px-4 py-16">
      <div className="mx-auto max-w-4xl rounded-[28px] border border-[#E6E6E6] bg-[#F6F7F6] p-10 shadow-sm">
        <div className="space-y-4">
          <ServaiaLogo />
          <h1 className="text-4xl font-extrabold tracking-tight" style={{ fontFamily: 'Poppins, sans-serif' }}>Servaia text updates</h1>
        </div>

        <section className="mt-10 space-y-6 text-[#111111]">
          <p className="leading-8 text-[#3F3F46]">Servaia is a service of Well Served Financial, LLC. Servaia helps service businesses, such as cleaners, lawn care and pest control companies, collect payment from their customers. When a customer saves a card with a business that uses Servaia, they can choose to get text updates about that business.</p>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>How to sign up.</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">On the page where you save your card (a card-save link, a job payment link, or a quote approval page from your service business), tick the optional box &quot;Text me updates from Servaia.&quot; The box is unchecked by default, and you can save your card without ticking it.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <figure>
                <img src="/sms/authorize.png" alt="Card-save page with the optional text updates box" className="w-full rounded-xl border border-[#E6E6E6]" />
                <figcaption className="mt-2 text-sm text-[#3F3F46]">Card-save link</figcaption>
              </figure>
              <figure>
                <img src="/sms/pay.png" alt="Job payment page with the optional text updates box" className="w-full rounded-xl border border-[#E6E6E6]" />
                <figcaption className="mt-2 text-sm text-[#3F3F46]">Job payment link</figcaption>
              </figure>
              <figure>
                <img src="/sms/quote.png" alt="Quote approval page with the optional text updates box" className="w-full rounded-xl border border-[#E6E6E6]" />
                <figcaption className="mt-2 text-sm text-[#3F3F46]">Quote approval page</figcaption>
              </figure>
            </div>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>What you&apos;ll get.</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Receipts when your card is charged, refund notices, a reminder the day before a scheduled visit, and an &quot;on the way&quot; message when your service provider is heading to you. Message frequency varies.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>How to stop or get help.</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Reply STOP to opt out at any time, or START to opt back in. Reply HELP for help, or contact support@servaiapay.com or (603) 207-8782.</p>
          </div>

          <p className="leading-8 text-[#3F3F46]">Message and data rates may apply. Consent is not a condition of saving a card or any purchase. Mobile opt-in data and consent are never shared with third parties or affiliates for marketing.</p>

          <p className="leading-8">
            <Link href="/terms#sms" className="text-[#15803D]">SMS Terms</Link>
            {' · '}
            <Link href="/privacy" className="text-[#15803D]">Privacy Policy</Link>
          </p>

          <p className="leading-8 text-[#3F3F46]">Well Served Financial, LLC · PO Box 109, Hollis, NH 03049</p>
        </section>

        <div className="mt-10 border-t border-[#E6E6E6] pt-6 text-sm text-[#3F3F46]">
          Servaia is a service of Well Served Financial, LLC · PO Box 109, Hollis, NH 03049 · support@servaiapay.com
        </div>
      </div>
    </div>
  )
}
