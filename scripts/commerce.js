/*
 * Adobe Commerce storefront support for Poppy, adapted from
 * hlxsites/aem-boilerplate-commerce.
 *
 * Two back ends:
 *  - Catalog: Adobe Commerce Optimizer (Merchandising GraphQL), used by the
 *    product details, product list and product rail blocks.
 *  - Basket and checkout: Adobe Commerce as a Cloud Service (core GraphQL),
 *    used by the cart, mini-cart and checkout through the same-origin gate.
 *
 * Everything switches on from the site's public config (/config.json):
 *   { "public": { "default": {
 *       "commerce-endpoint": "https://na1-sandbox.api.commerce.adobe.com/{aco-tenant}/graphql",
 *       "commerce-core-endpoint": "/api/commerce/graphql",
 *       "adobe-commerce-optimizer": true,
 *       "headers": { "all": { "Store": "default" },
 *                    "cs": { "ac-view-id": "...", "ac-price-book-id": "..." } } } } }
 * The basket and checkout require the same-origin Commerce gate.
 */
import {
  getConfigValue,
  getHeaders,
  initializeConfig,
} from '@dropins/tools/lib/aem/configs.js';
import { FetchGraphQL } from '@dropins/tools/fetch-graphql.js';
import { authenticatedKey } from './cart-session.js';
import { loadCSS } from './aem.js';

/** Catalog Service (Merchandising API) GraphQL client shared by the drop-ins. */
export const CS_FETCH_GRAPHQL = new FetchGraphQL();

/** Commerce core (ACCS) GraphQL client for basket, checkout and orders. */
export const CORE_FETCH_GRAPHQL = new FetchGraphQL();

const CONFIG_KEY = 'poppy-commerce-config-v2';
const CONFIG_TTL = 2 * 60 * 60; // seconds

async function fetchConfig() {
  try {
    const cached = JSON.parse(window.sessionStorage.getItem(CONFIG_KEY) || 'null');
    if (cached && cached[':expiry'] > Math.round(Date.now() / 1000)) return cached;
  } catch {
    // ignore unreadable cache
  }
  const resp = await fetch('/config.json');
  if (!resp.ok) return null;
  const config = await resp.json();
  config[':expiry'] = Math.round(Date.now() / 1000) + CONFIG_TTL;
  try {
    window.sessionStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    // storage full or blocked: carry on without caching
  }
  return config;
}

let ready;
let session;
export function customerSession() {
  if (!session) {
    session = fetch('/api/commerce/session', { cache: 'no-store', credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('Customer session unavailable');
        const result = await r.json();
        if (typeof result.signedIn !== 'boolean') throw new Error('Invalid session');
        return result;
      });
  }
  return session;
}

function eventsForCheckout() {
  window.dispatchEvent(new Event('poppy-step-up'));
}

export { clearCustomerBasket } from './cart-session.js';

window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

function setupCoreClient() {
  CORE_FETCH_GRAPHQL.setEndpoint(new URL('/api/commerce/graphql', window.location.origin).href);
  CORE_FETCH_GRAPHQL.setFetchGraphQlHeaders(getHeaders('all'));
  CORE_FETCH_GRAPHQL.addBeforeHook((request) => {
    const headers = new Headers(request.headers);
    headers.delete('authorization');
    return { ...request, headers, credentials: 'same-origin' };
  });
  CORE_FETCH_GRAPHQL.addAfterHook((request, response) => {
    if (response?.error === 'mfa_required') eventsForCheckout();
    if (response?.error) throw new Error('Commerce request refused');
    return response;
  });
  return true;
}

let coreReady = false;

/**
 * Loads the public config and sets up the Catalog Service client once.
 * @returns {Promise<boolean>} true when a commerce endpoint is configured
 */
export function initializeCommerce() {
  if (!ready) {
    ready = (async () => {
      await loadCSS(`${window.hlx?.codeBasePath || ''}/styles/commerce.css`);
      const config = await fetchConfig().catch(() => null);
      if (!config?.public?.default?.['commerce-endpoint']) return false;
      // EDS /config.json is authored separately. Pin the effective endpoint
      // here too, including during a cached config rollout.
      config.public.default['commerce-core-endpoint'] = new URL('/api/commerce/graphql', window.location.origin).href;
      initializeConfig(config);
      coreReady = setupCoreClient();
      const endpoint = getConfigValue('commerce-endpoint');
      const headers = getHeaders('cs');
      // cache-busting key per catalog view, as in the commerce boilerplate
      const url = new URL(endpoint);
      url.searchParams.set('cb', Object.entries(headers).sort().map((e) => e.join(':')).join('|')
        .split('')
        .reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 0)
        .toString(36)
        .slice(0, 5));
      CS_FETCH_GRAPHQL.setEndpoint(url.toString());
      CS_FETCH_GRAPHQL.setFetchGraphQlHeaders((prev) => ({ ...prev, ...headers }));
      return true;
    })();
  }
  return ready;
}

function slug(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Product page URL: /products/{urlKey}/{sku}.
 * @param {string} urlKey Product URL key (slug)
 * @param {string} sku Product SKU
 * @returns {string}
 */
export function getProductLink(urlKey, sku) {
  return `/products/${slug(urlKey) || 'item'}/${slug(sku)}`;
}

/**
 * SKU of the current product page, from /products/{urlKey}/{sku}, or from a
 * `sku` metadata value or the block's `sku` row (used on the template page).
 * @param {string} [fallback] SKU authored on the page
 * @returns {string}
 */
export function getProductSku(fallback = '') {
  const match = window.location.pathname.match(/^\/products\/[\w-]+\/([\w-]+)\/?$/);
  if (match) return match[1];
  return document.head.querySelector('meta[name="sku"]')?.content || fallback;
}

/**
 * Placeholder text for a commerce block that has nothing to show.
 * @param {string} message Customer-facing text
 * @returns {HTMLElement}
 */
export function commercePlaceholder(message) {
  const p = document.createElement('p');
  p.className = 'commerce-empty';
  p.textContent = message;
  return p;
}

/** Root-relative link (Poppy has no locale folders). */
export function rootLink(link) {
  return link;
}

/**
 * Poppy wording for the basket drop-ins (British English: basket, not cart).
 * Keys follow the drop-ins' language definitions; anything not listed keeps
 * the drop-in's own text.
 */
export const BASKET_LABELS = {
  Cart: {
    Cart: { heading: 'Your basket ({count})' },
    MiniCart: {
      heading: 'Your basket ({count})',
      cartLink: 'View basket',
      checkoutLink: 'Checkout',
    },
    EmptyCart: { heading: 'Your basket is empty', cta: 'Start shopping' },
    PriceSummary: { checkout: 'Checkout' },
    CartItem: {
      confirmDeleteHeading: 'Remove "{product}" from your basket?',
    },
    OutOfStockMessage: {
      heading: 'Your basket contains items with limited stock',
      action: 'Remove all out of stock items from basket',
    },
  },
  Checkout: {
    Summary: { heading: 'Your basket ({count})', Edit: 'Edit' },
    EmptyCart: { title: 'Your basket is empty' },
    MergedCartBanner: {
      items: {
        many: '{{count}} items from a previous session were added to your basket. Please review your new subtotal.',
        one: '1 item from a previous session was added to your basket. Please review your new subtotal.',
      },
    },
    OutOfStock: {
      actions: { reviewCart: 'Review basket' },
      title: 'Your basket contains items that are out of stock',
    },
  },
  // shared component wording (line items in the basket, mini-cart and checkout)
  Dropin: {
    CartItem: {
      remove: { label: 'Remove {product} from the basket' },
      removeDefault: { label: 'Remove item from the basket' },
    },
  },
};

let basketReady;

/**
 * Sets up the basket (cart drop-in) against the commerce core endpoint once.
 * Safe to call from every block that needs the basket.
 * @returns {Promise<boolean>} true when a commerce core endpoint is configured
 */
export function initializeBasket() {
  if (!basketReady) {
    basketReady = (async () => {
      if (!await initializeCommerce() || !coreReady) return false;
      const { signedIn } = await customerSession();
      // The drop-in merges an existing guest cart itself. Never treat the
      // previous customer's cart as a guest cart after a switch or logout.
      if (signedIn) localStorage.setItem(authenticatedKey, 'true');
      const [{ initializers }, cartApi, { events }] = await Promise.all([
        import('@dropins/tools/initializer.js'),
        import('@dropins/storefront-cart/api.js'),
        import('@dropins/tools/event-bus.js'),
      ]);
      // keep the basket id for this tab, as the commerce boilerplate does
      events.on('cart/data', (data) => {
        if (data?.id) sessionStorage.setItem('DROPINS_CART_ID', data.id);
        else sessionStorage.removeItem('DROPINS_CART_ID');
      }, { eager: true });
      cartApi.setEndpoint(CORE_FETCH_GRAPHQL);
      events.emit('authenticated', signedIn);
      await initializers.mountImmediately(cartApi.initialize, {
        langDefinitions: { default: BASKET_LABELS },
      });
      return true;
    })().catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Basket unavailable', error);
      return false;
    });
  }
  return basketReady;
}

/**
 * Sets up the checkout and order drop-ins once.
 * @returns {Promise<boolean>} true when the basket is available
 */
let checkoutReady;
export function initializeCheckout() {
  if (!checkoutReady) {
    checkoutReady = (async () => {
      if (!await initializeBasket()) return false;
      const [{ initializers }, checkoutApi, orderApi, accountApi] = await Promise.all([
        import('@dropins/tools/initializer.js'),
        import('@dropins/storefront-checkout/api.js'),
        import('@dropins/storefront-order/api.js'),
        import('@dropins/storefront-account/api.js'),
      ]);
      checkoutApi.setEndpoint(CORE_FETCH_GRAPHQL);
      orderApi.setEndpoint(CORE_FETCH_GRAPHQL);
      accountApi.setEndpoint(CORE_FETCH_GRAPHQL);
      const langDefinitions = { default: BASKET_LABELS };
      await Promise.all([
        initializers.mountImmediately(checkoutApi.initialize, { langDefinitions }),
        initializers.mountImmediately(accountApi.initialize, { langDefinitions }),
        initializers.mountImmediately(orderApi.initialize, { langDefinitions }),
      ]);
      return true;
    })().catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Checkout unavailable', error);
      return false;
    });
  }
  return checkoutReady;
}

/**
 * Thumbnail slot for basket line items: ACCS holds no product images, so use
 * the catalogue photo kept in the site content (/media/products/{sku}.jpg).
 * @param {Object} ctx Drop-in Thumbnail slot context ({ item, defaultImageProps })
 */
export function basketThumbnail(ctx) {
  const { item, defaultImageProps = {} } = ctx;
  const sku = item?.topLevelSku || item?.sku;
  if (!sku) return;
  const link = document.createElement('a');
  link.href = getProductLink(item.url?.urlKey, sku);
  link.className = 'basket-thumbnail';
  const img = document.createElement('img');
  img.src = `/media/products/${slug(sku)}.jpg?width=300&format=webply&optimize=medium`;
  img.alt = defaultImageProps.alt || item.name || '';
  img.loading = 'lazy';
  img.width = 240;
  img.height = 298;
  img.addEventListener('error', () => {
    link.replaceChildren();
    link.classList.add('poppy-placeholder');
  }, { once: true });
  link.append(img);
  ctx.replaceWith(link);
}
