(() => {
  // Inert on direct visits, in other origins' frames and outside the checkout sandbox.
  if (window === window.top || window.parent !== window.top || window.origin !== 'null') return;

  function receive(event) {
    if (event.source !== window.parent || event.origin !== 'https://tikteam.live') return;
    const { value, currency, order } = event.data ?? {};
    if (!Number.isFinite(value) || value <= 0 ||
        typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) ||
        typeof order !== 'string' || !/^[a-f0-9]{64}$/.test(order)) return;
    window.removeEventListener('message', receive);
    // The sandbox denies cookies. Some versions of gtag abort measurement if even a
    // read throws a SecurityError. Expose an empty, non-persistent cookie jar here.
    try { void document.cookie; } catch {
      Object.defineProperty(document, 'cookie', { get: () => '', set: () => {} });
    }
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag('consent', 'default', {
      ad_storage: 'denied', analytics_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied'
    });
    gtag('js', new Date());
    gtag('config', 'AW-18652446311', { send_page_view: false });
    gtag('event', 'conversion', {
      send_to: 'AW-18652446311/nVV1COz5i9MdEOf8lr5F',
      value, currency, transaction_id: order
    });
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=AW-18652446311';
    document.head.appendChild(tag);
  }
  window.addEventListener('message', receive);
})();
