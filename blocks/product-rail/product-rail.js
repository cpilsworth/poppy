import { readRows } from '../../scripts/gate.js';
import {
  CS_FETCH_GRAPHQL, initializeCommerce, getProductLink, commercePlaceholder,
} from '../../scripts/commerce.js';

const QUERY = `query ProductRail($phrase: String!, $size: Int, $filter: [SearchClauseInput!]) {
  productSearch(phrase: $phrase, page_size: $size, filter: $filter) {
    items {
      productView {
        sku
        name
        urlKey
        shortDescription
        images(roles: []) { url label }
        ... on SimpleProductView { price { final { amount { value currency } } } }
        ... on ComplexProductView { priceRange { minimum { final { amount { value currency } } } } }
      }
    }
  }
}`;

function formatPrice(product) {
  const amount = product.price?.final?.amount || product.priceRange?.minimum?.final?.amount;
  if (!amount || !Number.isFinite(amount.value)) return '';
  const text = new Intl.NumberFormat('en-GB', { style: 'currency', currency: amount.currency || 'GBP' }).format(amount.value);
  return product.priceRange ? `From ${text}` : text;
}

function card(product) {
  const href = getProductLink(product.urlKey, product.sku);
  const li = document.createElement('li');
  const media = document.createElement('a');
  media.href = href;
  media.className = 'product-rail-image';
  media.tabIndex = -1;
  media.setAttribute('aria-hidden', 'true');
  const image = product.images?.[0];
  if (image?.url) {
    const img = document.createElement('img');
    img.src = image.url.replace(/^http:/, 'https:');
    img.alt = '';
    img.loading = 'lazy';
    media.append(img);
  } else {
    media.classList.add('poppy-placeholder');
  }
  const body = document.createElement('div');
  body.className = 'product-rail-body';
  const title = document.createElement('h3');
  const link = document.createElement('a');
  link.href = href;
  link.textContent = product.name || product.sku;
  title.append(link);
  body.append(title);
  if (product.shortDescription) {
    const p = document.createElement('p');
    // short descriptions can carry markup; show the text only
    p.textContent = new DOMParser()
      .parseFromString(product.shortDescription, 'text/html').body.textContent.trim();
    body.append(p);
  }
  const price = formatPrice(product);
  if (price) {
    const p = document.createElement('p');
    p.className = 'product-rail-price';
    p.textContent = price;
    body.append(p);
  }
  li.append(media, body);
  return li;
}

/**
 * A row of products loaded from Adobe Commerce Optimizer (Catalog Service
 * productSearch). Nothing about the products is authored. Rows (optional):
 *   Category | category slugs to include, comma separated (empty: whole catalogue)
 *   Count    | how many products to show (default 3)
 *   Empty    | text shown when no products are returned
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const categories = text('category', '').split(',').map((c) => c.trim().toLowerCase()).filter(Boolean);
  const count = Math.min(Math.max(parseInt(text('count', '3'), 10) || 3, 1), 12);
  const empty = text('empty', 'New pieces are on their way. Have a look around the shop in the meantime.');
  block.replaceChildren();

  if (!await initializeCommerce()) {
    block.append(commercePlaceholder(empty));
    return;
  }

  const filter = [{ attribute: 'visibility', in: ['Search', 'Catalog, Search'] }];
  if (categories.length) filter.push({ attribute: 'categoryPath', in: categories });
  const result = await CS_FETCH_GRAPHQL.fetchGraphQl(QUERY, {
    method: 'POST',
    variables: { phrase: '', size: count, filter },
  }).catch(() => null);
  const products = (result?.data?.productSearch?.items || [])
    .map((item) => item.productView).filter((p) => p?.sku);

  if (!products.length) {
    block.append(commercePlaceholder(empty));
    return;
  }
  const ul = document.createElement('ul');
  products.forEach((p) => ul.append(card(p)));
  block.append(ul);
}
