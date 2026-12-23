import { execFileSync } from 'node:child_process';

// Only used for migration checks and the comparison server. Builds need no Git history.
const revision = 'b090e05afd3c2be877c0448e3c12614be63eca96';
const retiredPlugins = [
  'js/jquery.ifixpng.js',
  'js/plugins/dock/js/interface.js',
  'js/plugins/toggleElements/js/jquery.toggleElements.pack.js',
  'js/jqueryslidemenu.js',
  'js/plugins/ad_gallery/js/jquery.ad-gallery.pack.js',
  'js/plugins/galleryPirobox/js/pirobox.min.js',
];

export function originalFiles() {
  const html = execFileSync('git', ['ls-tree', '-r', '--name-only', revision], { encoding: 'utf8' })
    .split(/\r?\n/).filter(file => file.endsWith('.html'));
  const retiredTextures = execFileSync('git', ['ls-tree', '-r', '--name-only', revision, '--',
    'files/textures/menu_ukr', 'files/textures/meny', 'files/textures/monotype.eot', 'files/textures/wrapper.png',
  ], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
  const paths = [...html, ...retiredPlugins, ...retiredTextures];
  const batch = execFileSync('git', ['cat-file', '--batch'], {
    input: paths.map(file => `${revision}:${file}\n`).join(''),
    maxBuffer: 8 * 1024 * 1024,
  });
  let offset = 0;
  return new Map(paths.map(file => {
    const end = batch.indexOf(10, offset);
    const header = batch.toString('ascii', offset, end).match(/ blob (\d+)$/);
    if (!header) throw new Error(`Missing reference file: ${file}`);
    const start = end + 1;
    offset = start + Number(header[1]) + 1;
    return [file, batch.subarray(start, offset - 1)];
  }));
}

// Only these retired features may disappear from the original HTML.
export function withoutRetiredFeatures(html) {
  return html
    .replace(/<!-- Yandex\.Metrika counter -->[\s\S]*?<!-- \/Yandex\.Metrika counter -->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, script => {
      if (/var _gaq|function equalHeight\(|#toggletest1|jquery\.ifixpng\.js|jquery\.toggleElements\.pack\.js|dock\/js\/interface\.js/.test(script)) return '';
      return script.replace(/\$\('img\[src\$=\.png\]'\)\.ifixpng\(\);/g, '');
    })
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (tag, css) =>
      !css.trim() || css.includes('toggleElements.css') ? '' : tag)
    .replace(/<div id="search">\s*<form action="#"[\s\S]*?<\/form>\s*<\/div>/g, '');
}
