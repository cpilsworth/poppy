import {
  callGate, gateNote, readRows, emptyState, orderHref, formatMoney, formatDate,
} from '../../scripts/gate.js';

/**
 * The signed-in customer's orders, loaded from GET /api/orders.
 * Expects { orders: [{ id, status, placed, totalMinor, currency, href? }] }.
 * Optional authored rows (wording only, never order data):
 *   Empty | text shown when the API returns no orders
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const empty = rows.get('empty')?.textContent.trim()
    || 'You have no orders to show yet.';
  block.replaceChildren();

  const result = await callGate('GET', '/api/orders');
  const orders = Array.isArray(result.data?.orders) ? result.data.orders : [];

  if (!orders.length) {
    block.append(emptyState(empty));
    if (!['allowed', 'missing'].includes(result.outcome)) block.append(gateNote(result));
    return;
  }

  const table = document.createElement('table');
  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  ['Order', 'Placed', 'Status', 'Total'].forEach((label) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    headRow.append(th);
  });
  head.append(headRow);
  const body = document.createElement('tbody');
  orders.forEach((order) => {
    if (!order?.id) return;
    const tr = document.createElement('tr');
    const ref = document.createElement('th');
    ref.scope = 'row';
    const link = document.createElement('a');
    link.href = orderHref(order);
    link.textContent = order.id;
    ref.append(link);
    const placed = document.createElement('td');
    placed.textContent = formatDate(order.placed);
    const status = document.createElement('td');
    status.textContent = order.status || '';
    status.className = `order-history-status ${String(order.status || '').toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const total = document.createElement('td');
    total.className = 'order-history-total';
    total.textContent = formatMoney(order.totalMinor, order.currency);
    tr.append(ref, placed, status, total);
    body.append(tr);
  });
  table.append(head, body);
  block.append(table);
}
