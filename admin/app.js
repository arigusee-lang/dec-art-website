import { request } from './upload.js';
import { mountGallery } from './gallery.js';
import { mountEditor } from './editor.js';
import { actionState } from './actions.js';

const el = id => document.getElementById(id);
const modes = [...document.querySelectorAll('nav button')];
const primary = ['glavnaya', 'nashi_uslugi', 'fotogalereya', 'send'];
let pages = [], mode = 'pages', slug, current, editor, images;
let dirty = false, busy = false, uploads = 0, tab = 'text', cloud = false;
let drafts = [], deploying = false, canPublish = false, baseline;
let publishError = '';

async function refreshPublication() {
  canPublish = false;
  const config = await request('config');
  cloud = config.cloud === true;
  drafts = config.drafts || [];
  deploying = !!config.deploying;
  canPublish = !!config.canPublish;
  publishError = config.publishError || '';
}
function draftData() {
  return mode === 'settings'
    ? {settings:current.settings, slides: images.map(item => item.src.replace(/^\//,''))}
    : {text:editor?.getHTML() ?? current.text, images};
}

function status(message, error = false) {
  el('status').textContent = message;
  el('status').classList.toggle('error', error);
}
function controls() {
  const locked = busy || uploads > 0;
  const actions = actionState({locked,current,dirty,drafts,slug,deploying,canPublish});
  for (const [id, enabled] of Object.entries(actions)) el(id).disabled = !enabled;
  el('publish-note').textContent = deploying
    ? 'Сайт оновлюється. Перезавантажте сторінку після завершення.'
    : dirty ? 'Спочатку збережіть чернетку'
    : drafts.length ? (canPublish ? 'Чернеток до публікації: ' + drafts.length : publishError || 'Публікація тимчасово недоступна')
    : '';
  el('discard').hidden = !dirty;
  el('discard').disabled = locked;
  el('body').inert = el('gallery').inert = busy;
}
function changed() {
  dirty = JSON.stringify(draftData()) !== baseline;
  status(dirty ? 'Є незбережені зміни' : drafts.includes(slug) ? 'Чернетку збережено' : 'Немає змін');
  controls();
  const count = el('photoCount');
  if (count) count.textContent = images.length;
}
function button(label, fn, active) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = fn;
  b.setAttribute('aria-pressed', String(active));
  return b;
}
function navigation() {
  for (const b of modes) b.setAttribute('aria-pressed', String(mode === b.dataset.mode));
  const list = el('list');
  list.replaceChildren();
  document.querySelector('.search').hidden = mode === 'settings';
  if (mode === 'settings') {
    list.append(button('Контакти та адреса', () => show('text'), tab === 'text'),
      button('Слайдер головної', () => show('gallery'), tab === 'gallery'));
    return;
  }
  const query = el('filter').value.toLowerCase().trim();
  const visible = pages.filter(p => (mode !== 'photos' || p.count) && p.name.toLowerCase().includes(query));
  for (const main of [true, false]) {
    const group = visible.filter(p => primary.includes(p.slug) === main);
    if (!group.length) continue;
    const label = document.createElement('small');
    label.textContent = main ? 'Основні' : 'Каталог';
    list.append(label);
    for (const page of group) {
      const row = button(page.name, () => openPage(page.slug, mode), page.slug === slug);
      if (mode === 'photos') {
        const badge = document.createElement('span');
        badge.textContent = page.count;
        row.append(badge);
      }
      list.append(row);
    }
  }
  if (!visible.length) list.textContent = 'Нічого не знайдено';
}
function show(next) {
  tab = next;
  el('body').hidden = next !== 'text';
  el('gallery').hidden = next !== 'gallery';
  el('tabs').replaceChildren();
  if (mode === 'settings') {
    el('title').textContent = next === 'text' ? 'Налаштування сайту' : 'Слайдер головної';
    navigation();
  } else if (editor && images) {
    const count = document.createElement('span');
    count.id = 'photoCount';
    count.textContent = images.length;
    const photos = button('Фотографії ', () => show('gallery'), next === 'gallery');
    photos.append(count);
    el('tabs').append(button('Текст сторінки', () => show('text'), next === 'text'), photos);
  }
}
function settingsForm() {
  const form = document.createElement('div');
  form.className = 'fields';
  const labels = {city:'Місто', address:'Адреса', note:'Примітка до адреси', phone1:'Телефон 1', phone2:'Телефон 2', email:'Електронна пошта'};
  for (const [key, name] of Object.entries(labels)) {
    const label = document.createElement('label');
    label.textContent = name;
    const input = document.createElement('input');
    input.type = key === 'email' ? 'email' : 'text';
    input.value = current.settings[key];
    input.maxLength = 150;
    input.oninput = () => {current.settings[key] = input.value; changed();};
    label.append(input);
    form.append(label);
  }
  const hint = document.createElement('p');
  hint.textContent = 'Контактні дані використовуються у відповідних блоках сайту.';
  form.append(hint);
  el('body').append(form);
}
function mount() {
  const page = pages.find(p => p.slug === slug);
  editor?.destroy();
  editor = null;
  images = null;
  el('body').replaceChildren();
  el('gallery').replaceChildren();
  el('kind').textContent = {pages:'Редагування сторінки',photos:'Фотографії',settings:'Налаштування'}[mode];
  if (mode === 'settings') {
    settingsForm();
    images = current.slides.map(path => ({src:'/' + path, href:'/' + path}));
  } else {
    el('title').textContent = page.name;
    document.querySelector('.visit').href = '/' + page.path;
    if (slug !== 'fotogalereya') editor = mountEditor(el('body'), current.text, changed);
    images = current.gallery?.images;
  }
  if (images) mountGallery(el('gallery'), images, changed, {slider: mode === 'settings'});
  show(slug === 'fotogalereya' || mode === 'photos' ? 'gallery' : 'text');
  navigation();
}
async function openPage(next, section, reset = false) {
  if (busy || uploads) return;
  if (!reset && next === slug && section === mode) return;
  if (dirty && !confirm('Відкинути незбережені зміни?')) return;
  busy = true;
  controls();
  try {
    const data = await request('read/' + next);
    if (mode !== section) el('filter').value = '';
    current = data;
    mode = section;
    slug = next;
    dirty = false;
    document.querySelector('.visit').href = '/';
    mount();
    baseline = JSON.stringify(draftData());
    await refreshPublication();
    status('Сторінку завантажено');
    window.scrollTo(0,0);
  } catch (e) { status(e.message, true); }
  finally { busy = false; controls(); }
}
async function submit(save) {
  if (el(save ? 'save' : 'preview').disabled) return;
  busy = true;
  controls();
  try {
    const data = draftData();
    const result = await request((save ? 'save/' : 'preview/') + slug, {...data,revision:current.revision});
    if (save) {
      current.revision = result.revision;
      if (current.gallery) pages.find(p => p.slug === slug).count = images.length;
      dirty = false;
      baseline = JSON.stringify(draftData());
      await refreshPublication();
      navigation();
      status(cloud ? 'Чернетку збережено' : 'Зміни збережено');
    } else {
      const base = new URL('/' + result.path, location.origin);
      document.querySelector('iframe').srcdoc = result.html.replace('<head>', '<head><base href="' + base.href + '">');
      el('modal').showModal();
    }
  } catch (e) { status(e.message,true); }
  finally {busy = false;controls();}
}
el('filter').oninput = navigation;
el('save').onclick = () => submit(true);
el('publish').onclick = async () => {
  if (el('publish').disabled) return;
  const prompt = cloud
    ? 'Опублікувати всі збережені чернетки на ' + location.hostname + '? Зміни буде передано до GitHub, після чого Cloudflare Pages розпочне збірку.'
    : 'Опублікувати збережені зміни на локальний тестовий сайт Firebase?';
  if (!confirm(prompt)) return;
  busy = true;
  controls();
  status('Публікація триває…');
  try {
    const result = await request('publish', {target:cloud ? 'cloudflare' : 'cms-preview'});
    if (cloud) {
      deploying = true;
      canPublish = false;
      status('Зміни передано до GitHub. Збірка Cloudflare Pages очікується.' +
        (result.commit ? ' Коміт: ' + result.commit.slice(0, 7) : ''));
    } else {
      await refreshPublication();
      status('Тестовий сайт опубліковано. ');
      if (result.url) {
        const link = document.createElement('a');
        link.href = result.url;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Відкрити сайт';
        el('status').append(link);
      }
    }
  } catch (e) { status(e.message, true); }
  finally { busy = false; controls(); }
};
el('discard').onclick = () => openPage(slug,mode,true);
el('preview').onclick = () => submit(false);
el('close').onclick = () => el('modal').close();
el('modal').onclose = () => document.querySelector('iframe').removeAttribute('srcdoc');
for (const b of modes) b.onclick = () => {
  const next = b.dataset.mode;
  if (next === mode || busy || uploads) return;
  if (next === 'photos' && current?.gallery) {
    mode = next;
    el('kind').textContent = b.textContent;
    el('filter').value = '';
    show('gallery');
    navigation();
    return;
  }
  openPage(next === 'settings' ? 'settings' : next === 'photos' ? 'fotogalereya' : 'glavnaya', next);
};
window.addEventListener('uploading', e => {uploads += e.detail;controls();});
window.addEventListener('beforeunload', e => {
  if (dirty || uploads) {e.preventDefault();e.returnValue = '';}
});
window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {e.preventDefault();submit(true);}
});
try {
  pages = await request('pages');
  pages = pages.filter(p => p.slug !== 'menyu').sort((a,b) =>
    (primary.includes(a.slug) ? primary.indexOf(a.slug) : 5) - (primary.includes(b.slug) ? primary.indexOf(b.slug) : 5) ||
    a.name.localeCompare(b.name, 'uk'));
  await openPage('glavnaya','pages');
} catch (e) {status(e.message,true);}
