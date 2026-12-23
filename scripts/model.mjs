import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { routes } from './site.mjs';
import { renderPage, readSettings } from '../src/page.mjs';
import { readSlider, sliderEffect, defaultSliderEffect, sliderEffects, sliderPause, defaultSliderPause } from '../src/slider.mjs';
import { read } from '../src/template.mjs';

export const names = {
  glavnaya: 'Головна', nashi_uslugi: 'Наші послуги', fotogalereya: 'Фотогалерея',
  send: 'Контакти', elektrokarnizy: 'Електрокарнизи', avstriyskie: 'Австрійські штори',
  eksklyuzivnie_kovri: 'Ексклюзивні килими', frantcuzskie: 'Французькі штори',
  karnizi_i_karniznie_sistemi: 'Карнизи та системи', lazernaya_perforatsiya: 'Лазерна перфорація',
  menyu: 'Меню', motorizirovannie: 'Моторизовані карнизи', new_metallicheskie_tcepi: 'Металеві ланцюги',
  plisse_354: 'Штори плісе', podushky_i_pokryvala: 'Подушки й покривала',
  profilnie_alyuminievie: 'Профільні карнизи', rimskie: 'Римські штори', rulonnie_shtori: 'Рулонні штори',
  shtory: 'Штори', solntcezaschitnie_sistemi: 'Сонцезахисні системи', tkanevie_roleti: 'Тканинні ролети',
  tkani_dlya_shtor: 'Тканини для штор', trubchatie_dekorativnie: 'Трубчасті карнизи',
  yaponskie: 'Японські штори', zhalyuzi_353: 'Дерев’яні жалюзі',
};

const json = value => JSON.stringify(value, null, 2) + '\n';
const version = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const find = slug => routes.find(route => route.slug === slug);

export function parts(slug, html) {
  // Keep the map, feedback form, breadcrumbs and gallery outside the editor.
  let start = html.match(/^\s*<div class="acc_breedcrump">[\s\S]*?<\/div>/)?.[0].length ?? 0;
  let end = html.indexOf('<!-- gallery -->');
  if (end < 0) end = html.length;
  if (slug === 'send') {
    start = html.indexOf('<table', html.indexOf('class="contact-table"'));
    end = html.indexOf('</table>', start) + 8;
    if (start < 0 || end < start) throw new Error('Не знайдено блок контактів');
  }
  return { before: html.slice(0, start), text: html.slice(start, end), after: html.slice(end) };
}

export function getPage(slug, files = {}) {
  const page = files['content/pages/' + slug + '.html'] ?? read('../content/pages/' + slug + '.html');
  const gallery = page.includes('<!-- gallery -->') ? JSON.parse(files['content/galleries/' + slug + '.json'] ?? read('../content/galleries/' + slug + '.json')) : null;
  return { ...parts(slug, page), gallery, revision: version([page, gallery]) };
}
export function getSettings(files = {}) {
  const settings = files['content/settings.json'] ? JSON.parse(files['content/settings.json']) : readSettings();
  const slides = files['content/slider.json'] ? JSON.parse(files['content/slider.json']) : readSlider();
  return { settings, slides, sliderEffects, revision: version([settings, slides]) };
}

export function decode(value) {
  const data = Buffer.from(value, 'base64');
  if (data.length < 20 || data.readUInt16BE() !== 0xffd8 || data.readUInt16BE(data.length - 2) !== 0xffd9) {
    throw new Error('Потрібне зображення JPEG');
  }
  return data;
}

export function prepare(slug, draft, current, exists, defaults = {}) {
  const global = slug === "settings";
  if (draft.revision !== current.revision) {
    throw Object.assign(new Error('Файл змінився. Скопіюйте свої правки і оновіть сторінку.'), { status: 409 });
  }
  const files = new Map();
  const options = { exists, ...defaults };
  if (global) {
    if (!Array.isArray(draft.slides) || !draft.slides.length) throw new Error('Залиште хоча б одне фото');
    options.slides = draft.slides;
    options.settings = Object.fromEntries(Object.keys(current.settings).filter(k => !['sliderEffect', 'sliderPause'].includes(k)).map(k => [k, draft.settings[k]]));
    const effect = sliderEffect(draft.settings.sliderEffect === undefined ? current.settings.sliderEffect : draft.settings.sliderEffect);
    const pause = sliderPause(draft.settings.sliderPause === undefined ? current.settings.sliderPause : draft.settings.sliderPause);
    // Omit the default to preserve existing settings revisions and drafts.
    if (effect !== defaultSliderEffect) options.settings.sliderEffect = effect;
    if (pause !== defaultSliderPause) options.settings.sliderPause = pause;
    files.set('content/settings.json', json(options.settings));
    files.set('content/slider.json', json(options.slides));
  } else {
    if (typeof draft.text !== 'string' || /<\s*(?:script|iframe|object|embed|form|base|style|link|meta|svg|math)\b|\son\w+\s*=|javascript\s*:|<!--\s*(?:gallery|slider)/i.test(draft.text)) {
      throw new Error('Перевірте HTML. Скрипти, форми та службові блоки заборонено.');
    }
    if (slug === 'send' && !/^<table\b[^>]*>[\s\S]*<\/table>$/i.test(draft.text)) {
      throw new Error('Збережіть таблицю контактів.');
    }
    options.html = current.before + draft.text + current.after;
    files.set('content/pages/' + slug + '.html', options.html);
    if (current.gallery) {
      if (!Array.isArray(draft.images) || !draft.images.length) throw new Error('Залиште хоча б одне фото');
      options.gallery = { ...current.gallery, images: draft.images };
      for (const image of draft.images) {
        for (const url of [image.href, image.src]) {
          if (!/^\.\.\/\.\.\/img\/gallery\/(big|small)\/[\w.-]+\.(?:jpe?g|webp|png)$/i.test(url) || !exists(url.slice(6))) {
            throw new Error('Не знайдено фото. Завантажте його повторно.');
          }
        }
      }
      files.set('content/galleries/' + slug + '.json', json(options.gallery));
    }
  }
  const target = find(global ? 'glavnaya' : slug);
  const html = renderPage(target, options);
  return { files, target, html, options };
}
