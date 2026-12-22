import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { routes } from './site.mjs';
import { renderPage } from '../src/page.mjs';
import { names, find, getSettings, getPage, prepare, decode } from './model.mjs';
import { publishPreview } from './publish.mjs';

let publishing = false;
const savedDrafts = new Set();
const pending = new Map();

export function stagedImage(path) {
  return pending.get(path)?.data;
}

function upload({ big, small, slider }) {
  const id = randomUUID() + '.jpg';
  const href = slider ? 'files/WowSlider/Images/' + id : 'img/gallery/big/' + id;
  const src = slider ? href : 'img/gallery/small/' + id;
  const bytes = decode(big), thumb = slider ? null : decode(small);
  let size = bytes.length + (thumb?.length ?? 0);
  for (const [path, entry] of pending) {
    if (Date.now() - entry.time > 7200000) pending.delete(path);
    else size += entry.data.length;
  }
  if (size > 160 * 1024 * 1024) throw new Error('Забагато фото. Збережіть поточні зміни.');
  const time = Date.now();
  pending.set(href, { data: bytes, time });
  if (thumb) pending.set(src, { data: thumb, time });
  const prefix = slider ? '/' : '../../';
  return { href: prefix + href, src: prefix + src, title: '', alt: '' };
}

// Stage all writes first. Restore earlier files if a later rename fails.
function commit(files) {
  const staged = [], done = [];
  try {
    for (const [path, content] of files) {
      const prev = existsSync(path) ? readFileSync(path) : null;
      const temp = path + '.' + randomUUID() + '.tmp';
      staged.push({ path, prev, temp });
      writeFileSync(temp, content, { flag: 'wx' });
    }
    for (const entry of staged) {
      renameSync(entry.temp, entry.path);
      done.push(entry);
    }
  } catch (error) {
    for (const { path, prev } of done.reverse()) {
      if (prev) writeFileSync(path, prev);
      else unlinkSync(path);
    }
    throw error;
  } finally {
    for (const { temp } of staged) if (existsSync(temp)) unlinkSync(temp);
  }
}

function update(slug, draft, save) {
  const global = slug === 'settings';
  const current = global ? getSettings() : getPage(slug);
  const { files, target, html, options } = prepare(slug, draft, current, path => pending.has(path) || existsSync(path));
  if (!save) return { html, path: target.path };
  for (const route of global ? routes : [target]) {
    files.set('dist/' + route.path, route === target ? html : renderPage(route, options));
  }
  const used = new Set();
  for (const path of pending.keys()) {
    if (html.includes(path)) {
      used.add(path);
      const thumb = path.replace('/big/', '/small/');
      if (thumb !== path && pending.has(thumb)) used.add(thumb);
    }
  }
  for (const path of used) {
    files.set(path, pending.get(path).data);
    files.set('dist/' + path, pending.get(path).data);
  }
  commit(files);
  for (const path of used) pending.delete(path);
  return global ? getSettings() : getPage(slug);
}

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10 * 1024 * 1024) throw new Error('Файл завеликий');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function api(req, res, path) {
  function reply(status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  }
  try {
    const [, , action, slug] = path.split('/');
    if (req.method === 'GET') {
      if (action === 'config') return reply(200, {cloud:false,drafts:[...savedDrafts],deploying:publishing,canPublish:!publishing});
      if (action === 'pages') return reply(200, routes.map(({ slug, path }) => ({
        slug, path, name: names[slug], count: getPage(slug).gallery?.images.length ?? 0,
      })));
      if (action === 'read' && (find(slug) || slug === 'settings')) return reply(200, slug === 'settings' ? getSettings() : getPage(slug));
    }
    if (req.method === 'POST' && req.headers.origin === 'http://' + req.headers.host &&
        req.headers['content-type'] === 'application/json' && req.headers['x-decart'] === 'local') {
      const data = await body(req);
      if (publishing && (action === 'save' || action === 'publish')) {
        return reply(409, {error:'Триває публікація. Спробуйте пізніше.'});
      }
      if (path === 'admin/api/publish' && data?.target === 'cms-preview') {
        publishing = true;
        try {
          const result = await publishPreview();
          savedDrafts.clear();
          return reply(200, result);
        }
        finally { publishing = false; }
      }
      if (action === 'upload') return reply(200, upload(data));
      if (['save', 'preview'].includes(action) && (find(slug) || slug === 'settings')) {
        const result = update(slug, data, action === 'save');
        if (action === 'save' && result.revision !== data.revision) savedDrafts.add(slug);
        return reply(200, result);
      }
    }
    reply(403, { error: 'Доступ заборонено' });
  } catch (error) {
    reply(error.status || 400, { error: error.message });
  }
}
