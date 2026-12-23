import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../../../pay/' + name, import.meta.url), 'utf8');
const checkout = source('checkout.js').replace(/^import .*;$/m, '');
const measurement = source('measurement.js');
const origin = 'https://tikteam.live';
const txn = 'txn_' + 'a'.repeat(26);
const other = 'txn_' + 'b'.repeat(26);
const paid = {
  status: 'completed', transaction_id: txn, currency_code: 'USD',
  totals: { total: 15.75, discount: 5, balance: 0 }, recurring_totals: { total: 30 },
  payment: { method_details: { type: 'card' } }, customer: { email: 'buyer@example.com' }
};

async function simulate(events, id = txn, cryptoAvailable = true) {
  let emit;
  const messages = [], frames = [], sdk = [], status = {};
  const window = {
    location: { href: origin + '/pay/?_ptxn=' + id + '#lang=en' },
    TikTeamPaddleToken: 'live_' + 'a'.repeat(24), setTimeout() {},
    Paddle: { Initialize(options) { emit = options.eventCallback; } }
  };
  window.self = window.top = window;
  const document = {
    documentElement: { dataset: {} }, getElementById: () => status,
    createElement: tag => ({
      tag, setAttribute(key, value) { this[key] = value; },
      addEventListener(key, fn) { this[key] = fn; },
      contentWindow: { postMessage(value) { messages.push({ ...value }); } }
    }),
    head: { appendChild(s) { sdk.push(s.src); s.onload(); } },
    body: { appendChild(frame) { frames.push(frame); frame.load(); } }
  };
  const crypto = cryptoAvailable ? { subtle: { digest(algorithm, bytes) {
    assert.equal(algorithm, 'SHA-256');
    return createHash('sha256').update(bytes).digest();
  } } } : undefined;
  runInNewContext(checkout, { window, document, crypto, TextEncoder, URL, languages: [{ code: 'en' }] });
  assert.deepEqual(sdk, ['https://cdn.paddle.com/paddle/v2/paddle.js']);
  for (const event of events) emit(event);
  await new Promise(resolve => setImmediate(resolve));
  return { messages, frames, status: status.textContent };
}

const complete = (updates = {}) => ({ name: 'checkout.completed', data: { ...paid, ...updates } });

test('Opening, canceling, failing, wrong order and unpaid or invalid amounts do not load Ads', async () => {
  const events = ['checkout.loaded', 'checkout.closed', 'checkout.error', 'checkout.payment.failed']
    .map(name => ({ name, data: paid }));
  events.push({ name: 'checkout.completed' }, complete({ status: 'past_due' }),
    complete({ transaction_id: other }), complete({ currency_code: 'US' }),
    complete({ payment: { method_details: { type: 'none' } } }));
  for (const total of [0, -1, '15.75', NaN, Infinity, null]) events.push(complete({ totals: { total } }));
  assert.equal((await simulate(events)).frames.length, 0);
});

test('A completed checkout posts only order value, currency and one stable, opaque ID', async () => {
  const { messages, frames } = await simulate([complete(), complete()]);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].src, '/pay/measurement.html');
  assert.equal(frames[0].sandbox, 'allow-scripts');
  assert.equal(frames[0].referrerPolicy, 'no-referrer');
  const order = messages[0].order;
  assert.match(order, /^[0-9a-f]{64}$/);
  assert.deepEqual(messages, [{ value: 15.75, currency: 'USD', order }]);
  assert.deepEqual((await simulate([complete()])).messages, messages);
  const next = await simulate([complete({ status: 'paid', currency_code: 'EUR', transaction_id: other })], other);
  assert.notEqual(next.messages[0].order, order);
  assert.equal(next.messages[0].currency, 'EUR');
});

test('Measurement failure does not change Paddle checkout status', async () => {
  const result = await simulate([complete()], txn, false);
  assert.equal(result.frames.length, 0);
  assert.match(result.status, /Платёж отправлен на проверку/);
});

function loadFrame(direct = false) {
  const scripts = [], parent = {}, window = { parent, top: parent, origin: 'null' };
  if (direct) window.top = window;
  const document = {
    get cookie() { throw new Error('sandbox'); },
    createElement: () => ({}), head: { appendChild(tag) { scripts.push(tag.src); } }
  };
  let receive;
  window.addEventListener = (_, handler) => { receive = handler; };
  window.removeEventListener = () => { receive = undefined; };
  runInNewContext(measurement, { window, document });
  return { window, document, scripts,
    post(data, overrides = {}) { receive?.({ source: parent, origin, data, ...overrides }); } };
}

test('Only valid messages from the checkout parent can start the conversion tag', () => {
  const data = { order: 'c'.repeat(64), currency: 'EUR', value: 12.5 };
  const direct = loadFrame(true);
  direct.post(data);
  assert.deepEqual(direct.scripts, []);
  const frame = loadFrame();
  frame.post(data, { origin: 'https://example.com' });
  frame.post(data, { source: {} });
  frame.post({ ...data, order: txn });
  frame.post({ ...data, currency: 'invalid' });
  frame.post({ ...data, value: 0 });
  assert.deepEqual(frame.scripts, []);
  frame.post(data);
  frame.post(data);
  assert.deepEqual(frame.scripts, ['https://www.googletagmanager.com/gtag/js?id=AW-18652446311']);
  frame.document.cookie = 'sample=1';
  assert.equal(frame.document.cookie, '');
  const layer = frame.window.dataLayer;
  assert.equal(layer[0][0], 'consent');
  assert.equal(layer[0][2].ad_storage, 'denied');
  const events = layer.filter(args => args[0] === 'event');
  assert.equal(events.length, 1);
  assert.equal(events[0][1], 'conversion');
  assert.deepEqual({ ...events[0][2] }, {
    send_to: 'AW-18652446311/nVV1COz5i9MdEOf8lr5F',
    currency: 'EUR', value: 12.5, transaction_id: data.order
  });
});
