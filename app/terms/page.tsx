import Link from 'next/link'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-white text-[#111111] px-4 py-16">
      <div className="mx-auto max-w-4xl rounded-[28px] border border-[#E6E6E6] bg-[#F6F7F6] p-10 shadow-sm">
        <div className="space-y-4">
          <ServaiaLogo />
          <h1 className="text-4xl font-extrabold tracking-tight" style={{ fontFamily: 'Poppins, sans-serif' }}>Terms of Service</h1>
          <p className="text-[#3F3F46]">These terms govern your use of Servaia and our service offering.</p>
        </div>

        <section className="mt-10 space-y-6 text-[#111111]">
          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Pricing</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Servaia has a Free plan and a paid plan, Servaia Pro. The Free plan is $0 per month and includes up to 10 customers. Servaia Pro is $99 per month, billed monthly until you cancel, and includes unlimited customers and additional features.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">On either plan, each card payment you collect has a fee of 3.5% + $0.30. On Pro, each bank (ACH) payment has a fee of 1% + $0.50. Fees come out of your payout and are not added to your customer's total. If a job is paid in more than one charge, such as a deposit and a final balance, the fee applies to each charge. Processing fees are not returned when you refund a payment.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Cancellation</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">There is no long-term contract and no cancellation fee. If you cancel Pro, it stays active until the end of the month you've paid for, and then your account moves to the Free plan. You keep the customers you already have, but you can't add more while you're over the Free plan's limit.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Payment processing</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">All card and bank payments are processed through Stripe, a certified PCI Level 1 provider. Full card and bank account numbers are never stored on Servaia's servers.</p>
          </div>

          <div id="sms">
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>SMS Terms</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">Servaia, a service of Well Served Financial, LLC, sends text messages to customers of service businesses that use Servaia, and only to customers who opt in. Messages include payment receipts, refund notices, cancellation fee notices, reminders the day before a scheduled visit, and &quot;on the way&quot; updates. Messages are sent from (978) 503-3897.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">You opt in by ticking the optional &quot;Text me updates from Servaia&quot; box on the page where you save your card. The box is unchecked by default, and consent is not a condition of saving a card or any purchase.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">Message frequency varies. Message and data rates may apply.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">Reply STOP to opt out at any time. You&apos;ll get one confirmation and no further texts. Reply START to opt back in. Reply HELP for help, or contact us at support@servaiapay.com or (603) 207-8782.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">Wireless carriers are not liable for delayed or undelivered messages.</p>
            <p className="mt-3 leading-8 text-[#3F3F46]">Mobile opt-in data and consent are not shared with third parties or affiliates for marketing or promotional purposes.</p>
          </div>

          <div>
            <h2 className="text-xl font-bold" style={{ fontFamily: 'Poppins, sans-serif' }}>Changes to terms</h2>
            <p className="mt-3 leading-8 text-[#3F3F46]">We may update these terms from time to time. Continued use of Servaia after changes constitutes acceptance of the updated terms.</p>
          </div>
        </section>

        <div className="mt-10 border-t border-[#E6E6E6] pt-6 text-sm text-[#3F3F46] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/get-started" className="text-[#15803D] hover:text-[#111111]">Get started free</Link>
          <p>Servaia is a service of Well Served Financial, LLC · PO Box 109, Hollis, NH 03049 · support@servaiapay.com</p>
          <Link href="/privacy" className="text-[#111111] hover:text-[#15803D]">Privacy Policy</Link>
        </div>
      </div>
    </div>
  )
}
