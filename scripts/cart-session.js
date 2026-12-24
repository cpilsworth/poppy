export function clearCustomerBasket() {
  document.cookie = 'DROPIN__CART__CART-ID=; Max-Age=0; Path=/; Secure';
  sessionStorage.removeItem('DROPINS_CART_ID');
  sessionStorage.removeItem('DROPIN__CART__CART__DATA');
  sessionStorage.removeItem('DROPIN__CART__SHIPPING__DATA');
  localStorage.removeItem('DROPIN__CART__CART__AUTHENTICATED');
}

// The cart module snapshots this value when it is first imported. A guest
// basket must survive sign-in, but customer baskets always reload from ACCS.
export const authenticatedKey = 'DROPIN__CART__CART__AUTHENTICATED';
try {
  if (localStorage.getItem(authenticatedKey) === 'true') clearCustomerBasket();
} catch {
  // Blocked storage causes cart initialisation to fail closed.
}
