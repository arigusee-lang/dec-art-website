import { Buffer } from 'node:buffer';
import { createHash, timingSafeEqual } from 'node:crypto';
import { admin, isAsset, sha } from '../src/source.mjs';
import { routes } from '../scripts/site.mjs';
import { names, find, getSettings, getPage, prepare, decode } from '../scripts/model.mjs';
import { github } from './github.mjs';

const branch = 'master';
const headers = {'Cache-Control':'private, no-store', 'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff'};
const json = (value,status=200) => Response.json(value,{status,headers});
const error = (text,status=400) => json({error:text},status);
const digest = value => createHash('sha256').update(value).digest();
const staged = /^(?:img\/gallery\/(?:big|small)|files\/WowSlider\/Images)\/cms-[a-f0-9-]{36}\.jpg$/;
const keys = [...routes.map(r => r.slug),'settings'].map(slug => 'draft:'+slug);
const content = (slug,files) => slug === 'settings' ? getSettings(files) : getPage(slug,files);
const expiry = {expirationTtl:30*86400};
function unpublished(drafts) {
  return [...drafts].filter(([key,draft]) => draft &&
    content(key.slice(6),draft.files).revision !== content(key.slice(6)).revision);
}

async function upload(store,data) {
  const name = 'cms-'+crypto.randomUUID()+'.jpg';
  const big = decode(data.big);
  if (data.slider) {
    const path = 'files/WowSlider/Images/'+name;
    await store.put(path,big.toString('base64'),expiry);
    return json({src:'/'+path,href:'/'+path});
  }
  const small = decode(data.small);
  const href = 'img/gallery/big/'+name, src = 'img/gallery/small/'+name;
  await Promise.all([store.put(href,big.toString('base64'),expiry),store.put(src,small.toString('base64'),expiry)]);
  return json({href:'../../'+href,src:'../../'+src,title:'',alt:''});
}

function media(files) {
  const paths = new Set();
  for (const text of files.values()) {
    for (const [path] of text.matchAll(/(?:img\/gallery\/(?:small|big)|files\/WowSlider\/Images)\/cms-[a-f0-9-]{36}\.jpg/g)) {
      if (!isAsset(path)) paths.add(path);
    }
  }
  return paths;
}

async function publish(env,drafts) {
  if (!env.GITHUB_TOKEN) return error('Не налаштовано доступ до GitHub.',503);
  const files = new Map();
  for (const [key, draft] of unpublished(drafts)) {
    const slug = key.slice(6);
    const base = content(slug);
    if (base.revision !== draft.base) return error('Сторінка змінилася у GitHub: '+slug,409);
    for (const entry of Object.entries(draft.files)) files.set(...entry);
  }
  if (!files.size) return error('Немає змін для публікації.');
  const images = media(files);
  if (images.size > 38) return error('Забагато нових фото для однієї публікації. Розділіть зміни.');
  const blobs = images.size ? await env.DRAFTS.get([...images], 'text') : new Map();
  for (const path of images) {
    const data = blobs.get(path);
    if (!data) return error('Фото недоступне. Завантажте його знову.');
    files.set(path,Buffer.from(data,'base64'));
  }
  const commit = await github(env.GITHUB_TOKEN).commit(branch,sha,files,'Publish DecArt CMS changes');
  // Keep drafts until the new deployment serves their exact revisions.
  return json({commit});
}

async function api(request,env,url) {
  const store = env.DRAFTS;
  if (!store) return error('Не підключено сховище чернеток.',503);
  const route = url.pathname.slice('/admin/api/'.length);
  const get = request.method === 'GET';
  let data;
  if (!get) {
    if (request.method !== 'POST' || request.headers.get('origin') !== url.origin ||
        request.headers.get('x-decart') !== 'local' || request.headers.get('content-type') !== 'application/json') {
      return error('Доступ заборонено.',403);
    }
    if (+request.headers.get('content-length') > 10*1024*1024) return error('Файл завеликий.',413);
    try { data = await request.json(); } catch { return error('Невірний запит.'); }
    if (route === 'upload') return upload(store,data);
  }
  if (get && route === 'config') {
    const pending = unpublished(await store.get(keys,'json'));
    const drafts = pending.map(([key]) => key.slice(6));
    const conflicts = pending.filter(([key,draft]) => draft.base !== content(key.slice(6)).revision).map(([key]) => key.slice(6));
    // A previous publication or another commit may still be deploying.
    let deploying = false, publishError = '';
    if (drafts.length && env.GITHUB_TOKEN) {
      try {
        deploying = await github(env.GITHUB_TOKEN).head(branch) !== sha;
      } catch {
        // Draft storage is independent of GitHub. Do not report a saved draft as failed.
        publishError = 'Не вдалося перевірити GitHub. Оновіть сторінку, щоб повторити спробу.';
      }
    }
    return json({cloud:true,drafts,conflicts,deploying,publishError,canPublish:!!env.GITHUB_TOKEN && !conflicts.length && !deploying && !publishError});
  }
  if (get && route === 'pages') {
    const drafts = await store.get(keys,'json');
    return json(routes.map(({slug,path})=>({slug,path,name:names[slug],
      count:getPage(slug,drafts.get('draft:'+slug)?.files).gallery?.images.length ?? 0})));
  }
  if (!get && route === 'publish' && data?.target === 'cloudflare') {
    return publish(env,await store.get(keys,'json'));
  }
  const match = route.match(/^(read|save|preview|resolve)\/([a-z0-9_]+)$/);
  if (!match || get !== (match[1] === 'read')) return error('Невірний запит.',403);
  const [,action,slug] = match;
  if (!find(slug) && slug !== 'settings') return error('Сторінку не знайдено.',404);
  const key = 'draft:'+slug;
  const draft = await store.get(key,'json');
  const base = content(slug);
  const current = draft ? content(slug,draft.files) : base;
  const conflict = !!draft && draft.base !== base.revision && current.revision !== base.revision;
  if (get) return json({...current, conflict, baseRevision:base.revision});
  if (action === 'resolve') {
    if (!conflict || data.revision !== current.revision || data.baseRevision !== base.revision) {
      return error('Версія змінилася. Оновіть сторінку.',409);
    }
    if (data.choice === 'discard') {
      await store.delete(key);
      return json(base);
    }
    if (data.choice !== 'keep') return error('Невідома дія.');
  } else if (conflict && action === 'save') {
    return error('Конфлікт із версією у GitHub. Чернетку збережено.',409);
  }
  const settings = getSettings((await store.get('draft:settings','json'))?.files);
  const resolving = action === 'resolve';
  const {files,html,target} = prepare(slug,resolving ? {...data,revision:base.revision} : data,resolving ? base : current,p=>isAsset(p)||staged.test(p),settings);
  if (action === 'preview') return json({html,path:target.path});
  const saved = Object.fromEntries(files);
  await store.put(key,JSON.stringify({base:base.revision,files:saved}),expiry);
  return json(content(slug,saved));
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const path = url.pathname.slice(1);
    const image = staged.test(path);
    if (image && isAsset(path)) return env.ASSETS.fetch(request);
    if (!image && path !== 'admin' && !path.startsWith('admin/')) return env.ASSETS.fetch(request);
    if (!env.CMS_PASSWORD || env.CMS_PASSWORD.length < 12) return error('CMS не налаштовано.',503);
    const auth = 'Basic '+Buffer.from((env.CMS_USER || 'admin')+':'+env.CMS_PASSWORD).toString('base64');
    if (!timingSafeEqual(digest(auth),digest(request.headers.get('authorization')||''))) {
      return new Response(null,{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="DecArt CMS", charset="UTF-8"'}});
    }
    try {
      if (path.startsWith('admin/api/')) return await api(request,env,url);
      if (image) {
        const encoded = await env.DRAFTS.get(path);
        const bytes = encoded ? Buffer.from(encoded,'base64') : null;
        return new Response(bytes,{status:bytes?200:404,headers:{...headers,'Content-Type':'image/jpeg'}});
      }
      const file = path === 'admin' || path === 'admin/' ? '/admin/index.html' : url.pathname;
      if (!Object.hasOwn(admin,file)) return error('Не знайдено.',404);
      const type = file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':'text/css';
      return new Response(admin[file],{headers:{...headers,'Content-Type':type+'; charset=utf-8'}});
    } catch (e) {
      if (e.status === 409) return error('Версія змінилася. Оновіть сторінку.',409);
      if (e.status || e.message.startsWith('KV ')) return error('Сервіс тимчасово недоступний. Повторіть спробу.',502);
      return error(/^[А-ЯІЇЄ]/.test(e.message) ? e.message : 'Не вдалося виконати операцію.');
    }
  }
};
