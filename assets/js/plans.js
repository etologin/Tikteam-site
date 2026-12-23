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
