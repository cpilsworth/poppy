// Clear the previous login's cart before the drop-ins read browser storage.
import '../../scripts/cart-session.js';
import { render as provider } from '@dropins/storefront-cart/render.js';
import CartSummaryList from '@dropins/storefront-cart/containers/CartSummaryList.js';
import OrderSummary from '@dropins/storefront-cart/containers/OrderSummary.js';
import EstimateShipping from '@dropins/storefront-cart/containers/EstimateShipping.js';
import Coupons from '@dropins/storefront-cart/containers/Coupons.js';
import { readRows } from '../../scripts/gate.js';
import {
  initializeBasket, getProductLink, commercePlaceholder, basketThumbnail,
} from '../../scripts/commerce.js';

/**
 * Basket page, using the Adobe Commerce cart drop-in (ACCS).
 * Authored rows (wording and links only):
 *   Empty    | text shown when the shop's basket service is not connected
 *   Shop     | link for "Start shopping" when the basket is empty (default /products)
 *   Checkout | link for the checkout button (default /checkout)
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const link = (key, fallback) => rows.get(key)?.querySelector('a')?.getAttribute('href')
    || text(key, fallback);
  const shopUrl = link('shop', '/products');
  const checkoutUrl = link('checkout', '/checkout');
  const unavailable = text('empty', 'The basket will appear here once the shop is connected.');
  block.replaceChildren();

  if (!await initializeBasket()) {
    block.append(commercePlaceholder(unavailable));
    return;
  }

  const layout = document.createElement('div');
  layout.className = 'cart-layout';
  const $list = document.createElement('div');
  $list.className = 'cart-list';
  const $summary = document.createElement('div');
  $summary.className = 'cart-summary';
  layout.append($list, $summary);
  block.append(layout);

  const routeProduct = (item) => getProductLink(item.url?.urlKey, item.topLevelSku || item.sku);
  await Promise.all([
    provider.render(CartSummaryList, {
      routeProduct,
      hideHeading: true,
      routeEmptyCartCTA: () => shopUrl,
      slots: { Thumbnail: basketThumbnail },
      enableUpdateItemQuantity: true,
      enableRemoveItem: true,
    })($list),
    provider.render(OrderSummary, {
      routeCheckout: () => checkoutUrl,
      slots: {
        EstimateShipping: async (ctx) => {
          const wrapper = document.createElement('div');
          await provider.render(EstimateShipping, {})(wrapper);
          ctx.replaceWith(wrapper);
        },
        Coupons: (ctx) => {
          const coupons = document.createElement('div');
          provider.render(Coupons)(coupons);
          ctx.appendChild(coupons);
        },
      },
    })($summary),
  ]);

  const { events } = await import('@dropins/tools/event-bus.js');
  events.on('cart/data', (data) => {
    const empty = !data || data.totalQuantity < 1;
    $summary.hidden = empty;
    layout.classList.toggle('cart-layout-empty', empty);
  }, { eager: true });
}
