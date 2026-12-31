export function customerBelongsToBusiness(
  customerBusinessId: string | null | undefined,
  businessId: string | null | undefined,
): boolean {
  return Boolean(customerBusinessId && businessId && customerBusinessId === businessId)
}
