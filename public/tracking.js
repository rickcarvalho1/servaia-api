(function () {
  var COOKIE = 'sv_attr'
  var OPT_OUT = 'sv_ads_opt_out'
  var NOTICE = 'sv_cookie_notice'
  var MAX_AGE = 90 * 24 * 60 * 60
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid']

  function hostName() {
    return String(location.hostname || '').toLowerCase()
  }

  function cookieDomain() {
    var host = hostName()
    if (host === 'servaiapay.com' || host.slice(-15) === '.servaiapay.com') return '.servaiapay.com'
    return ''
  }

  function readCookie(name) {
    var parts = String(document.cookie || '').split(';')
    for (var i = 0; i < parts.length; i++) {
      var piece = parts[i].trim()
      if (piece.indexOf(name + '=') === 0) return piece.slice(name.length + 1)
    }
    return ''
  }

  function writeCookie(name, value, maxAge) {
    var cookie = name + '=' + value + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax'
    if (location.protocol === 'https:') cookie += '; Secure'
    var domain = cookieDomain()
    if (domain) cookie += '; Domain=' + domain
    document.cookie = cookie
  }

  function clip(value, max) {
    if (!value) return ''
    return String(value).trim().slice(0, max || 500)
  }

  function parseStored() {
    var raw = readCookie(COOKIE)
    if (!raw) {
      try { raw = localStorage.getItem(COOKIE) || '' } catch (e) { raw = '' }
    }
    if (!raw) return null
    try {
      return JSON.parse(decodeURIComponent(raw))
    } catch (e) {
      try { return JSON.parse(raw) } catch (err) { return null }
    }
  }

  function saveStored(attr) {
    var encoded = encodeURIComponent(JSON.stringify(attr))
    writeCookie(COOKIE, encoded, MAX_AGE)
    try { localStorage.setItem(COOKIE, encoded) } catch (e) {}
  }

  function queryAttr() {
    var params = new URLSearchParams(location.search || '')
    var attr = {}
    for (var i = 0; i < KEYS.length; i++) {
      var value = clip(params.get(KEYS[i]))
      if (value) attr[KEYS[i]] = value
    }
    var referrer = clip(document.referrer, 1000)
    if (referrer) attr.referrer = referrer
    attr.landing_page = clip(location.href, 1000)
    attr.captured_at = new Date().toISOString()
    var fbclid = attr.fbclid
    var fbc = readCookie('_fbc')
    var fbp = readCookie('_fbp')
    if (fbc) attr.fbc = fbc
    else if (fbclid) attr.fbc = 'fb.1.' + Date.now() + '.' + fbclid
    if (fbp) attr.fbp = fbp
    return attr
  }

  function hasSignal(attr) {
    if (!attr) return false
    return Boolean(attr.utm_source || attr.utm_medium || attr.utm_campaign || attr.utm_content || attr.utm_term || attr.fbclid || attr.gclid || attr.referrer || attr.landing_page)
  }

  function captureFirstTouch() {
    var incoming = queryAttr()
    var existing = parseStored()
    var next = existing && hasSignal(existing) ? existing : incoming
    if (existing && hasSignal(existing)) {
      if (!next.fbc && incoming.fbc) next.fbc = incoming.fbc
      if (incoming.fbp) next.fbp = incoming.fbp
      if (!next.fbclid && incoming.fbclid) next.fbclid = incoming.fbclid
    }
    saveStored(next)
    return next
  }

  function currentAttribution() {
    var stored = parseStored() || captureFirstTouch()
    var fbc = readCookie('_fbc')
    var fbp = readCookie('_fbp')
    if (fbc) stored.fbc = fbc
    if (fbp) stored.fbp = fbp
    return stored
  }

  function optedOut() {
    if (readCookie(OPT_OUT) === '1') return true
    try { return localStorage.getItem(OPT_OUT) === '1' } catch (e) { return false }
  }

  function setOptOut(on) {
    if (on) {
      writeCookie(OPT_OUT, '1', MAX_AGE)
      try { localStorage.setItem(OPT_OUT, '1') } catch (e) {}
      dismissNotice()
    } else {
      writeCookie(OPT_OUT, '', 0)
      try { localStorage.removeItem(OPT_OUT) } catch (e) {}
    }
  }

  function isMarketingHost() {
    var host = hostName()
    return host === 'servaiapay.com' || host === 'www.servaiapay.com'
  }

  function path() {
    return location.pathname || '/'
  }

  function isSignupPath() {
    var p = path()
    return p.indexOf('/get-started') === 0 || p.indexOf('/signup') === 0
  }

  function isTrackedSurface() {
    if (isMarketingHost()) return true
    var host = hostName()
    if (host === 'localhost' || host === '127.0.0.1') {
      var p = path()
      return p === '/' || p.indexOf('.html') !== -1 || isSignupPath() || p.indexOf('/privacy') === 0 || p.indexOf('/terms') === 0 || p.indexOf('/login') === 0
    }
    return isSignupPath() || path().indexOf('/privacy') === 0 || path().indexOf('/terms') === 0 || path().indexOf('/login') === 0
  }

  function decorateSignupLinks() {
    var attr = currentAttribution()
    var extra = []
    for (var i = 0; i < KEYS.length; i++) {
      if (attr[KEYS[i]]) extra.push(encodeURIComponent(KEYS[i]) + '=' + encodeURIComponent(attr[KEYS[i]]))
    }
    if (!extra.length) return
    var links = document.querySelectorAll('a[href*="app.servaiapay.com/get-started"], a[href*="app.servaiapay.com/signup"], a[href="/get-started"], a[href="/signup"]')
    for (var j = 0; j < links.length; j++) {
      try {
        var url = new URL(links[j].href, location.origin)
        for (var k = 0; k < KEYS.length; k++) {
          if (attr[KEYS[k]] && !url.searchParams.get(KEYS[k])) url.searchParams.set(KEYS[k], attr[KEYS[k]])
        }
        links[j].href = url.toString()
      } catch (e) {}
    }
  }

  function loadPixel(pixelId) {
    if (!pixelId || optedOut() || window.fbq) {
      if (window.fbq && pixelId && !optedOut()) window.fbq('track', 'PageView')
      return
    }
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return
      n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }
      if (!f._fbq) f._fbq = n
      n.push = n
      n.loaded = !0
      n.version = '2.0'
      n.queue = []
      t = b.createElement(e)
      t.async = !0
      t.src = v
      s = b.getElementsByTagName(e)[0]
      s.parentNode.insertBefore(t, s)
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
    window.fbq('init', pixelId)
    window.fbq('track', 'PageView')
  }

  function maybeLoadPixel() {
    if (!isTrackedSurface() || optedOut()) return
    fetch('/api/public/tracking-config', { credentials: 'same-origin' })
      .then(function (res) { return res.json() })
      .then(function (data) {
        if (data && data.metaPixelId) loadPixel(String(data.metaPixelId))
      })
      .catch(function () {})
  }

  function noticeDismissed() {
    if (readCookie(NOTICE) === '1') return true
    try { return localStorage.getItem(NOTICE) === '1' } catch (e) { return false }
  }

  function dismissNotice() {
    writeCookie(NOTICE, '1', MAX_AGE)
    try { localStorage.setItem(NOTICE, '1') } catch (e) {}
    var el = document.getElementById('sv-cookie-notice')
    if (el) el.parentNode.removeChild(el)
  }

  function showNotice() {
    if (!isTrackedSurface() || noticeDismissed() || optedOut() || document.getElementById('sv-cookie-notice')) return
    var bar = document.createElement('div')
    bar.id = 'sv-cookie-notice'
    bar.setAttribute('role', 'dialog')
    bar.setAttribute('aria-label', 'Cookie notice')
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#111;color:#fff;border-radius:16px;padding:14px 16px;font:14px/1.5 DM Sans,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.2);display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between'
    bar.innerHTML = '<p style="margin:0;flex:1;min-width:220px">Servaia uses cookies for analytics and ads measurement, including Google and Meta. See the <a href="/privacy" style="color:#1DB954">Privacy Policy</a> for details and opt-out choices.</p>'
    var actions = document.createElement('div')
    actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap'
    var opt = document.createElement('button')
    opt.type = 'button'
    opt.textContent = 'Opt out of ads cookies'
    opt.style.cssText = 'border:1px solid #fff;background:transparent;color:#fff;border-radius:999px;padding:8px 12px;cursor:pointer'
    opt.onclick = function () { setOptOut(true); dismissNotice() }
    var ok = document.createElement('button')
    ok.type = 'button'
    ok.textContent = 'OK'
    ok.style.cssText = 'border:0;background:#1DB954;color:#111;border-radius:999px;padding:8px 14px;cursor:pointer;font-weight:600'
    ok.onclick = dismissNotice
    actions.appendChild(opt)
    actions.appendChild(ok)
    bar.appendChild(actions)
    document.body.appendChild(bar)
  }

  window.servaiaGetAttribution = currentAttribution
  window.servaiaTrackSignup = function (eventId) {
    if (!eventId || optedOut() || !window.fbq) return
    window.fbq('track', 'CompleteRegistration', {}, { eventID: eventId })
  }
  window.servaiaSetAdsOptOut = setOptOut
  window.servaiaAdsOptedOut = optedOut

  function start() {
    if (!isTrackedSurface()) return
    captureFirstTouch()
    decorateSignupLinks()
    maybeLoadPixel()
    showNotice()
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
