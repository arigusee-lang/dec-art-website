import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { assets, routes } from './site.mjs';
import { originalFiles } from './original.mjs';
import { api, stagedImage } from './cms.mjs';
import { adminAuth } from './auth.mjs';

const authorized = adminAuth();

const adminOnly = process.argv.includes('--admin');
const original = adminOnly ? null : originalFiles();

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject'
};
const allowed = new Set(['index.html', ...routes.map(route => route.path)]);
const targets = adminOnly ? [[4323, 'dist']] : [[4321, '.'], [4322, 'dist']];
for (const [port, root] of targets) {
  createServer(async (req, res) => {
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host)) return res.writeHead(403).end();
    try {
      const url = new URL(req.url, 'http://localhost');
      let path = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
      const staged = root === 'dist' && stagedImage(path);
      if (root === 'dist' && (path === 'admin' || path.startsWith('admin/') || staged)
          && !authorized(req, res)) return;
      if (root === 'dist' && path.startsWith('admin/api/')) return await api(req, res, path);
      if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
      if (path === 'admin' || path === 'admin/') path = 'admin/index.html';
      const admin = root === 'dist' && /^admin\/[a-z-]+\.(js|html|css)$/.test(path);
      const parts = path.split('/');
      if ((!admin && !allowed.has(path) && !assets.includes(parts[0])) || /[\\:\0]/.test(path) || parts.includes('..')) {
        return res.writeHead(404).end();
      }
      const data = (root === '.' ? original.get(path) : staged) ?? await readFile(admin ? path : join(root, path));
      if (admin) res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.writeHead(200, {
        'Content-Type': types[extname(path).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1', () => {
    if (root === 'dist') console.log(`CMS: http://127.0.0.1:${port}/admin/`);
    console.log(`${root === '.' ? 'Original' : 'Build'}: http://127.0.0.1:${port}/`);
  });
}
