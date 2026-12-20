import { callGate, gateNote, total } from '../../scripts/gate.js';

/**
 * Customer order list, rendered as a table with its own header row.
 * One row per order: order link | date placed | status | total.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = [...block.children];
  block.replaceChildren();
  const result = await callGate('GET', '/api/orders/O42');
  if (result.outcome !== 'allowed') {
    block.append(gateNote(result));
    return;
  }
  const { order } = result.data;
  if (order) {
    const row = document.createElement('div');
    const ref = document.createElement('div');
    const link = document.createElement('a');
    link.href = '/orders/o42';
    link.textContent = order.id;
    ref.append(link);
    row.append(ref);
    [order.placed, order.status, total(order)].forEach((value) => {
      const cell = document.createElement('div');
      cell.textContent = value;
      row.append(cell);
    });
    rows.splice(0, rows.length, row);
  }
  const table = document.createElement('table');
  const head = document.createElement('thead');
  head.innerHTML = '<tr><th scope="col">Order</th><th scope="col">Placed</th><th scope="col">Status</th><th scope="col">Total</th></tr>';
  const body = document.createElement('tbody');

  rows.forEach((row) => {
    const cells = [...row.children];
    if (!cells.length) return;
    const tr = document.createElement('tr');
    for (let i = 0; i < 4; i += 1) {
      const cell = document.createElement(i === 0 ? 'th' : 'td');
      if (i === 0) cell.scope = 'row';
      const source = cells[i];
      if (source) {
        const link = source.querySelector('a');
        if (link) cell.append(link);
        else cell.textContent = source.textContent.trim();
      }
      if (i === 2) {
        const slug = cell.textContent.trim().toLowerCase().replace(/[^a-z]+/g, '-');
        cell.className = `order-history-status ${slug}`;
      }
      if (i === 3) cell.className = 'order-history-total';
      tr.append(cell);
    }
    body.append(tr);
  });

  table.append(head, body);
  block.replaceChildren(table);
}
