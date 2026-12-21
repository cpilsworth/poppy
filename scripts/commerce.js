/*
 * Catalog-only Adobe Commerce storefront support for Poppy, adapted from
 * hlxsites/aem-boilerplate-commerce (Commerce Optimizer mode).
 *
 * Only the catalog drop-ins are used (product details and product discovery).
 * Cart, checkout, wishlist and account drop-ins are left out: Commerce Optimizer
 * has no cart, and sign-in belongs to the pa-oauth-gate Worker.
 *
 * Everything switches on from the site's public config (/config.json):
 *   { "public": { "default": {
 *       "commerce-endpoint": "https://na1-sandbox.api.commerce.adobe.com/{tenant}/graphql",
 *       "adobe-commerce-optimizer": true,
 *       "headers": { "cs": { "ac-view-id": "...", "ac-price-book-id": "..." } } } } }
 * Without a commerce-endpoint the commerce blocks show a placeholder instead.
 */
import {
  getConfigValue,
  getHeaders,
  initializeConfig,
} from '@dropins/tools/lib/aem/configs.js';
import { FetchGraphQL } from '@dropins/tools/fetch-graphql.js';
import { loadCSS } from './aem.js';

/** Catalog Service (Merchandising API) GraphQL client shared by the drop-ins. */
export const CS_FETCH_GRAPHQL = new FetchGraphQL();

const CONFIG_KEY = 'poppy-commerce-config';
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
      initializeConfig(config);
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
