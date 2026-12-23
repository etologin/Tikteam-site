// Estimate only. The account page remains the authority on prices, discounts and taxes.
(() => {
  const root = document.querySelector('#pricing');
  if (!root) return;
  const choices = [...root.querySelectorAll('.plan-select')];
  const estimate = root.querySelector('.plan-estimate');
  const total = estimate?.querySelector('output');
  if (!choices.length || !total) return;
  function update() {
    let sum = 0;
    for (const choice of choices) {
      const active = choice.getAttribute('aria-pressed') === 'true';
      choice.closest('.plan').classList.toggle('chosen', active);
      if (active) sum += Number(choice.value);
    }
    estimate.hidden = !sum;
    total.textContent = '$' + sum;
  }
  for (const choice of choices) {
    choice.hidden = false;
    choice.addEventListener('click', () => {
      choice.setAttribute('aria-pressed', String(choice.getAttribute('aria-pressed') !== 'true'));
      update();
    });
  }
  window.addEventListener('pageshow', update);
  update();
})();

// Match the first-purchase offer window on the subscriber service, in UTC+5.
(() => {
  const offers = [...document.querySelectorAll('[data-tikstart]')];
  if (!offers.length) return;
  const start = Date.parse('2026-12-23T00:00:00+05:00');
  const end = Date.parse('2027-02-01T00:00:00+05:00');
  const active = () => Date.now() >= start && Date.now() < end;
  let timer;
  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    for (const offer of offers) offer.hidden = !active();
    if (now < end) timer = setTimeout(refresh, Math.min(3600000, (now < start ? start : end) - now));
  }
  for (const offer of offers) {
    const button = offer.querySelector('button');
    const [copy, done] = button.querySelector('[aria-live]').children;
    let reset;
    button.addEventListener('click', async () => {
      if (!active()) return refresh();
      try {
        await navigator.clipboard.writeText('TIKSTART');
        copy.hidden = true;
        done.hidden = false;
        clearTimeout(reset);
        reset = setTimeout(() => { copy.hidden = false; done.hidden = true; }, 2300);
      } catch {
        // Selection lets the visitor copy manually if the browser denies clipboard access.
        const range = document.createRange();
        range.selectNodeContents(button.querySelector('b'));
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    });
  }
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
})();
