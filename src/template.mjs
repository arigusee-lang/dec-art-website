import { source } from './source.mjs';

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
  const { slug, layout, variant, articles, extraFooter, compactLabel } = route;
  const metadata = read(`../content/meta/${slug}.html`);
  if (layout === 'special') {
    return fill(read(`special/${slug}.html`), { metadata, content });
  }
  if (!['classic', 'standard', 'wide'].includes(variant) ||
      (variant === 'classic' && !['uk', 'ru'].includes(articles))) {
    throw new Error(`Invalid catalog template for ${slug}`);
  }
  return fill(read(`catalog/${variant}.html`), {
    metadata,
    baseStyles: variant === 'wide' ? baseStyles() : '',
    header: fill(read(`catalog/${variant}-header.html`), {
      commonHeader: variant === 'wide' ? read('fragments/header.html') : '',
    }),
    content: slug === 'menyu' ? content + '    ' : content,
    articles: variant === 'classic' ? fill(read(`catalog/articles-${articles}.html`), { slug }) : '',
    extra: extraFooter ? read(`catalog/${slug}-extra.html`) : '',
    labelBreak: compactLabel ? ' ' : '\n                        ',
  });
}
