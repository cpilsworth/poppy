import { createOptimizedPicture } from '../../scripts/aem.js';

/**
 * Cards: one row per card, picture (optional) | text (title, description, price or link).
 * A card without a picture gets the poppy placeholder.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const ul = document.createElement('ul');
  [...block.children].forEach((row) => {
    const li = document.createElement('li');
    while (row.firstElementChild) li.append(row.firstElementChild);
    [...li.children].forEach((div) => {
      if (div.children.length === 1 && div.querySelector('picture')) div.className = 'cards-card-image';
      else div.className = 'cards-card-body';
    });
    if (!li.querySelector('.cards-card-image')) {
      const placeholder = document.createElement('div');
      placeholder.className = 'cards-card-image poppy-placeholder';
      placeholder.setAttribute('aria-hidden', 'true');
      li.prepend(placeholder);
    }
    ul.append(li);
  });
  ul.querySelectorAll('picture > img').forEach((img) => {
    const picture = createOptimizedPicture(img.src, img.alt, false, [{ width: '750' }]);
    img.closest('picture').replaceWith(picture);
  });
  block.replaceChildren(ul);
}
