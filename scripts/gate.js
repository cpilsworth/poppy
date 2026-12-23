/*
 * Calls to the pa-oauth-gate Worker that sits in front of this site.
 *
 * The Worker answers /api/* itself. A decision always has a rule, and an
 * allowed read also carries the data, for example
 *   GET /api/orders/O42 → { rule: 'D11', decision: 'allow',
 *     order: { id, status, item, currency, totalMinor, placed } }
 * Blocks render only what the API returns. Authored content supplies wording,
 * never order data, so nothing about an order is hard-coded in the pages.
 */

const LOGOUT_PATH = '/.auth/logout';

/**
 * Calls a same-origin gate API.
 * @param {string} method HTTP method
 * @param {string} path API path, e.g. `/api/orders/O42`
 * @param {object} [body] JSON body for POST requests
 * @returns {Promise<{method: string, path: string, status: number, data: object|null,
 *   outcome: string}>}
 */
export async function callGate(method, path, body) {
  const init = {
    method,
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  };
  if (body) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let status = 0;
  let data = null;
  try {
    const resp = await fetch(path, init);
    ({ status } = resp);
    if ((resp.headers.get('content-type') || '').includes('json')) {
      data = await resp.json();
    }
  } catch {
    return {
      method, path, status, data, outcome: 'error',
    };
  }

  let outcome = 'error';
  if (!data) outcome = 'offline';
  else if (status === 200 && data.decision === 'allow') outcome = 'allowed';
  else if (status === 202 && data.decision === 'approval_required') outcome = 'pending';
  else if (status === 401) outcome = 'login';
  else if (status === 403 && data.error === 'mfa_required') outcome = 'mfa';
  else if (status === 403) outcome = 'denied';
  else if (status === 404) outcome = 'missing';
  else if (status === 503) outcome = 'unavailable';
  return {
    method, path, status, data, outcome,
  };
}

/**
 * Builds a sign-out form. The gate only accepts a same-origin POST.
 * @param {string} [label] Button text
 * @param {string} [className] Button class
 * @returns {HTMLFormElement}
 */
export function signOutForm(label = 'Sign out', className = '') {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = LOGOUT_PATH;
  const button = document.createElement('button');
  button.type = 'submit';
  button.textContent = label;
  if (className) button.className = className;
  form.append(button);
  return form;
}

const MESSAGES = {
  allowed: 'Access allowed.',
  pending: 'Your request is waiting for confirmation. Nothing changes until it is confirmed.',
  login: 'Your sign-in has ended. Reload the page to sign in again.',
  mfa: 'This needs a recent multi-factor sign-in (in the last 5 minutes).',
  denied: 'You are not allowed to do this.',
  missing: 'We could not find this on your account.',
  unavailable: 'This service is not available at the moment. Try again later.',
  offline: 'The access gate is not running on this host, so account details cannot be loaded here.',
  error: 'Something went wrong. Try again later.',
};

/**
 * Describes a gate decision for the customer, with the technical detail below it.
 * @param {object} result Result of callGate
 * @param {object} [overrides] Messages that replace the defaults, keyed by outcome
 * @returns {HTMLElement}
 */
export function gateNote(result, overrides = {}) {
  const note = document.createElement('div');
  note.className = `gate-note ${result.outcome}`;
  note.setAttribute('role', 'status');

  const message = document.createElement('p');
  message.textContent = overrides[result.outcome] || MESSAGES[result.outcome];
  note.append(message);

  if (result.outcome === 'mfa') {
    const next = document.createElement('p');
    const step = signOutForm('Verify your identity');
    const path = window.location.pathname.replace(/\/$/, '');
    step.action = `/.auth/step-up?returnTo=${encodeURIComponent(path)}`;
    next.append(step);
    note.append(next);
  }

  const call = document.createElement('p');
  call.className = 'gate-note-call';
  const code = document.createElement('code');
  const detail = result.data ? [result.data.rule, result.data.decision || result.data.error]
    .filter(Boolean).join(' ') : 'no gate response';
  code.textContent = `${result.method} ${result.path} → ${result.status || 'failed'} ${detail}`;
  call.append(code);
  note.append(call);
  return note;
}

/**
 * Reads a two-column block (key | value) into a map keyed by the lower-case key.
 * @param {Element} block The block element
 * @returns {Map<string, Element>} The value cells
 */
export function readRows(block) {
  const rows = new Map();
  [...block.children].forEach((row) => {
    const [key, value] = row.children;
    if (!key || !value) return;
    rows.set(key.textContent.trim().toLowerCase(), value);
  });
  return rows;
}

/**
 * Order reference from the page URL: /orders/{ref} or /orders/{ref}/cancel.
 * Page names are lower case in the content store; references are upper case.
 * @param {string} [pathname] Defaults to the current page
 * @returns {string} The reference, or '' when the URL has none
 */
export function orderRefFromPath(pathname = window.location.pathname) {
  const match = pathname.match(/\/orders\/([a-z0-9_-]{1,32})(?:\/cancel)?\/?$/i);
  return match ? match[1].toUpperCase() : '';
}

/**
 * Page for one order. Uses the link the API gives, else the site's order URL.
 * @param {object} order Order from the API
 * @param {string} [suffix] e.g. '/cancel'
 * @returns {string}
 */
export function orderHref(order, suffix = '') {
  if (!suffix && order.href) return order.href;
  return `/orders/${encodeURIComponent(String(order.id).toLowerCase())}${suffix}`;
}

/**
 * Formats an amount in minor units (pence) for the order currency.
 * @param {number} minor Amount in minor units
 * @param {string} [currency] ISO 4217 code
 * @returns {string}
 */
export function formatMoney(minor, currency = 'GBP') {
  if (!Number.isFinite(minor)) return '';
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

/**
 * Formats an ISO date (2026-12-18) as 18 December 2026.
 * @param {string} iso Date string
 * @returns {string}
 */
export function formatDate(iso) {
  const date = new Date(`${iso}`.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (!iso || Number.isNaN(date.getTime())) return iso || '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(date);
}

/**
 * Item lines of an order: `items` (strings or { name, quantity, totalMinor })
 * or the single `item` the demo API returns.
 * @param {object} order Order from the API
 * @returns {string[]}
 */
export function orderItems(order) {
  const list = Array.isArray(order.items) ? order.items : [order.item].filter(Boolean);
  return list.map((it) => {
    if (typeof it === 'string') return it;
    const qty = it.quantity > 1 ? `${it.quantity} × ` : '';
    const price = Number.isFinite(it.totalMinor) ? ` — ${formatMoney(it.totalMinor, order.currency)}` : '';
    return `${qty}${it.name || it.title || ''}${price}`;
  }).filter(Boolean);
}

/**
 * Placeholder shown where order data would be when the API returns none.
 * @param {string} message Customer-facing text
 * @returns {HTMLElement}
 */
export function emptyState(message) {
  const p = document.createElement('p');
  p.className = 'order-empty';
  p.textContent = message;
  return p;
}
