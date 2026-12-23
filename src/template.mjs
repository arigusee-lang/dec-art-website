import { source } from './source.mjs';
import { posix } from 'node:path';

const menuLinks = [
  ['menus/view/glavnaya.html', 'Головна', 'Главная'],
  ['menus/view/nashi_uslugi.html', 'Наші послуги', 'Наши услуги'],
  ['menus/view/fotogalereya.html', 'Фотогалерея', 'Фотогалерея'],
  ['contacts/send.html', 'Контакти', 'Контакты'],
];

export function navigationFor({ path, slug }) {
  const russian = slug === 'elektrokarnizy';
  const lily = '<svg aria-hidden="true" width="18" height="18"><use href="#nav-lily"/></svg>';
  const links = menuLinks.map(([target, uk, ru]) => {
    const href = posix.relative(posix.dirname(path), target) + '#myslidemenu';
    const current = path === target ? ' aria-current="page"' : '';
    return `    <a href="${href}"${current}>${lily}${russian ? ru : uk}${lily}</a>`;
  });
  return fill(read('fragments/navigation.html'), {
    language: russian ? 'ru' : 'uk',
    links: links.join('\n'),
  });
}

export function read(path) {
  const text = source(path);
  if (!path.endsWith('.html') || path.startsWith('../content/')) return text;
  return text.replace(/<!-- behavior:([a-z-]+) -->/g, (_, name) => '\n' + read(`behaviors/${name}.js`));
}

// Preserve the two original reset selectors, including the legacy trailing comma.
export function baseStyles(services = false) {
  return read(services ? 'styles/reset-services.css' : 'styles/reset.css') + read('styles/base.css');
}

export function fill(template, fields) {
  return template.replace(/{{(\w+)}}/g, (_, key) => {
    if (!Object.hasOwn(fields, key)) throw new Error(`Unknown template field: ${key}`);
    return fields[key];
  });
}

export function renderTemplate(route, content) {
  const { slug, layout, variant, compactLabel } = route;
  const metadata = read(`../content/meta/${slug}.html`);
  if (layout === 'special') {
    return fill(read(`special/${slug}.html`), { metadata, content, navigation: navigationFor(route) });
  }
  if (!['classic', 'standard', 'wide'].includes(variant)) {
    throw new Error(`Invalid catalog template for ${slug}`);
  }
  return fill(read(`catalog/${variant}.html`), {
    metadata,
    baseStyles: variant === 'wide' ? baseStyles() : '',
    header: fill(read(`catalog/${variant}-header.html`), {
      commonHeader: variant === 'wide' ? read('fragments/header.html') : '',
      navigation: navigationFor(route),
    }),
    content: slug === 'menyu' ? content + '    ' : content,
    labelBreak: compactLabel ? ' ' : '\n                        ',
  });
}
