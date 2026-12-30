export default function SampleCardFields() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="flex gap-2">
        <div className="flex-1 rounded-lg border border-gray-900 bg-white px-3 py-2 text-center text-sm font-medium text-gray-900">Card</div>
        <div className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-center text-sm text-gray-500">Bank</div>
      </div>
      <label className="block text-xs text-gray-600">
        Card number
        <div className="mt-1 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-400">1234 1234 1234 1234</div>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-gray-600">
          Expiration
          <div className="mt-1 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-400">MM / YY</div>
        </label>
        <label className="block text-xs text-gray-600">
          CVC
          <div className="mt-1 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-400">CVC</div>
        </label>
      </div>
      <label className="block text-xs text-gray-600">
        Country
        <div className="mt-1 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700">United States</div>
      </label>
    </div>
  )
}
