import { initializers } from '@dropins/tools/initializer.js';
import {
  initialize, setEndpoint, fetchProductData,
  getProductConfigurationValues, isProductConfigurationValid,
} from '@dropins/storefront-pdp/api.js';
import { render as pdp } from '@dropins/storefront-pdp/render.js';
import ProductHeader from '@dropins/storefront-pdp/containers/ProductHeader.js';
import ProductPrice from '@dropins/storefront-pdp/containers/ProductPrice.js';
import ProductShortDescription from '@dropins/storefront-pdp/containers/ProductShortDescription.js';
import ProductOptions from '@dropins/storefront-pdp/containers/ProductOptions.js';
import ProductQuantity from '@dropins/storefront-pdp/containers/ProductQuantity.js';
import ProductDescription from '@dropins/storefront-pdp/containers/ProductDescription.js';
import ProductAttributes from '@dropins/storefront-pdp/containers/ProductAttributes.js';
import ProductGallery from '@dropins/storefront-pdp/containers/ProductGallery.js';
import { readRows } from '../../scripts/gate.js';
import {
  CS_FETCH_GRAPHQL, initializeCommerce, initializeBasket, getProductSku, commercePlaceholder,
} from '../../scripts/commerce.js';

/**
 * Product page from Adobe Commerce Optimizer, using the PDP drop-in.
 * The SKU comes from the URL (/products/{urlKey}/{sku}); the template page
 * can name a sample SKU for authoring previews. Authored rows (wording only):
 *   SKU   | sample SKU shown on the template page itself
 *   Empty | text shown when no product data is returned
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const empty = text('empty', 'This product is not available at the moment.');
  const sku = getProductSku(text('sku', ''));
  block.replaceChildren();

  const configured = await initializeCommerce();
  if (!configured || !sku) {
    block.append(commercePlaceholder(configured ? empty : 'Product details will appear here once the shop catalogue is connected.'));
    return;
  }

  setEndpoint(CS_FETCH_GRAPHQL);
  const product = await fetchProductData(sku, { skipTransform: true }).catch(() => null);
  if (!product?.sku) {
    block.append(commercePlaceholder(empty));
    return;
  }

  await initializers.mountImmediately(initialize, {
    sku,
    acdl: false,
    persistURLParams: true,
    models: { ProductDetails: { initialData: { ...product } } },
  });

  if (product.name) document.title = `${product.name} | Poppy Clothing`;

  const layout = document.createElement('div');
  layout.className = 'product-details-layout';
  const media = document.createElement('div');
  media.className = 'product-details-media';
  const info = document.createElement('div');
  info.className = 'product-details-info';
  const slot = (name, parent) => {
    const el = document.createElement('div');
    el.className = `product-details-${name}`;
    parent.append(el);
    return el;
  };
  const $header = slot('header', info);
  const $price = slot('price', info);
  const $short = slot('short-description', info);
  const $options = slot('options', info);
  const $buy = slot('buy', info);
  const $description = slot('description', info);
  const $attributes = slot('attributes', info);
  layout.append(media, info);
  block.append(layout);

  const renders = [
    pdp.render(ProductHeader, {})($header),
    pdp.render(ProductPrice, {})($price),
    pdp.render(ProductShortDescription, {})($short),
    pdp.render(ProductOptions, { hideSelectedValue: false })($options),
    pdp.render(ProductDescription, {})($description),
    pdp.render(ProductAttributes, {})($attributes),
  ];
  if (product.images?.length) {
    renders.push(pdp.render(ProductGallery, {
      controls: 'thumbnailsColumn',
      arrows: true,
      peak: false,
      gap: 'small',
      loop: false,
      imageParams: { width: 960, height: 1191 },
    })(slot('gallery', media)));
  } else {
    const panel = slot('gallery', media);
    panel.classList.add('poppy-placeholder');
    panel.setAttribute('role', 'img');
    panel.setAttribute('aria-label', product.name ? `${product.name}: photo coming soon` : 'Photo coming soon');
  }
  await Promise.all(renders);
  renderBuy($buy, product, text('added', 'Added to your basket.'));
}

/**
 * Quantity and "Add to basket", shown once the basket (ACCS) is available.
 * @param {HTMLElement} $buy Slot for the controls
 * @param {Object} product Product data from the catalogue
 * @param {string} addedText Status text after a successful add
 */
async function renderBuy($buy, product, addedText) {
  if (!await initializeBasket()) return;
  const $quantity = document.createElement('div');
  $quantity.className = 'product-details-quantity';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button product-details-add';
  const label = 'Add to basket';
  button.textContent = label;
  button.setAttribute('aria-label', `${label}: ${product.name || product.sku}`);
  const status = document.createElement('p');
  status.className = 'product-details-status';
  status.setAttribute('role', 'status');
  $buy.append($quantity, button, status);
  await pdp.render(ProductQuantity, {})($quantity);

  if (product.inStock === false) {
    button.disabled = true;
    status.textContent = 'Out of stock';
    return;
  }

  button.addEventListener('click', async () => {
    if (!isProductConfigurationValid()) {
      status.textContent = 'Choose your options first.';
      return;
    }
    button.disabled = true;
    button.textContent = 'Adding…';
    status.textContent = '';
    try {
      const { addProductsToCart } = await import('@dropins/storefront-cart/api.js');
      const values = getProductConfigurationValues();
      await addProductsToCart([{ ...values, sku: values?.sku || product.sku }]);
      status.textContent = addedText;
    } catch (error) {
      status.textContent = error?.message || 'Sorry, that could not be added to your basket.';
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}
