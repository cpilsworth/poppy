/**
 * Header basket: a button with the item count that opens the mini-cart
 * (Adobe Commerce cart drop-in). The basket service is only contacted when
 * this visitor already has a basket, or when they open the panel.
 */
const CART_COOKIE = 'DROPIN__CART__CART-ID';

function hasBasket() {
  return document.cookie.split(';').some((c) => c.trim().startsWith(`${CART_COOKIE}=`))
    || Boolean(sessionStorage.getItem('DROPINS_CART_ID'));
}

export default async function decorateBasket(navTools, signedIn = false) {
  const wrapper = document.createElement('div');
  wrapper.className = 'nav-basket';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-basket-button';
  button.setAttribute('aria-label', 'Basket');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nav-basket-panel');
  const icon = document.createElement('span');
  icon.className = 'nav-basket-icon';
  const count = document.createElement('span');
  count.className = 'nav-basket-count';
  button.append(icon, count);
  const panel = document.createElement('div');
  panel.className = 'nav-basket-panel';
  panel.id = 'nav-basket-panel';
  panel.hidden = true;
  const status = document.createElement('span');
  status.className = 'nav-basket-status';
  status.setAttribute('role', 'status');
  wrapper.append(button, panel, status);
  navTools.append(wrapper);

  const onCheckout = window.location.pathname.startsWith('/checkout');
  if (onCheckout) wrapper.hidden = true;

  const { events } = await import('@dropins/tools/event-bus.js');
  let announced = false;
  events.on('cart/data', (data) => {
    const qty = data?.totalQuantity || 0;
    count.textContent = qty ? String(qty) : '';
    button.setAttribute('aria-label', qty ? `Basket, ${qty} ${qty === 1 ? 'item' : 'items'}` : 'Basket, empty');
    if (announced) status.textContent = qty ? `Basket updated, ${qty} ${qty === 1 ? 'item' : 'items'}` : 'Basket is empty';
    announced = true;
  }, { eager: true });

  const commerce = () => import('../../scripts/commerce.js');
  if ((signedIn || hasBasket()) && !onCheckout) (await commerce()).initializeBasket();

  let rendered = false;
  const close = () => {
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  };
  const open = async () => {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (rendered) return;
    rendered = true;
    const {
      initializeBasket, getProductLink, commercePlaceholder, basketThumbnail,
    } = await commerce();
    if (!await initializeBasket()) {
      panel.append(commercePlaceholder('The basket is not available at the moment.'));
      return;
    }
    const [{ render: provider }, { default: MiniCart }] = await Promise.all([
      import('@dropins/storefront-cart/render.js'),
      import('@dropins/storefront-cart/containers/MiniCart.js'),
    ]);
    await provider.render(MiniCart, {
      routeEmptyCartCTA: () => '/products',
      routeCart: () => '/cart',
      routeCheckout: () => '/checkout',
      routeProduct: (item) => getProductLink(item.url?.urlKey, item.topLevelSku || item.sku),
      slots: { Thumbnail: basketThumbnail },
    })(panel);
  };

  button.addEventListener('click', () => (panel.hidden ? open() : close()));
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !wrapper.contains(e.target)) close();
  });
  wrapper.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !panel.hidden) {
      close();
      button.focus();
    }
  });
  events.on('cart/product/added', () => open());
}
