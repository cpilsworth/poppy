import {
  callGate, gateNote, readRows, total,
} from '../../scripts/gate.js';

const STEPS = ['Ordered', 'Packed', 'Dispatched', 'Delivered'];

/**
 * Order summary. Two-column rows: Order | O42, Status | Dispatched, then any
 * other details (Placed, Delivery, Items, Total...) shown in authored order.
 * Calls GET /api/orders/{order} and shows the gate's decision.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const order = rows.get('order')?.textContent.trim() || '';
  block.replaceChildren();
  if (!order) return;
  const result = await callGate('GET', `/api/orders/${encodeURIComponent(order)}`);
  if (result.outcome !== 'allowed') {
    block.append(gateNote(result));
    return;
  }
  const currentOrder = result.data.order;
  const status = currentOrder?.status || rows.get('status')?.textContent.trim() || '';

  const summary = document.createElement('div');
  summary.className = 'order-detail-summary';
  const heading = document.createElement('p');
  heading.className = 'order-detail-ref';
  heading.textContent = 'Order status';
  summary.append(heading);
  if (status) {
    const badge = document.createElement('p');
    badge.className = 'order-detail-status';
    badge.textContent = status;
    summary.append(badge);
  }

  // progress tracker, when the status is one of the known steps
  const current = STEPS.findIndex((s) => s.toLowerCase() === status.toLowerCase());
  let progress;
  if (current >= 0) {
    progress = document.createElement('ol');
    progress.className = 'order-detail-progress';
    progress.setAttribute('aria-label', 'Order progress');
    STEPS.forEach((step, i) => {
      const li = document.createElement('li');
      li.textContent = step;
      if (i < current) li.className = 'done';
      if (i === current) {
        li.className = 'current';
        li.setAttribute('aria-current', 'step');
      }
      progress.append(li);
    });
  }

  const details = document.createElement('dl');
  if (currentOrder) {
    const values = {
      Placed: currentOrder.placed, Items: currentOrder.item, Total: total(currentOrder),
    };
    Object.entries(values).forEach(([key, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      dd.textContent = value;
      details.append(dt, dd);
    });
  } else {
    rows.forEach((value, key) => {
      if (key === 'order' || key === 'status') return;
      const dt = document.createElement('dt');
      dt.textContent = value.previousElementSibling.textContent.trim();
      const dd = document.createElement('dd');
      dd.append(...value.childNodes);
      details.append(dt, dd);
    });
  }

  block.replaceChildren(...[summary, progress, details].filter(Boolean));

  block.append(gateNote(result, {
    allowed: `You can view order ${order} because it belongs to your account.`,
    missing: `Order ${order} is not linked to your account.`,
    login: 'Sign in to see this order.',
  }));
}
