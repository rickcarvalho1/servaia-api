const PIXEL_ID_PATTERN = /^[0-9]{5,20}$/

export function normalizeMetaPixelId(value: string | null | undefined): string | null {
  const id = (value || '').trim()
  return PIXEL_ID_PATTERN.test(id) ? id : null
}

export function publicMetaPixelId(): string | null {
  return normalizeMetaPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID)
}

export function serverMetaPixelId(): string | null {
  return normalizeMetaPixelId(process.env.META_PIXEL_ID) || publicMetaPixelId()
}

export function metaCapiToken(): string | null {
  const token = (process.env.META_CAPI_TOKEN || '').trim()
  return token || null
}

export function metaCapiConfigured(): boolean {
  return Boolean(serverMetaPixelId() && metaCapiToken())
}
