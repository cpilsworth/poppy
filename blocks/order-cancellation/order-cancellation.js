import {
  callGate, gateNote, readRows, emptyState, orderRefFromPath, orderHref,
  formatMoney, orderItems,
} from '../../scripts/gate.js';

const CANCELLABLE = ['ordered', 'packed', 'pending', 'processing'];

/**
 * Cancellation request for the order in the page URL (/orders/{ref}/cancel).
 * Loads the order with GET /api/orders/{ref}, then sends
 * POST /api/orders/{ref}/cancel. The ticked box on this page is the customer's
 * confirmation, so their own request is then confirmed here. If the order has
 * changed since it was shown, it waits for review at /account/security instead.
 * Authored rows hold wording only, never order data:
 *   Reasons | bulleted list of reasons
 *   Button  | button label
 *   Pending | message shown when the gate answers 202 (waiting for confirmation)
 *   Empty   | text shown when the API returns no order
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const reasons = [...(rows.get('reasons')?.querySelectorAll('li') || [])]
    .map((li) => li.textContent.trim()).filter(Boolean);
  const pending = text('pending', '');
  const buttonLabel = text('button', 'Cancel order');
  const empty = text('empty', 'We could not load this order, so it cannot be cancelled here. Find it in your orders, or contact us.');
  block.replaceChildren();

  const ref = orderRefFromPath();
  const loaded = ref
    ? await callGate('GET', `/api/orders/${encodeURIComponent(ref)}`)
    : null;
  const order = loaded?.data?.order;
  if (!order?.id) {
    block.append(emptyState(empty));
    if (loaded && loaded.outcome !== 'allowed') {
      block.append(gateNote(loaded, {
        missing: 'This order is not linked to your account.',
        login: 'Sign in to cancel this order.',
      }));
    }
    return;
  }

  const total = formatMoney(order.totalMinor, order.currency);
  const back = document.createElement('p');
  back.className = 'order-cancellation-back';
  const backLink = document.createElement('a');
  backLink.href = orderHref(order);
  backLink.textContent = `← Order ${order.id}`;
  back.append(backLink);

  const summary = document.createElement('p');
  summary.className = 'order-cancellation-summary';
  summary.textContent = [`Order ${order.id}`, orderItems(order).join(', '), total, order.status]
    .filter(Boolean).join(' · ');
  block.append(back, summary);

  if (!CANCELLABLE.includes(String(order.status || '').toLowerCase())) {
    block.append(emptyState(`Order ${order.id} is ${String(order.status || 'closed').toLowerCase()}, so it can no longer be cancelled.`));
    return;
  }

  const form = document.createElement('form');
  if (reasons.length) {
    const label = document.createElement('label');
    label.htmlFor = 'cancel-reason';
    label.textContent = 'Why are you cancelling?';
    const select = document.createElement('select');
    select.id = 'cancel-reason';
    select.name = 'reason';
    select.required = true;
    select.append(new Option('Choose a reason', ''));
    reasons.forEach((r) => select.append(new Option(r, r)));
    const field = document.createElement('div');
    field.className = 'order-cancellation-field';
    field.append(label, select);
    form.append(field);
  }

  const confirm = document.createElement('div');
  confirm.className = 'order-cancellation-confirm';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.id = 'cancel-confirm';
  box.name = 'confirm';
  box.required = true;
  const boxLabel = document.createElement('label');
  boxLabel.htmlFor = 'cancel-confirm';
  boxLabel.textContent = total
    ? `I want to cancel order ${order.id} and get a refund of ${total}.`
    : `I want to cancel order ${order.id}.`;
  confirm.append(box, boxLabel);
  form.append(confirm);

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'button primary';
  submit.textContent = buttonLabel;
  form.append(submit);

  const result = document.createElement('div');
  result.className = 'order-cancellation-result';
  result.setAttribute('aria-live', 'polite');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    submit.textContent = 'Cancelling…';
    const reason = form.elements.reason?.value;
    let decision = await callGate('POST', `/api/orders/${encodeURIComponent(order.id)}/cancel`, reason ? { reason } : {});
    const approval = decision.data?.approval;
    const confirming = decision.outcome === 'pending'
      && approval?.requestedBy === 'direct'
      && JSON.stringify(approval.order) === JSON.stringify(order);
    if (confirming) {
      decision = await callGate('POST', '/api/account/security', { kind: 'approve', id: approval.id });
    }
    // After confirming, only a refused sign-in proves that nothing reached the shop.
    const uncertain = confirming && !['allowed', 'mfa', 'login'].includes(decision.outcome);
    const now = decision.data?.order;
    result.replaceChildren(gateNote(decision, {
      pending: pending || undefined,
      allowed: now?.status ? `Order ${now.id || order.id} is now ${now.status.toLowerCase()}.` : `Cancellation of order ${order.id} is confirmed.`,
      missing: `Order ${order.id} is not linked to your account.`,
      login: 'Sign in again to cancel this order.',
      ...(uncertain && {
        [decision.outcome]: `We could not confirm that order ${order.id} was cancelled. Check its status before trying again.`,
      }),
    }));
    if (uncertain) {
      const check = document.createElement('a');
      check.href = orderHref(order);
      check.textContent = `Check order ${order.id}`;
      result.append(check);
    }
    if (decision.outcome === 'pending') {
      const review = document.createElement('a');
      review.href = '/account/security';
      review.textContent = 'Review cancellation';
      result.append(review);
    }
    if (uncertain || ['pending', 'allowed'].includes(decision.outcome)) {
      if (uncertain) submit.textContent = 'Not confirmed';
      else submit.textContent = decision.outcome === 'pending' ? 'Waiting for confirmation' : 'Cancelled';
      form.querySelectorAll('select, input').forEach((el) => { el.disabled = true; });
    } else {
      submit.disabled = false;
      submit.textContent = buttonLabel;
    }
  });

  block.append(form, result);
}
