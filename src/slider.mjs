import { source, isAsset } from './source.mjs';

export const defaultSliderEffect = '7';
export const defaultSliderPause = 2600;
export const sliderEffects = Object.entries({
  1: 'Смуги знизу (справа наліво)',
  2: 'Смуги знизу (зліва направо)',
  3: 'Смуги зверху (справа наліво)',
  4: 'Смуги зверху (зліва направо)',
  5: 'Зустрічні смуги (справа наліво)',
  6: 'Зустрічні смуги (зліва направо)',
  7: 'Горизонтальні смуги (справа наліво)',
  8: 'Горизонтальні смуги (зліва направо)',
  9: 'Шторка справа',
  10: 'Шторка зліва',
  11: 'Шторка знизу',
  12: 'Шторка зверху',
  13: 'Плавне розчинення',
  14: 'Діагональна мозаїка',
  15: 'Мозаїка у зворотному напрямку',
  16: 'Випадкові плитки',
  17: 'Розчинення плитками',
}).map(([value, label]) => ({ value, label }));

export function sliderEffect(value = defaultSliderEffect) {
  if (!sliderEffects.some(effect => effect.value === value)) {
    throw new Error('Невідомий ефект анімації банера');
  }
  return value;
}

export function sliderPause(value = defaultSliderPause) {
  if (!Number.isInteger(value) || value < 500 || value > 60000 || value % 100 !== 0) {
    throw new Error('Інтервал показу фото має бути від 0,5 до 60 секунд (крок 0,1 секунди)');
  }
  return value;
}

export function readSlider() {
  return JSON.parse(source('../content/slider.json'));
}

export function insertSlider(html, path, images = readSlider(), exists = isAsset, effect = defaultSliderEffect, pause = defaultSliderPause) {
  for (const image of images) {
    if (!/^files\/WowSlider\/Images\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(image) || !exists(image)) {
      throw new Error(`Invalid slider image: ${image}`);
    }
  }
  return html.replace(/^([ \t]*)<!-- slider -->$/m, (_, indent) =>
    images.map((image, index) => {
      const src = '/' + image;
      // The older tab-indented template omits the space on slides 1 and 4.
      const space = indent.startsWith('\t') && (index === 0 || index === 3) ? '' : ' ';
      return `${indent}<img src="${src}"${space}/>`;
    }).join('\n')
  ).replace(/(<script src="[^"]*\/WowSlider\/js-image-slider\.js")/, `$1 data-effect="${sliderEffect(effect)}" data-pause="${sliderPause(pause)}"`);
}
