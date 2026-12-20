/**
 * Customer order list, rendered as a table with its own header row.
 * One row per order: order link | date placed | status | total.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const table = document.createElement('table');
  const head = document.createElement('thead');
  head.innerHTML = '<tr><th scope="col">Order</th><th scope="col">Placed</th><th scope="col">Status</th><th scope="col">Total</th></tr>';
  const body = document.createElement('tbody');

  [...block.children].forEach((row) => {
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
