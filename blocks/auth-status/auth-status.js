import { getMetadata } from '../../scripts/aem.js';
import { signOutForm } from '../../scripts/gate.js';

/**
 * Sign-in and sign-out controls.
 * The gate has no login page: opening a protected page such as /account starts
 * the sign-in. Sign-out is a same-origin POST to /.auth/logout.
 * Authoring: row 1 is the account link, row 2 is the sign-out label.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const rows = [...block.children];
  const link = block.querySelector('a[href]');
  const signOutLabel = rows[1]?.textContent.trim() || 'Sign out';
  block.textContent = '';

  // the gate tells EDS nothing about the session, so only protected pages
  // (page metadata "access") are known to have a signed-in customer
  const access = (getMetadata('access') || 'public').toLowerCase();
  if (access !== 'public') {
    const state = document.createElement('span');
    state.className = 'auth-status-state';
    state.textContent = 'Signed in';
    block.append(state);
  }

  if (link) {
    link.className = 'auth-status-account';
    link.removeAttribute('title');
    block.append(link);
  }
  block.append(signOutForm(signOutLabel, 'auth-status-signout'));
}
