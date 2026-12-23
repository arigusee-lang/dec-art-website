import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { assets, routes } from './site.mjs';
import { renderPage } from '../src/page.mjs';

const pages = routes.map(route => [route.path, renderPage(route)]);
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
cpSync('src/index.html', 'dist/index.html');
for (const path of assets) {
  cpSync(path, `dist/${path}`, {
    recursive: true,
    filter: src => src.replaceAll('\\', '/') !== 'files/WowSlider/Images - new'
  });
}
for (const [path, html] of pages) {
  mkdirSync(dirname(`dist/${path}`), { recursive: true });
  writeFileSync(`dist/${path}`, html);
}
console.log(`Built ${pages.length} pages and the root redirect in dist/`);
