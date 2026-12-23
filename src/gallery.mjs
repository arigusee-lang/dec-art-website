import { read, fill } from './template.mjs';

function escapeAttribute(value) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function renderGallery({ type, images, ieImage }) {
  if (!['ad', 'ad-classic', 'pirobox'].includes(type)) throw new Error('Unknown gallery type');
  const items = new Map();
  const markup = images.map(({ href, src, title = '', alt = '', wrap = '' }) => {
    if (!['', 'style', 'title'].includes(wrap)) throw new Error('Invalid image wrapping');
    if (!/^\.\.\/\.\.\/img\/gallery\/big\/[\w.-]+\.(?:jpg|jpeg|webp|png)$/i.test(href) ||
        href.replace('/big/', '/small/') !== src) {
      throw new Error(`Invalid gallery image pair: ${href} / ${src}`);
    }
    if (!items.has(wrap)) {
      items.set(wrap, read(`galleries/${type}-item${wrap ? '-' + wrap : ''}.html`));
    }
    return fill(items.get(wrap), { href, src, title: escapeAttribute(title), alt: escapeAttribute(alt) });
  });
  return fill(read(`galleries/${type}.html`), {
    images: markup.join('\n'),
    ieImage: ieImage ? 'non-existing.jpg' : '',
  });
}

export function renderContent(slug, html = read(`../content/pages/${slug}.html`), gallery) {
  return html.replace('<!-- gallery -->\n', () =>
    renderGallery(gallery ?? JSON.parse(read(`../content/galleries/${slug}.json`)))
  );
}
