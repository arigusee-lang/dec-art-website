import { source } from '../src/source.mjs';

export const assets = ['files', 'img', 'js', 'new_images'];
export const routes = JSON.parse(source('../content/routes.json'));
const paths = new Set(['index.html']);
const slugs = new Set();
for (const { path, slug, layout } of routes) {
  if (!/^(?:[a-z_]+\/)*[a-z0-9_]+(?:\.php)?\.html$/.test(path) ||
      !/^[a-z0-9_]+$/.test(slug) || !['menu', 'catalog', 'special'].includes(layout) ||
      paths.has(path) || slugs.has(slug)) {
    throw new Error(`Invalid or duplicate route: ${path} (${slug})`);
  }
  paths.add(path);
  slugs.add(slug);
}
