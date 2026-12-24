import {
  callGate, gateNote, readRows, emptyState, orderRefFromPath, orderHref,
  formatMoney, formatDate, orderItems,
} from '../../scripts/gate.js';

const STEPS = ['Ordered', 'Packed', 'Dispatched', 'Delivered'];
const CANCELLABLE = ['ordered', 'packed', 'pending', 'processing'];

/**
 * One order, loaded from GET /api/orders/{ref}; the reference comes from the
 * page URL (/orders/{ref}). Everything shown about the order is API data.
 * Optional authored rows (wording only):
 *   Empty  | text shown when the API returns no order
 *   Cancel | label of the cancel link, shown only while the order can be cancelled
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const empty = text('empty', 'We could not load this order. Check the link, or find the order in your orders.');
  const cancelLabel = text('cancel', 'Cancel this order');
  block.replaceChildren();

  const ref = orderRefFromPath();
  if (!ref) {
    block.append(emptyState(empty));
    return;
  }

  const result = await callGate('GET', `/api/orders/${encodeURIComponent(ref)}`);
  const order = result.data?.order;
  if (!order?.id) {
    block.append(emptyState(empty));
    if (result.outcome !== 'allowed') {
      block.append(gateNote(result, {
        missing: 'This order is not linked to your account.',
        login: 'Sign in to see this order.',
      }));
    }
    return;
  }

  const status = order.status || '';
  const summary = document.createElement('div');
  summary.className = 'order-detail-summary';
  const heading = document.createElement('h2');
  heading.className = 'order-detail-ref';
  heading.textContent = `Order ${order.id}`;
  summary.append(heading);
  if (status) {
    const badge = document.createElement('p');
    badge.className = 'order-detail-status';
    badge.textContent = status;
    summary.append(badge);
  }
  block.append(summary);

  const current = STEPS.findIndex((s) => s.toLowerCase() === status.toLowerCase());
  if (current >= 0) {
    const progress = document.createElement('ol');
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
    block.append(progress);
  }

  const details = document.createElement('dl');
  const add = (label, value) => {
    if (!value || (Array.isArray(value) && !value.length)) return;
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    if (Array.isArray(value) && value.length > 1) {
      const ul = document.createElement('ul');
      value.forEach((v) => { const li = document.createElement('li'); li.textContent = v; ul.append(li); });
      dd.append(ul);
    } else dd.textContent = Array.isArray(value) ? value[0] : value;
    details.append(dt, dd);
  };
  add('Placed', formatDate(order.placed));
  add(orderItems(order).length > 1 ? 'Items' : 'Item', orderItems(order));
  add('Delivery', order.delivery);
  add('Total', formatMoney(order.totalMinor, order.currency));
  if (details.children.length) block.append(details);

  if (CANCELLABLE.includes(status.toLowerCase())) {
    const p = document.createElement('p');
    p.className = 'order-detail-actions';
    const a = document.createElement('a');
    a.className = 'button secondary';
    a.href = orderHref(order, '/cancel');
    a.textContent = cancelLabel;
    p.append(a);
    block.append(p);
  }
}
