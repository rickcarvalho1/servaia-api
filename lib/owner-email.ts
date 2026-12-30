export const EMAIL_HEADER_URL = 'https://servaiapay.com/email-header.png'

export function ownerEmailHtml(body: string) {
  return `<div style="font-family:ui-sans-serif,system-ui,sans-serif;max-width:600px;margin:0 auto;"><img src="${EMAIL_HEADER_URL}" alt="Servaia" width="300" height="60" style="display:block;margin:0 0 20px;" />${body}</div>`
}
