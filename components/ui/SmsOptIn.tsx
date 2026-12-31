'use client'

import { smsOptInBody, SMS_OPT_IN_LABEL } from '@/lib/sms-consent'

export default function SmsOptIn({
  businessName,
  checked,
  onChecked,
  phoneOnFile,
  phone,
  onPhone,
}: {
  businessName: string
  checked: boolean
  onChecked: (value: boolean) => void
  phoneOnFile: boolean
  phone: string
  onPhone: (value: string) => void
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-3 space-y-2">
      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChecked(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <span className="text-xs text-gray-600 leading-relaxed">
          <strong>{SMS_OPT_IN_LABEL}</strong> {smsOptInBody(businessName)}{' '}
          <a className="underline" href="https://servaiapay.com/terms#sms" target="_blank" rel="noreferrer">SMS Terms</a>
          {' · '}
          <a className="underline" href="https://servaiapay.com/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>
        </span>
      </label>
      {checked && !phoneOnFile && (
        <label className="block text-xs text-gray-600">
          Mobile number
          <input
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-[#111111]"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => onPhone(e.target.value)}
            placeholder="(555) 123-4567"
          />
        </label>
      )}
    </div>
  )
}
