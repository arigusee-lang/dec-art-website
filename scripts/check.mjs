import { originalFiles, withoutRetiredFeatures } from './original.mjs';
import { routes } from './site.mjs';
import { Script } from 'node:vm';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const errors = [];
const baseline = process.argv.includes('--baseline');
const originals = baseline ? originalFiles() : null;
const htmlFiles = baseline ? [...originals.keys()].filter(file => file.endsWith('.html'))
  : ['index.html', ...routes.map(route => route.path)];
const galleryFiles = new Map(routes.map(route => [route.path, path.join(root, 'content/galleries', route.slug + '.json')]));
const galleryNames = new Set(readdirSync(path.join(root, 'content/galleries')));

// Decode character references before interpreting an HTML attribute as a URL.
function decodeEntities(value) {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code) => {
    if (code[0] !== '#') return named[code.toLowerCase()] ?? entity;
    const number = code[1].toLowerCase() === 'x'
      ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff)
      ? String.fromCodePoint(number) : '\ufffd';
  });
}

function galleryLinks(html) {
  const links = [];
  for (const tag of html.matchAll(/<(a|img)\b[^>]*>/gi)) {
    const attribute = tag[1].toLowerCase() === 'a' ? 'href' : 'src';
    const match = tag[0].match(new RegExp('\\s' + attribute + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'));
    if (!match) continue;
    const url = decodeEntities(match[1] ?? match[2]);
    if (/\/gallery\/(?:big|small)\//i.test(url)) links.push({ attribute, url });
  }
  return links;
}

// Windows accepts wrong-case paths. Check every directory entry explicitly.
function existsWithExactCase(base, relative) {
  let current = base;
  for (const segment of relative.split('/')) {
    if (!segment || segment === '.' || segment === '..') return false;
    if (!readdirSync(current).includes(segment)) return false;
    current = path.join(current, segment);
  }
  return statSync(current).isFile();
}

// Inline content images must survive asset cleanup just like gallery images.
function checkImageSources(html, file) {
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const match = tag.match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!match) continue;
    const src = decodeEntities(match[1] ?? match[2] ?? match[3]);
    if (/^(?:[\w+.-]+:|\/\/|#)/.test(src)) continue;
    const url = new URL(src, `https://local.invalid/${file}`);
    if (url.origin !== 'https://local.invalid') continue;
    const relative = decodeURIComponent(url.pathname.slice(1));
    if (!existsWithExactCase(dist, relative)) {
      errors.push(`${file}: missing or incorrectly cased image ${relative}`);
    }
  }
}

function comparable(html) {
  // Shared inline scripts have different indentation. Keep whitespace inside strings.
  return html.replace(/\r\n/g, '\n').replace(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi, (_, tag, js) => {
    new Script(js);
    return tag + js.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\s+/g, token => token.trim()) + '</script>';
  }).replace(/(<head>)([\s\S]*?)<\/head>/i, (_, tag, head) =>
    tag + head.replace(/>\s+</g, '><').trim() + '</head>');
}

let galleries = 0;
let pairs = 0;
let sliders = 0;
const slides = JSON.parse(readFileSync(path.join(root, 'content/slider.json'), 'utf8'));
const spaRoutes = routes.filter(route => route.slug !== 'elektrokarnizy').map(route => '/' + route.path);
for (const script of ['js/site-navigation.js', 'js/plugins/ad_gallery/js/jquery.ad-gallery.js', 'js/plugins/galleryPirobox/js/pirobox.js']) {
  try { new Script(readFileSync(path.join(dist, script), 'utf8')); }
  catch (error) { errors.push(`${script}: ${error.message}`); }
}
if (!slides.length || (baseline && slides.length !== 8)) errors.push('Unexpected number of slider images');
for (const image of slides) {
  if (!existsWithExactCase(dist, image)) errors.push(`Missing slider image: ${image}`);
}
if (htmlFiles.length !== 26) errors.push(`Expected 26 legacy HTML files, found ${htmlFiles.length}`);

for (const file of htmlFiles) {
  try {
    const html = readFileSync(path.join(dist, file), 'utf8');
    checkImageSources(html, file);
    if (/\bpopup2\b|href="[^"]*pages\/view\/stati\.html"/i.test(html)) errors.push(`${file}: retired articles menu`);
    if (spaRoutes.includes('/' + file)) {
      const expected = `src="/js/site-navigation.js" data-routes="${spaRoutes.join(' ')}"`;
      if (!html.includes(expected) || !html.includes('id="myslidemenu"') || !html.includes('id="main"') || !html.includes('id="hFooter"')) {
        errors.push(`${file}: missing SPA route configuration or shared layout`);
      }
      if (/@font-face\s*\{/i.test(html.match(/<head>[\s\S]*?<\/head>/i)?.[0] ?? '')) {
        errors.push(`${file}: fonts must be registered by the persistent shared stylesheet`);
      }
      const head = html.match(/<head>[\s\S]*?<\/head>/i)?.[0] ?? '';
      const headStyles = [...head.matchAll(/<style\b[^>]*>/gi)];
      if (!headStyles.length || headStyles.some(([tag]) => !/\bdata-dec-page-style\b/.test(tag))) {
        errors.push(`${file}: page styles must be distinguishable from runtime plugin styles`);
      }
    }
    if (baseline && comparable(withoutRetiredFeatures(originals.get(file).toString('utf8'))) !== comparable(html)) {
      errors.push(`${file}: unexpected change in markup, styles or scripts`);
    }

    const slider = html.match(/<div id="slider">([\s\S]*?)<\/div>/);
    if (slider) {
      sliders++;
      const actual = [...slider[1].matchAll(/<img src="([^"]+)"/g)]
        .map(match => match[1].startsWith('/') ? match[1].slice(1) : path.posix.join(path.posix.dirname(file), match[1]));
      if (JSON.stringify(actual) !== JSON.stringify(slides)) errors.push(`${file}: unexpected slides`);
    }
    const galleryFile = galleryFiles.get(file);
    const images = galleryFile && galleryNames.has(path.basename(galleryFile))
      ? JSON.parse(readFileSync(galleryFile, 'utf8')).images : [];
    const gallery = html.match(/<(?:ul class="ad-thumb-list"|div class="pirobox-gallery-block")>([\s\S]*?)<\/(?:ul|div)>/);
    const links = galleryLinks(gallery?.[1] ?? '');
    const expected = images.flatMap(image => [image.href, image.src]);
    if (JSON.stringify(links.map(link => link.url)) !== JSON.stringify(expected)) {
      errors.push(`${file}: gallery does not match content`);
    }
    if (!links.length) continue;
    galleries++;
    // The comparison above also verifies the order in the built HTML.
    if (links.length % 2) errors.push(`${file}: unpaired gallery link`);
    for (let index = 0; index + 1 < links.length; index += 2) {
      const big = links[index];
      const small = links[index + 1];
      pairs++;
      if (big.attribute !== 'href' || small.attribute !== 'src' ||
          !big.url.includes('/gallery/big/') ||
          big.url.replace('/gallery/big/', '/gallery/small/') !== small.url) {
        errors.push(`${file}: invalid gallery pair ${index / 2 + 1}`);
      }
      for (const { url } of [big, small]) {
        const pathname = decodeURIComponent(url.split(/[?#]/, 1)[0]);
        const relative = path.posix.normalize(path.posix.join(path.posix.dirname(file), pathname));
        if (relative.startsWith('../') || !existsWithExactCase(dist, relative)) {
          errors.push(`${file}: missing or incorrectly cased asset ${relative}`);
        }
      }
    }
  } catch (error) {
    errors.push(`${file}: ${error.message}`);
  }
}

if (sliders !== 24) errors.push(`Expected 24 sliders, found ${sliders}`);
if (galleries !== 18) errors.push(`Expected 18 galleries, found ${galleries}`);
if (baseline && pairs !== 429) errors.push(`Expected 429 gallery pairs, found ${pairs}`);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Verified ${htmlFiles.length} HTML files, ${galleries} galleries and ${pairs} image pairs.`);
}
