import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { assets, routes } from './site.mjs';

const source = fileURLToPath(new URL('../', import.meta.url));
const readText = path => readFileSync(path, 'utf8');
const readJSON = path => JSON.parse(readText(path));
const routePath = slug => routes.find(route => route.slug === slug).path;

test('CMS API on a temporary site copy', async t => {
  const cwd = process.cwd();
  const temp = realpathSync(tmpdir());
  const site = realpathSync(mkdtempSync(join(temp, 'decart-cms-')));
  const server = createServer();
  t.after(async () => {
    if (server.listening) await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
    process.chdir(cwd);
    assert.equal(dirname(site), temp);
    assert.match(relative(temp, site), /^decart-cms-[a-zA-Z0-9]+$/);
    rmSync(site, { recursive: true, force: true });
  });

  for (const path of ['admin', 'content', 'scripts', 'src', ...assets]) {
    cpSync(join(source, path), join(site, path), { recursive: true });
  }
  process.chdir(site);
  execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });
  const { api, stagedImage } = await import(pathToFileURL(resolve('scripts/cms.mjs')).href);
  const { adminAuth } = await import(pathToFileURL(resolve('scripts/auth.mjs')).href);
  await t.test('local login persists and rejects missing or invalid credentials', () => {
    if (process.env.CMS_USER !== undefined || process.env.CMS_PASSWORD !== undefined) return;
    const authorize = adminAuth();
    const {username, password} = readJSON('.cms.local.json');
    const res = {setHeader() {}, writeHead(code, headers) {
      assert.equal(code, 401);
      assert.match(headers['WWW-Authenticate'], /^Basic /);
      return {end() {}};
    }};
    const headers = {authorization:'Basic ' + Buffer.from(username + ':' + password).toString('base64')};
    assert.equal(authorize({headers:{}}, res), false);
    assert.equal(authorize({headers:{authorization:'Basic YmFk'}}, res), false);
    assert.equal(adminAuth()({headers}, res), true);
  });
  server.on('request', (req, res) => api(req, res, new URL(req.url, 'http://localhost').pathname.slice(1)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${server.address().port}`;

  async function request(path, { draft, origin = endpoint, status = 200 } = {}) {
    const options = draft === undefined ? {} : {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-decart': 'local' },
      body: JSON.stringify(draft),
    };
    const res = await fetch(`${endpoint}/admin/api/${path}`, options);
    const result = await res.json();
    assert.equal(res.status, status, `${path}: ${result.error ?? res.statusText}`);
    if (status !== 200) assert.equal(typeof result.error, 'string');
    return result;
  }

  const draftFor = page => ({ revision: page.revision, text: page.text, images: page.gallery?.images });

  await t.test('local CMS does not publish to hosting', async () => {
    const config = await request('config');
    assert.equal(config.canPublish, false);
    await request('publish', {draft:{target:'cms-preview'}, status:403});
    await request('publish', {draft:{target:'cloudflare'}, status:403});
    await request('publish', {draft:{target:'live'}, status:403});
    await request('publish', {draft:{target:'cms-preview'}, origin:'https://example.org', status:403});
  });

  await t.test('lists, reads, and previews every page', async () => {
    const pages = await request('pages');
    assert.deepEqual(pages.map(({ slug, path }) => ({ slug, path })),
      routes.map(({ slug, path }) => ({ slug, path })));
    for (const { slug, path, count, name } of pages) {
      assert.ok(name, slug);
      const page = await request(`read/${slug}`);
      const content = readText(`content/pages/${slug}.html`).replace(/\r\n/g, '\n');
      const built = readText(`dist/${path}`);
      assert.match(page.revision, /^[a-f0-9]{64}$/, slug);
      assert.equal(page.before + page.text + page.after, content, slug);
      assert.equal(count, page.gallery?.images.length ?? 0, slug);
      const preview = await request(`preview/${slug}`, { draft: draftFor(page) });
      assert.equal(preview.path, path, slug);
      assert.equal(preview.html, built, slug);
    }
  });

  await t.test('previews text, rejects foreign origins, and detects stale revisions', async () => {
    const slug = 'nashi_uslugi';
    const path = routePath(slug);
    const page = await request(`read/${slug}`);
    const originalContent = readText(`content/pages/${slug}.html`);
    const originalBuild = readText(`dist/${path}`);
    const text = page.text + '\n<p>CMS text edit &amp; preview</p>\n';
    const draft = { ...draftFor(page), text };
    const preview = await request(`preview/${slug}`, { draft });
    assert.ok(preview.html.includes(text));
    await request(`save/${slug}`, { draft, origin: 'https://other.invalid', status: 403 });
    assert.equal(readText(`content/pages/${slug}.html`), originalContent);
    assert.equal(readText(`dist/${path}`), originalBuild);

    const saved = await request(`save/${slug}`, { draft });
    assert.equal(saved.text, text);
    assert.notEqual(saved.revision, page.revision);
    assert.equal(readText(`content/pages/${slug}.html`), page.before + text + page.after);
    assert.equal(readText(`dist/${path}`), preview.html);
    await request(`save/${slug}`, { draft, status: 409 });
    await request(`preview/${slug}`, { draft, status: 409 });
    assert.deepEqual(await request(`read/${slug}`), saved);
  });

  await t.test('stages and saves a JPEG pair with gallery edits', async () => {
    const slug = 'fotogalereya';
    const path = routePath(slug);
    const galleryPath = `content/galleries/${slug}.json`;
    const page = await request(`read/${slug}`);
    const originalBuild = readText(`dist/${path}`);
    const [first, second, ...rest] = page.gallery.images;
    const big = readFileSync(first.href.slice(6));
    const small = readFileSync(first.src.slice(6));
    await request('upload', { draft: { big: 'invalid', small: 'invalid' }, status: 400 });
    const upload = await request('upload', {
      draft: { big: big.toString('base64'), small: small.toString('base64') },
    });
    const uploaded = { ...upload, title: 'CMS "caption"', alt: 'CMS <alt>' };
    const images = [uploaded, second, first, ...rest];
    const draft = { ...draftFor(page), images };
    const uploadedFiles = [[uploaded.href.slice(6), big], [uploaded.src.slice(6), small]];
    const preview = await request(`preview/${slug}`, { draft });
    assert.ok(preview.html.includes('CMS &quot;caption&quot;'));
    assert.ok(preview.html.includes('CMS &lt;alt&gt;'));
    assert.ok(preview.html.indexOf(uploaded.href) < preview.html.indexOf(second.href));
    assert.ok(preview.html.indexOf(second.href) < preview.html.indexOf(first.href));
    assert.deepEqual(readJSON(galleryPath), page.gallery);
    assert.equal(readText(`dist/${path}`), originalBuild);
    for (const [file, bytes] of uploadedFiles) {
      assert.deepEqual(stagedImage(file), bytes);
      assert.equal(existsSync(file), false);
      assert.equal(existsSync(`dist/${file}`), false);
    }

    const saved = await request(`save/${slug}`, { draft });
    assert.notEqual(saved.revision, page.revision);
    assert.deepEqual(saved.gallery.images, images);
    assert.deepEqual(readJSON(galleryPath), { ...page.gallery, images });
    assert.equal(readText(`dist/${path}`), preview.html);
    for (const [file, bytes] of uploadedFiles) {
      assert.equal(stagedImage(file), undefined);
      assert.deepEqual(readFileSync(file), bytes);
      assert.deepEqual(readFileSync(`dist/${file}`), bytes);
    }
  });

  await t.test('previews and saves shared settings and a slider JPEG', async () => {
    const current = await request('read/settings');
    assert.deepEqual(current.settings, readJSON('content/settings.json'));
    assert.deepEqual(current.slides, readJSON('content/slider.json'));
    const home = routePath('glavnaya');
    const catalog = routePath('avstriyskie');
    const originalHome = readText(`dist/${home}`);
    const originalCatalog = readText(`dist/${catalog}`);
    const slide = readFileSync('files/WowSlider/Images/5.jpg');
    const { src } = await request('upload', { draft: { slider: true, big: slide.toString('base64') } });
    const uploaded = src.slice(1);
    const settings = { ...current.settings, address: 'CMS address & studio', sliderEffect: '13', sliderPause: 4500 };
    const slides = [uploaded, ...current.slides.slice(1)];
    const draft = { revision: current.revision, settings, slides };
    const preview = await request('preview/settings', { draft });
    assert.equal(preview.path, home);
    assert.ok(preview.html.includes('CMS address &amp; studio'));
    assert.ok(preview.html.includes(uploaded));
    assert.ok(preview.html.includes('data-effect="13"'));
    assert.ok(preview.html.includes('data-pause="4500"'));
    assert.equal(current.sliderEffects.length, 17);
    for (const {value} of current.sliderEffects) {
      const effectPreview = await request('preview/settings', { draft: {...draft, settings: {...settings, sliderEffect: value}} });
      assert.ok(effectPreview.html.includes(`data-effect="${value}"`));
    }
    await request('preview/settings', { draft: {...draft, settings: {...settings, sliderEffect: '99'}}, status: 400 });
    for (const sliderPause of [0, 60500, 555, '4500', null]) {
      await request('preview/settings', { draft: {...draft, settings: {...settings, sliderPause}}, status: 400 });
    }
    assert.deepEqual(readJSON('content/settings.json'), current.settings);
    assert.deepEqual(readJSON('content/slider.json'), current.slides);
    assert.equal(readText(`dist/${home}`), originalHome);
    assert.equal(readText(`dist/${catalog}`), originalCatalog);
    assert.equal(existsSync(uploaded), false);
    assert.deepEqual(stagedImage(uploaded), slide);

    const saved = await request('save/settings', { draft });
    assert.notEqual(saved.revision, current.revision);
    assert.deepEqual(saved.settings, settings);
    assert.deepEqual(saved.slides, slides);
    assert.deepEqual(readJSON('content/settings.json'), settings);
    assert.deepEqual(readJSON('content/slider.json'), slides);
    assert.equal(readText(`dist/${home}`), preview.html);
    assert.ok(readText(`dist/${catalog}`).includes('CMS address &amp; studio'));
    assert.ok(readText(`dist/${catalog}`).includes('data-effect="13"'));
    assert.ok(readText(`dist/${catalog}`).includes('data-pause="4500"'));
    assert.equal(stagedImage(uploaded), undefined);
    assert.deepEqual(readFileSync(uploaded), slide);
    assert.deepEqual(readFileSync(`dist/${uploaded}`), slide);
    await request('save/settings', { draft, status: 409 });
    assert.deepEqual(await request('read/settings'), saved);
  });
});
