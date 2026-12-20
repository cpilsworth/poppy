import { callGate, gateNote, readRows } from '../../scripts/gate.js';

/**
 * Cancellation request form. Two-column rows:
 *   Order | O42
 *   Reasons | bulleted list of reasons
 *   Confirm | text of the confirmation checkbox
 *   Button | button label
 *   Pending | message shown when the gate answers 202 (waiting for confirmation)
 * Sends POST /api/orders/{order}/cancel and shows the gate's decision.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const order = text('order', '');
  const reasons = [...(rows.get('reasons')?.querySelectorAll('li') || [])]
    .map((li) => li.textContent.trim()).filter(Boolean);
  const pending = text('pending', '');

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
  boxLabel.textContent = text('confirm', `I want to cancel order ${order}.`);
  confirm.append(box, boxLabel);
  form.append(confirm);

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'button primary';
  submit.textContent = text('button', 'Request cancellation');
  form.append(submit);

  const result = document.createElement('div');
  result.className = 'order-cancellation-result';
  result.setAttribute('aria-live', 'polite');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    submit.textContent = 'Sending…';
    const reason = form.elements.reason?.value;
    const path = `/api/orders/${encodeURIComponent(order)}/cancel`;
    const decision = await callGate('POST', path, reason ? { reason } : {});
    result.replaceChildren(gateNote(decision, {
      pending: pending || undefined,
      allowed: `Cancellation of order ${order} is confirmed.`,
      missing: `Order ${order} is not linked to your account.`,
      login: 'Sign in again to cancel this order.',
    }));
    if (decision.outcome === 'pending' && decision.data.approval) {
      const review = document.createElement('a');
      review.href = '/account/security';
      review.className = 'button primary';
      review.textContent = 'Review cancellation';
      result.append(review);
      review.focus();
    }
    if (['pending', 'allowed'].includes(decision.outcome)) {
      const done = decision.outcome === 'pending' ? 'Waiting for confirmation' : 'Cancelled';
      submit.textContent = done;
      form.querySelectorAll('select, input').forEach((el) => { el.disabled = true; });
    } else {
      submit.disabled = false;
      submit.textContent = text('button', 'Request cancellation');
    }
  });

  block.replaceChildren(form, result);
}
