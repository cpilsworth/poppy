import { createOptimizedPicture } from '../../scripts/aem.js';
import { callGate, gateNote } from '../../scripts/gate.js';

/**
 * Product grid. One row per product: picture (optional) | name | price | description.
 * Also checks the public catalogue API, which returns a decision for now.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const list = document.createElement('ul');
  list.className = 'product-catalogue-list';

  [...block.children].forEach((row) => {
    const cells = [...row.children];
    const picture = cells[0]?.querySelector('picture');
    const text = picture ? cells.slice(1) : cells;
    const [name, price, description] = text.map((c) => c?.textContent.trim() || '');
    if (!name) return;

    const item = document.createElement('li');
    const media = document.createElement('div');
    media.className = 'product-catalogue-media';
    const img = picture?.querySelector('img');
    if (img) {
      media.append(createOptimizedPicture(img.src, img.alt || name, false, [{ width: '600' }]));
    } else {
      // no photography yet: the poppy placeholder
      media.classList.add('poppy-placeholder');
      media.setAttribute('aria-hidden', 'true');
    }

    const body = document.createElement('div');
    body.className = 'product-catalogue-body';
    const title = document.createElement('h3');
    title.textContent = name;
    body.append(title);
    if (description) {
      const p = document.createElement('p');
      p.textContent = description;
      body.append(p);
    }
    if (price) {
      const p = document.createElement('p');
      p.className = 'product-catalogue-price';
      p.textContent = price;
      body.append(p);
    }
    item.append(media, body);
    list.append(item);
  });

  block.replaceChildren(list);

  const result = await callGate('GET', '/api/products');
  block.append(gateNote(result, {
    allowed: 'The product catalogue API is public: people and agents can browse it without signing in.',
  }));
}
