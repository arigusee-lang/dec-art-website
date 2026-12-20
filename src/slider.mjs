import { source, isAsset } from './source.mjs';
import { posix } from 'node:path';

export function readSlider() {
  return JSON.parse(source('../content/slider.json'));
}

export function insertSlider(html, path, images = readSlider(), exists = isAsset) {
  for (const image of images) {
    if (!/^files\/WowSlider\/Images\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(image) || !exists(image)) {
      throw new Error(`Invalid slider image: ${image}`);
    }
  }
  return html.replace(/^([ \t]*)<!-- slider -->$/m, (_, indent) =>
    images.map((image, index) => {
      const src = posix.relative(posix.dirname(path), image);
      // The older tab-indented template omits the space on slides 1 and 4.
      const space = indent.startsWith('\t') && (index === 0 || index === 3) ? '' : ' ';
      return `${indent}<img src="${src}"${space}/>`;
    }).join('\n')
  );
}
