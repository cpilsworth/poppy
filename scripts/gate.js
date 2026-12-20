// Same-origin gate decisions and optional synthetic retail data.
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
    cache: 'no-store',
    redirect: 'error',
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
  else if (status === 409) outcome = 'changed';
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
  changed: 'This request is no longer current. Refresh to see the latest order status.',
  unavailable: 'This service is not available at the moment. Try again later.',
  offline: 'Order and account data are available only through the sign-in service.',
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
    const next = signOutForm('Verify your identity');
    const path = window.location.pathname.replace(/\/$/, '');
    next.action = `/.auth/step-up?returnTo=${encodeURIComponent(path)}`;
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

export function total(order) {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency', currency: order.currency,
  }).format(order.totalMinor / 100);
}
