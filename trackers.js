// Outbound Lens — who owns which domain.
// A hand-curated list of common third-party services: [domain suffix, company, category].
// The longest matching suffix wins, so "analytics.tiktok.com" beats "tiktok.com".
// Add to it freely; it's plain data.
const OL_TRACKERS = [
  // Google
  ['google-analytics.com', 'Google Analytics', 'Analytics'],
  ['analytics.google.com', 'Google Analytics', 'Analytics'],
  ['app-measurement.com', 'Google Firebase Analytics', 'Analytics'],
  ['googletagmanager.com', 'Google Tag Manager', 'Tag manager'],
  ['doubleclick.net', 'Google Ads', 'Advertising'],
  ['googlesyndication.com', 'Google Ads', 'Advertising'],
  ['googleadservices.com', 'Google Ads', 'Advertising'],
  ['googletagservices.com', 'Google Ads', 'Advertising'],
  ['adservice.google.com', 'Google Ads', 'Advertising'],
  ['pagead2.googlesyndication.com', 'Google Ads', 'Advertising'],
  ['googleoptimize.com', 'Google Optimize', 'A/B testing'],
  ['recaptcha.net', 'Google reCAPTCHA', 'Bot protection'],
  ['fonts.googleapis.com', 'Google Fonts', 'Fonts'],
  ['fonts.gstatic.com', 'Google Fonts', 'Fonts'],
  ['gstatic.com', 'Google', 'CDN'],
  ['googleapis.com', 'Google', 'CDN'],
  ['youtube.com', 'YouTube', 'Video'],
  ['youtube-nocookie.com', 'YouTube', 'Video'],
  ['ytimg.com', 'YouTube', 'CDN'],

  // Meta
  ['facebook.net', 'Meta Pixel', 'Advertising'],
  ['connect.facebook.net', 'Meta Pixel', 'Advertising'],
  ['facebook.com', 'Meta (Facebook)', 'Social'],
  ['graph.facebook.com', 'Meta (Facebook)', 'Advertising'],
  ['fbcdn.net', 'Meta (Facebook)', 'CDN'],
  ['instagram.com', 'Meta (Instagram)', 'Social'],
  ['cdninstagram.com', 'Meta (Instagram)', 'CDN'],
  ['whatsapp.net', 'Meta (WhatsApp)', 'Social'],

  // Microsoft
  ['clarity.ms', 'Microsoft Clarity', 'Session replay'],
  ['bat.bing.com', 'Microsoft Ads', 'Advertising'],
  ['bing.com', 'Microsoft Bing', 'Advertising'],
  ['adnxs.com', 'Microsoft Xandr', 'Advertising'],
  ['dc.services.visualstudio.com', 'Azure Application Insights', 'Monitoring'],
  ['monitor.azure.com', 'Azure Application Insights', 'Monitoring'],
  ['linkedin.com', 'LinkedIn', 'Social'],
  ['ads.linkedin.com', 'LinkedIn Ads', 'Advertising'],
  ['px.ads.linkedin.com', 'LinkedIn Ads', 'Advertising'],
  ['licdn.com', 'LinkedIn', 'Social'],

  // Amazon
  ['amazon-adsystem.com', 'Amazon Ads', 'Advertising'],
  ['cloudfront.net', 'Amazon CloudFront', 'CDN'],
  ['amazonaws.com', 'Amazon Web Services', 'Hosting'],

  // Other social platforms
  ['twitter.com', 'X (Twitter)', 'Social'],
  ['x.com', 'X (Twitter)', 'Social'],
  ['t.co', 'X (Twitter)', 'Social'],
  ['ads-twitter.com', 'X Ads', 'Advertising'],
  ['static.ads-twitter.com', 'X Ads', 'Advertising'],
  ['twimg.com', 'X (Twitter)', 'CDN'],
  ['tiktok.com', 'TikTok', 'Social'],
  ['analytics.tiktok.com', 'TikTok Pixel', 'Advertising'],
  ['tiktokcdn.com', 'TikTok', 'CDN'],
  ['snapchat.com', 'Snapchat', 'Social'],
  ['tr.snapchat.com', 'Snap Pixel', 'Advertising'],
  ['sc-static.net', 'Snap Pixel', 'Advertising'],
  ['pinterest.com', 'Pinterest', 'Social'],
  ['ct.pinterest.com', 'Pinterest Tag', 'Advertising'],
  ['pinimg.com', 'Pinterest', 'CDN'],
  ['reddit.com', 'Reddit', 'Social'],
  ['alb.reddit.com', 'Reddit Pixel', 'Advertising'],
  ['redditstatic.com', 'Reddit', 'CDN'],
  ['q.quora.com', 'Quora Pixel', 'Advertising'],
  ['addthis.com', 'AddThis', 'Social sharing'],
  ['sharethis.com', 'ShareThis', 'Social sharing'],
  ['disqus.com', 'Disqus', 'Comments'],

  // Ad tech & data brokers
  ['criteo.com', 'Criteo', 'Advertising'],
  ['criteo.net', 'Criteo', 'Advertising'],
  ['taboola.com', 'Taboola', 'Advertising'],
  ['outbrain.com', 'Outbrain', 'Advertising'],
  ['adsrvr.org', 'The Trade Desk', 'Advertising'],
  ['rubiconproject.com', 'Magnite', 'Advertising'],
  ['pubmatic.com', 'PubMatic', 'Advertising'],
  ['openx.net', 'OpenX', 'Advertising'],
  ['casalemedia.com', 'Index Exchange', 'Advertising'],
  ['quantserve.com', 'Quantcast', 'Advertising'],
  ['quantcount.com', 'Quantcast', 'Advertising'],
  ['rlcdn.com', 'LiveRamp', 'Identity broker'],
  ['id5-sync.com', 'ID5', 'Identity broker'],
  ['crwdcntrl.net', 'Lotame', 'Data broker'],
  ['bluekai.com', 'Oracle BlueKai', 'Data broker'],
  ['krxd.net', 'Salesforce Audience Studio', 'Data broker'],
  ['demdex.net', 'Adobe Audience Manager', 'Advertising'],
  ['everesttech.net', 'Adobe Advertising', 'Advertising'],
  ['scorecardresearch.com', 'Comscore', 'Analytics'],
  ['imrworldwide.com', 'Nielsen', 'Analytics'],
  ['yahoo.com', 'Yahoo', 'Advertising'],
  ['analytics.yahoo.com', 'Yahoo Analytics', 'Analytics'],
  ['ads.yahoo.com', 'Yahoo Ads', 'Advertising'],
  ['yimg.com', 'Yahoo', 'CDN'],
  ['mc.yandex.ru', 'Yandex Metrica', 'Session replay'],
  ['mc.yandex.com', 'Yandex Metrica', 'Session replay'],
  ['yandex.ru', 'Yandex', 'Advertising'],
  ['yandex.com', 'Yandex', 'Advertising'],
  ['yastatic.net', 'Yandex', 'CDN'],

  // Analytics & product analytics
  ['omtrdc.net', 'Adobe Analytics', 'Analytics'],
  ['2o7.net', 'Adobe Analytics', 'Analytics'],
  ['adobedtm.com', 'Adobe Launch', 'Tag manager'],
  ['segment.io', 'Segment', 'Data pipeline'],
  ['segment.com', 'Segment', 'Data pipeline'],
  ['mparticle.com', 'mParticle', 'Data pipeline'],
  ['rudderstack.com', 'RudderStack', 'Data pipeline'],
  ['rudderlabs.com', 'RudderStack', 'Data pipeline'],
  ['tiqcdn.com', 'Tealium', 'Tag manager'],
  ['tealiumiq.com', 'Tealium', 'Data pipeline'],
  ['mixpanel.com', 'Mixpanel', 'Analytics'],
  ['mxpnl.com', 'Mixpanel', 'Analytics'],
  ['amplitude.com', 'Amplitude', 'Analytics'],
  ['heap.io', 'Heap', 'Analytics'],
  ['heapanalytics.com', 'Heap', 'Analytics'],
  ['posthog.com', 'PostHog', 'Analytics'],
  ['plausible.io', 'Plausible', 'Analytics'],
  ['matomo.cloud', 'Matomo', 'Analytics'],
  ['statcounter.com', 'StatCounter', 'Analytics'],
  ['chartbeat.com', 'Chartbeat', 'Analytics'],
  ['chartbeat.net', 'Chartbeat', 'Analytics'],
  ['parsely.com', 'Parse.ly', 'Analytics'],
  ['parse.ly', 'Parse.ly', 'Analytics'],
  ['pendo.io', 'Pendo', 'Analytics'],
  ['cloudflareinsights.com', 'Cloudflare Web Analytics', 'Analytics'],
  ['stats.wp.com', 'WordPress.com Stats', 'Analytics'],
  ['monorail-edge.shopifysvc.com', 'Shopify Analytics', 'Analytics'],
  ['app.link', 'Branch', 'Attribution'],
  ['branch.io', 'Branch', 'Attribution'],
  ['appsflyer.com', 'AppsFlyer', 'Attribution'],
  ['adjust.com', 'Adjust', 'Attribution'],

  // Session replay (records clicks, scrolling and often typing)
  ['hotjar.com', 'Hotjar', 'Session replay'],
  ['hotjar.io', 'Hotjar', 'Session replay'],
  ['fullstory.com', 'FullStory', 'Session replay'],
  ['logrocket.com', 'LogRocket', 'Session replay'],
  ['logrocket.io', 'LogRocket', 'Session replay'],
  ['lr-ingest.io', 'LogRocket', 'Session replay'],
  ['lr-in.com', 'LogRocket', 'Session replay'],
  ['lr-in-prod.com', 'LogRocket', 'Session replay'],
  ['mouseflow.com', 'Mouseflow', 'Session replay'],
  ['smartlook.com', 'Smartlook', 'Session replay'],
  ['smartlook.cloud', 'Smartlook', 'Session replay'],
  ['inspectlet.com', 'Inspectlet', 'Session replay'],
  ['luckyorange.com', 'Lucky Orange', 'Session replay'],
  ['luckyorange.net', 'Lucky Orange', 'Session replay'],
  ['contentsquare.net', 'Contentsquare', 'Session replay'],
  ['contentsquare.com', 'Contentsquare', 'Session replay'],
  ['clicktale.net', 'Contentsquare', 'Session replay'],
  ['quantummetric.com', 'Quantum Metric', 'Session replay'],
  ['crazyegg.com', 'Crazy Egg', 'Session replay'],

  // Monitoring & errors
  ['sentry.io', 'Sentry', 'Error tracking'],
  ['sentry-cdn.com', 'Sentry', 'Error tracking'],
  ['bugsnag.com', 'Bugsnag', 'Error tracking'],
  ['rollbar.com', 'Rollbar', 'Error tracking'],
  ['nr-data.net', 'New Relic', 'Monitoring'],
  ['newrelic.com', 'New Relic', 'Monitoring'],
  ['datadoghq.com', 'Datadog', 'Monitoring'],
  ['datadoghq.eu', 'Datadog', 'Monitoring'],
  ['browser-intake-datadoghq.com', 'Datadog', 'Monitoring'],

  // A/B testing
  ['optimizely.com', 'Optimizely', 'A/B testing'],
  ['vwo.com', 'VWO', 'A/B testing'],
  ['visualwebsiteoptimizer.com', 'VWO', 'A/B testing'],
  ['abtasty.com', 'AB Tasty', 'A/B testing'],
  ['launchdarkly.com', 'LaunchDarkly', 'Feature flags'],

  // Marketing & CRM
  ['hubspot.com', 'HubSpot', 'Marketing'],
  ['hs-analytics.net', 'HubSpot', 'Analytics'],
  ['hs-scripts.com', 'HubSpot', 'Marketing'],
  ['hsforms.com', 'HubSpot', 'Marketing'],
  ['hubapi.com', 'HubSpot', 'Marketing'],
  ['marketo.net', 'Adobe Marketo', 'Marketing'],
  ['mktoresp.com', 'Adobe Marketo', 'Marketing'],
  ['pardot.com', 'Salesforce Pardot', 'Marketing'],
  ['exacttarget.com', 'Salesforce Marketing Cloud', 'Marketing'],
  ['list-manage.com', 'Mailchimp', 'Marketing'],
  ['chimpstatic.com', 'Mailchimp', 'Marketing'],
  ['klaviyo.com', 'Klaviyo', 'Marketing'],
  ['useinsider.com', 'Insider', 'Marketing'],
  ['gravatar.com', 'Gravatar', 'Avatars'],

  // Support chat
  ['intercom.io', 'Intercom', 'Support chat'],
  ['intercomcdn.com', 'Intercom', 'Support chat'],
  ['intercomassets.com', 'Intercom', 'Support chat'],
  ['zendesk.com', 'Zendesk', 'Support chat'],
  ['zdassets.com', 'Zendesk', 'Support chat'],
  ['drift.com', 'Drift', 'Support chat'],
  ['driftt.com', 'Drift', 'Support chat'],
  ['crisp.chat', 'Crisp', 'Support chat'],
  ['tawk.to', 'tawk.to', 'Support chat'],
  ['livechatinc.com', 'LiveChat', 'Support chat'],
  ['freshworks.com', 'Freshworks', 'Support chat'],
  ['olark.com', 'Olark', 'Support chat'],

  // Consent banners
  ['cookielaw.org', 'OneTrust', 'Consent'],
  ['onetrust.com', 'OneTrust', 'Consent'],
  ['cookiebot.com', 'Cookiebot', 'Consent'],
  ['consentmanager.net', 'consentmanager', 'Consent'],
  ['usercentrics.eu', 'Usercentrics', 'Consent'],
  ['trustarc.com', 'TrustArc', 'Consent'],
  ['didomi.io', 'Didomi', 'Consent'],

  // Payments
  ['stripe.com', 'Stripe', 'Payments'],
  ['stripe.network', 'Stripe', 'Payments'],
  ['paypal.com', 'PayPal', 'Payments'],
  ['paypalobjects.com', 'PayPal', 'Payments'],
  ['braintreegateway.com', 'Braintree (PayPal)', 'Payments'],
  ['adyen.com', 'Adyen', 'Payments'],
  ['klarna.com', 'Klarna', 'Payments'],
  ['iyzipay.com', 'iyzico', 'Payments'],

  // Fraud & bot protection, fingerprinting
  ['hcaptcha.com', 'hCaptcha', 'Bot protection'],
  ['challenges.cloudflare.com', 'Cloudflare Turnstile', 'Bot protection'],
  ['arkoselabs.com', 'Arkose Labs', 'Bot protection'],
  ['perimeterx.net', 'HUMAN', 'Bot protection'],
  ['px-cdn.net', 'HUMAN', 'Bot protection'],
  ['fpjs.io', 'Fingerprint', 'Fingerprinting'],
  ['fingerprint.com', 'Fingerprint', 'Fingerprinting'],
  ['sift.com', 'Sift', 'Fraud detection'],
  ['siftscience.com', 'Sift', 'Fraud detection'],
  ['forter.com', 'Forter', 'Fraud detection'],

  // CDNs
  ['cloudflare.com', 'Cloudflare', 'CDN'],
  ['jsdelivr.net', 'jsDelivr', 'CDN'],
  ['unpkg.com', 'unpkg', 'CDN'],
  ['akamaihd.net', 'Akamai', 'CDN'],
  ['akamaized.net', 'Akamai', 'CDN'],
  ['fastly.net', 'Fastly', 'CDN'],
  ['typekit.net', 'Adobe Fonts', 'Fonts'],
  ['vimeo.com', 'Vimeo', 'Video'],
  ['vimeocdn.com', 'Vimeo', 'CDN']
];

// Categories that exist mainly to watch or profile you.
const OL_TRACKING_CATEGORIES = new Set([
  'Advertising', 'Analytics', 'Session replay', 'Data pipeline', 'Data broker',
  'Identity broker', 'Attribution', 'Tag manager', 'Fingerprinting', 'Marketing', 'A/B testing'
]);

const OL_TRACKER_MAP = new Map(OL_TRACKERS.map(([d, c, cat]) => [d, { company: c, category: cat }]));

// Some companies serve trackers from their main domain; the path tells them apart.
const OL_PATH_RULES = [
  ['facebook.com', /^\/tr\b/, 'Meta Pixel', 'Advertising'],
  ['google.com', /^\/(pagead|ads|ccm)\b/, 'Google Ads', 'Advertising'],
  ['linkedin.com', /^\/(px|li\/track)\b/, 'LinkedIn Ads', 'Advertising'],
  ['bing.com', /^\/action\b/, 'Microsoft Ads', 'Advertising'],
  ['twitter.com', /^\/i\/adsct\b/, 'X Ads', 'Advertising']
];

// Look up a hostname: tries "a.b.c.com", then "b.c.com", "c.com", …
function olLookupHost(hostname, path) {
  if (!hostname) return null;
  if (path) {
    for (const [dom, re, company, category] of OL_PATH_RULES) {
      if ((hostname === dom || hostname.endsWith('.' + dom)) && re.test(path)) return { company, category };
    }
  }
  const p = hostname.toLowerCase().split('.');
  for (let i = 0; i < p.length - 1; i++) {
    const hit = OL_TRACKER_MAP.get(p.slice(i).join('.'));
    if (hit) return hit;
  }
  return null;
}
