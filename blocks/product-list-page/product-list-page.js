import { initializers } from '@dropins/tools/initializer.js';
import { events } from '@dropins/tools/event-bus.js';
import { initialize, setEndpoint, search } from '@dropins/storefront-product-discovery/api.js';
import { render as provider } from '@dropins/storefront-product-discovery/render.js';
import SearchResults from '@dropins/storefront-product-discovery/containers/SearchResults.js';
import Facets from '@dropins/storefront-product-discovery/containers/Facets.js';
import SortBy from '@dropins/storefront-product-discovery/containers/SortBy.js';
import Pagination from '@dropins/storefront-product-discovery/containers/Pagination.js';
import { readRows } from '../../scripts/gate.js';
import {
  CS_FETCH_GRAPHQL, initializeCommerce, getProductLink, commercePlaceholder,
} from '../../scripts/commerce.js';
import { getSearchStateFromUrl, applySearchStateToUrl } from './search-url.js';

/**
 * Product listing and search from Adobe Commerce Optimizer (product discovery
 * drop-in). Results, facets, sorting and paging all come from the API.
 * Authored rows (all optional):
 *   Category  | category slug to list (e.g. knitwear); empty lists everything
 *   Page size | products per page (default 12)
 *   Empty     | text shown when the search returns no products
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const category = text('category', '');
  const pageSize = parseInt(text('page size', '12'), 10) || 12;
  const empty = text('empty', 'No products match your search. Try fewer filters or another word.');
  block.replaceChildren();

  if (!await initializeCommerce()) {
    block.append(commercePlaceholder('Products will appear here once the shop catalogue is connected.'));
    return;
  }

  setEndpoint(CS_FETCH_GRAPHQL);
  await initializers.mountImmediately(initialize, {});

  const wrapper = document.createElement('div');
  wrapper.className = 'plp';
  const part = (name) => {
    const el = document.createElement('div');
    el.className = `plp-${name}`;
    wrapper.append(el);
    return el;
  };
  const $info = part('result-info');
  $info.setAttribute('role', 'status');
  $info.setAttribute('aria-live', 'polite');
  const $toggle = part('toggle');
  const $facets = part('facets');
  const $sort = part('sort');
  const $list = part('list');
  const $pagination = part('pagination');
  block.append(wrapper);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'button secondary';
  toggle.textContent = 'Filters';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    const open = $facets.classList.toggle('plp-facets-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  $toggle.append(toggle);

  events.on('search/result', (payload) => {
    const total = payload.result?.totalCount || 0;
    block.classList.toggle('product-list-page-empty', total === 0);
    block.classList.toggle('product-list-page-no-facets', !payload.result?.facets?.length);
    const phrase = payload.request?.phrase;
    $info.replaceChildren(`${total} ${total === 1 ? 'product' : 'products'}`);
    if (phrase) {
      const strong = document.createElement('strong');
      strong.textContent = `“${phrase}”`;
      $info.append(' for ', strong);
    }
    const filters = (payload.request?.filter || [])
      .filter((f) => !['visibility', 'categoryPath'].includes(f.attribute)).length;
    toggle.textContent = filters ? `Filters (${filters})` : 'Filters';
  }, { eager: true });

  events.on('search/result', (payload) => {
    const url = new URL(window.location.href);
    applySearchStateToUrl(url, payload.request);
    window.history.pushState({}, '', url.toString());
  }, { eager: false });

  const state = getSearchStateFromUrl(new URL(window.location.href));
  const visibility = { attribute: 'visibility', in: ['Search', 'Catalog, Search'] };
  const userFilters = state.filter.filter((f) => !['visibility', 'categoryPath'].includes(f.attribute));
  const filter = [visibility, ...userFilters];
  if (category) filter.unshift({ attribute: 'categoryPath', eq: category });

  let failed = false;
  await search({
    phrase: category ? '' : state.phrase,
    currentPage: state.currentPage,
    pageSize,
    sort: state.sort?.length ? state.sort : [],
    filter,
  }).catch(() => {
    failed = true;
  });
  if (failed) {
    $list.replaceChildren(commercePlaceholder('Products could not be loaded at the moment. Try again later.'));
    return;
  }

  await Promise.all([
    provider.render(SortBy, {})($sort),
    provider.render(Pagination, { onPageChange: () => window.scrollTo({ top: 0, behavior: 'smooth' }) })($pagination),
    provider.render(Facets, {})($facets),
    provider.render(SearchResults, {
      routeProduct: (product) => getProductLink(product.urlKey, product.sku),
      slots: {
        ProductImage: (ctx) => {
          const { product } = ctx;
          if (product.images?.length) return;
          const link = document.createElement('a');
          link.href = getProductLink(product.urlKey, product.sku);
          link.className = 'plp-placeholder poppy-placeholder';
          link.setAttribute('aria-label', product.name || product.sku);
          ctx.replaceWith(link);
        },
        ProductActions: (ctx) => ctx.replaceWith(document.createElement('span')),
        NoResults: (ctx) => ctx.replaceWith(commercePlaceholder(empty)),
      },
    })($list),
  ]);
}
