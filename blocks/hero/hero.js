import { createOptimizedPicture } from '../../scripts/aem.js';

/**
 * Split hero: picture | text (heading, intro, buttons).
 * Without a picture the image side shows the poppy placeholder until photography is added.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const cells = [...block.querySelectorAll(':scope > div > div')];
  const pictureCell = cells.find((c) => c.querySelector('picture, img'));
  const textCell = cells.find((c) => c !== pictureCell && c.textContent.trim()) || cells[0];

  const media = document.createElement('div');
  media.className = 'hero-media';
  const img = pictureCell?.querySelector('img');
  if (img) {
    media.append(createOptimizedPicture(img.src, img.alt, true, [
      { media: '(min-width: 1400px)', width: '2400' },
      { media: '(min-width: 900px)', width: '1400' }, { width: '800' },
    ]));
    media.querySelector('img').setAttribute('fetchpriority', 'high');
  } else {
    media.classList.add('poppy-placeholder');
    media.setAttribute('aria-hidden', 'true');
  }

  const text = document.createElement('div');
  text.className = 'hero-text';
  if (textCell) text.append(...textCell.childNodes);

  block.replaceChildren(media, text);
}
