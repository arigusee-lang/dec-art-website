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
let publishError = '', conflicts = [];

async function refreshPublication() {
  canPublish = false;
  const config = await request('config');
  cloud = config.cloud === true;
  drafts = config.drafts || [];
  conflicts = config.conflicts || [];
  deploying = !!config.deploying;
  canPublish = !!config.canPublish;
  publishError = config.publishError || '';
}
function draftData() {
  if (mode === 'settings') {
    const {sliderEffect = '7', sliderPause = 2600, ...settings} = current.settings;
    return {settings:{...settings, sliderEffect, sliderPause}, slides: images.map(item => item.src.replace(/^\//,''))};
  }
  return {text:editor?.getHTML() ?? current.text, images};
}

function status(message, error = false) {
  el('status').textContent = message;
  el('status').classList.toggle('error', error);
}
function controls() {
  const locked = busy || uploads > 0;
  const actions = actionState({locked,current,dirty,drafts,slug,deploying,canPublish});
  if (mode === 'settings' && el('slider-pause')?.validity.valid === false) actions.preview = actions.save = false;
  for (const [id, enabled] of Object.entries(actions)) el(id).disabled = !enabled;
  el('publish').hidden = !cloud;
  el('publish-note').textContent = !cloud ? '' : deploying
    ? 'Сайт оновлюється. Перезавантажте сторінку після завершення.'
    : dirty ? 'Спочатку збережіть чернетку'
    : drafts.length ? (canPublish ? 'Чернеток до публікації: ' + drafts.length : publishError || 'Публікація тимчасово недоступна')
    : '';
  el('discard').hidden = !dirty;
  el('discard').disabled = locked;
  if (cloud && conflicts.length && !deploying) el('publish-note').textContent = 'Конфлікт чернеток: ' + conflicts.map(s => pages.find(p => p.slug === s)?.name || (s === 'settings' ? 'Налаштування' : s)).join(', ');
  el('draft-conflict').hidden = !current?.conflict;
  el('keep-draft').disabled = el('drop-draft').disabled = locked;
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
  if (mode === 'settings') {
    const field = document.createElement('label');
    field.className = 'slider-effect';
    field.textContent = 'Анімація переходу';
    const select = document.createElement('select');
    for (const {value, label} of current.sliderEffects) select.add(new Option(label, value));
    select.value = current.settings.sliderEffect ?? '7';
    select.onchange = () => {current.settings.sliderEffect = select.value; changed();};
    field.append(select);
    const pauseField = document.createElement('label');
    pauseField.className = 'slider-effect';
    pauseField.textContent = 'Інтервал показу (с)';
    const pause = document.createElement('input');
    pause.id = 'slider-pause';
    pause.type = 'number';
    pause.min = '0.5';
    pause.max = '60';
    pause.step = '0.1';
    pause.required = true;
    pause.value = (current.settings.sliderPause ?? 2600) / 1000;
    pause.oninput = () => {current.settings.sliderPause = Math.round(pause.valueAsNumber * 1000); changed();};
    pause.onchange = () => {if (!pause.validity.valid) pause.reportValidity();};
    pauseField.append(pause);
    const settings = document.createElement('div');
    settings.className = 'slider-settings';
    settings.append(field, pauseField);
    el('gallery').prepend(settings);
  }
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
    if (section === 'settings' && !Array.isArray(data.sliderEffects)) {
      throw new Error('Локальний сервер використовує стару версію CMS. Перезапустіть preview.cmd та оновіть сторінку.');
    }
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
  if (!cloud || el('publish').disabled) return;
  const prompt = 'Опублікувати всі збережені чернетки на ' + location.hostname + '? Зміни буде передано до GitHub, після чого Cloudflare Pages розпочне збірку.';
  if (!confirm(prompt)) return;
  busy = true;
  controls();
  status('Публікація триває…');
  try {
    const result = await request('publish', {target:'cloudflare'});
    deploying = true;
    canPublish = false;
    status('Зміни передано до GitHub. Збірка Cloudflare Pages очікується.' +
      (result.commit ? ' Коміт: ' + result.commit.slice(0, 7) : ''));
  } catch (e) { status(e.message, true); }
  finally { busy = false; controls(); }
};
el('discard').onclick = () => openPage(slug,mode,true);
async function resolveDraft(choice) {
  if (busy || uploads || !current?.conflict) return;
  const prompt = choice === 'keep'
    ? 'Залишити поточний вміст чернетки замість новішої версії з GitHub? Зміни буде збережено як чернетку, без публікації.'
    : 'Видалити чернетку та відкрити опубліковану версію? Незбережені зміни також буде втрачено.';
  if (!confirm(prompt)) return;
  busy = true;
  controls();
  let resolved = false;
  try {
    const data = await request('resolve/' + slug, {...(choice === 'keep' ? draftData() : {}), choice, revision:current.revision, baseRevision:current.baseRevision});
    if (data.gallery) pages.find(p => p.slug === slug).count = data.gallery.images.length;
    dirty = false;
    resolved = true;
  } catch (e) { status(e.message,true); }
  finally {busy = false;controls();}
  if (resolved) await openPage(slug,mode,true);
}
el('keep-draft').onclick = () => resolveDraft('keep');
el('drop-draft').onclick = () => resolveDraft('discard');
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
  navigation();
  await openPage('glavnaya','pages');
} catch (e) {status(e.message,true);}
