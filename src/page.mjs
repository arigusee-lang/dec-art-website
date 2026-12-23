import { read, renderTemplate } from './template.mjs';
import { renderMenu } from './render.mjs';
import { renderContent } from './gallery.mjs';
import { insertSlider } from './slider.mjs';

export function readSettings() {
  return JSON.parse(read('../content/settings.json'));
}

export function contactFields(settings) {
  const fields = {};
  for (const key of ['city', 'address', 'note', 'email']) {
    const text = settings[key];
    if (typeof text !== 'string' || text.length > 150 || (key !== 'note' && !text.trim())) {
      throw new Error('Перевірте контактні дані');
    }
    fields[key] = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }
  fields.legacyNote = fields.note.replace('(кол. ', '(кол.  ');
  for (const n of [1, 2]) {
    const match = /^\(?(\d{3})\)?[ -]?(\d{3})[ -]?(\d{2})[ -]?(\d{2})$/.exec(settings['phone' + n]);
    if (!match) throw new Error('Введіть номер у форматі (050) 123-45-67');
    fields['code' + n] = '(' + match[1] + ')';
    fields['phone' + n] = match.slice(2).join('-');
  }
  return fields;
}

export function renderPage(route, { html, gallery, settings = readSettings(), slides, exists } = {}) {
  const { path, slug, layout } = route;
  const content = renderContent(slug, html, gallery);
  const page = layout === 'menu' ? renderMenu(route, content) : renderTemplate(route, content);
  const fields = contactFields(settings);
  const withSlider = insertSlider(page, path, slides, exists, settings.sliderEffect, settings.sliderPause);
  const routes = JSON.parse(read('../content/routes.json')).filter(item => item.slug !== 'elektrokarnizy');
  const spa = slug === 'elektrokarnizy' ? withSlider : withSlider
    .replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head>)/i, (_, open, head, close) =>
      open + head.replace(/<style(?=[\s>])/gi, '<style data-dec-page-style') + close)
    .replace('</head>', `<script defer src="/js/site-navigation.js" data-routes="${routes.map(item => '/' + item.path).join(' ')}"></script>\n</head>`);
  return spa.replace(/\[\[(\w+)\]\]/g, (tag, key) =>
    Object.hasOwn(fields, key) ? fields[key] : tag);
}
