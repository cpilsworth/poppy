import {
  callGate, gateNote, orderItems, formatMoney,
} from '../../scripts/gate.js';

const path = '/api/account/security';

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function button(label, action) {
  const control = element('button', label);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function expiry(timestamp) {
  return new Date(timestamp * 1000).toLocaleString('en-GB');
}

export default async function decorate(block) {
  const message = element('div', '');
  message.setAttribute('role', 'status');
  message.tabIndex = -1;
  const content = element('div', '');
  block.replaceChildren(message, content);

  async function render() {
    content.replaceChildren();
    const view = await callGate('GET', path);
    if (view.outcome !== 'allowed' || !Array.isArray(view.data.approvals)) {
      content.append(gateNote(view, { allowed: 'No order management service is connected.' }));
      return;
    }
    const { approvals, grants } = view.data;
    content.append(element('h2', 'Cancellation requests'));
    if (!approvals.length) content.append(element('p', 'No requests awaiting your decision.'));

    async function submit(command, success) {
      content.querySelectorAll('button').forEach((control) => { control.disabled = true; });
      message.textContent = 'Updating…';
      const result = await callGate('POST', path, command);
      if (result.outcome === 'allowed') {
        message.textContent = success;
      } else {
        message.replaceChildren(gateNote(result, { missing: 'This request is no longer available.' }));
      }
      message.focus();
      await render();
    }

    approvals.forEach(({
      id, order, client, reason, expires, grant,
    }) => {
      const panel = element('article', '');
      const who = client ? `Requested by ${client} (grant ${grant})` : 'Requested by you';
      panel.append(
        element('h3', `Cancel order ${order.id}?`),
        element('p', `${orderItems(order).join(', ')} · ${formatMoney(order.totalMinor, order.currency)} · ${order.status}`),
        element('p', who),
      );
      if (reason) panel.append(element('p', `Reason given — ${reason}`));
      panel.append(
        element('p', `Expires ${expiry(expires)}. Confirming requests cancellation from the shop.`),
        button(`Confirm cancellation of ${order.id}`, () => submit({ kind: 'approve', id }, `Order ${order.id} cancellation submitted.`)),
        button('Decline request', () => submit({ kind: 'deny', id }, 'Request declined.')),
      );
      content.append(panel);
    });

    content.append(element('h2', 'Connected agents'));
    if (!grants.length) content.append(element('p', 'No active connections.'));
    grants.forEach(({
      client, id, version, scopes, expires,
    }) => {
      const panel = element('article', '');
      const permissions = scopes.map((scope) => ({
        'orders:read': 'Read orders',
        'orders:cancel': 'Request cancellation with your confirmation',
      }[scope] || scope));
      const disconnect = button('Disconnect agent', () => {
        disconnect.hidden = true;
        const prompt = element('div', '');
        prompt.append(
          element('p', 'This ends access and removes pending requests for this connection.'),
          button('Confirm disconnect', () => submit({ kind: 'revoke', id, version }, 'Agent disconnected.')),
          button('Keep connected', () => {
            prompt.remove();
            disconnect.hidden = false;
            disconnect.focus();
          }),
        );
        panel.append(prompt);
        prompt.querySelector('button:last-child').focus();
      });
      panel.append(
        element('h3', client),
        element('p', `Grant ${id} · Expires ${expiry(expires)}`),
        element('p', permissions.join(' · ')),
        disconnect,
      );
      content.append(panel);
    });
    content.append(button('Refresh requests', render));
  }
  await render();
}
