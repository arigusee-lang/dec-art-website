import { upload } from './upload.js';

const icons = {
  add: 'M12 5v14M5 12h14',
  drag: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  earlier: 'm15 18-6-6 6-6',
  later: 'm9 6 6 6-6 6',
  replace: 'M20 11a8 8 0 0 0-13.7-5.7L4 8m0-4v4h4m-4 5a8 8 0 0 0 13.7 5.7L20 16m0 4v-4h-4',
  remove: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
  close: 'M6 6l12 12M18 6 6 18',
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const path = document.createElementNS(namespace, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  path.setAttribute('d', icons[name]);
  svg.append(path);
  return svg;
}

function action(name, label, onClick) {
  const button = element('button', `gallery-action gallery-${name}`);
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(icon(name));
  if (onClick) button.addEventListener('click', onClick);
  return button;
}

function editField(label, value, onInput) {
  const field = element('label', 'gallery-field');
  const input = element('input', 'gallery-text');
  input.type = 'text';
  input.value = value ?? '';
  input.addEventListener('input', () => onInput(input.value));
  field.append(element('span', null, label), input);
  return field;
}

export function mountGallery(root, images, onChange, { slider = false } = {}) {
  const editor = element('section', 'gallery-editor');
  const toolbar = element('div', 'gallery-toolbar');
  const status = element('p', 'gallery-status');
  const grid = element('div', 'gallery-grid');
  const picker = element('input');
  const lightbox = element('dialog', 'gallery-lightbox');
  const fullImage = element('img', 'gallery-full-image');
  const closePreview = action('close', 'Закрити', () => lightbox.close());
  let replacement = null;
  let uploading = false;
  let dragged = null;
  let dropTarget = null;

  picker.type = 'file';
  picker.accept = 'image/*';
  picker.hidden = true;
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  lightbox.setAttribute('aria-label', 'Перегляд фото');
  lightbox.append(closePreview, fullImage);
  lightbox.addEventListener('click', event => {
    if (event.target === lightbox) lightbox.close();
  });
  lightbox.addEventListener('close', () => fullImage.removeAttribute('src'));

  const add = action('add', 'Додати фото', () => chooseFiles(null));
  add.append(element('span', null, 'Додати фото'));
  toolbar.append(add, status, picker);
  editor.append(toolbar, grid, lightbox);
  root.replaceChildren(editor);

  function showPhoto(image) {
    fullImage.alt = image.alt || image.title || '';
    fullImage.src = image.href || image.src;
    lightbox.showModal();
  }

  function chooseFiles(image) {
    if (uploading) return;
    replacement = image;
    picker.multiple = image === null;
    picker.click();
  }

  function setStatus(message, failed = false) {
    status.textContent = message;
    status.classList.toggle('gallery-status-error', failed);
  }

  function syncUploadControls() {
    add.disabled = uploading;
    for (const button of grid.querySelectorAll('.gallery-replace')) {
      button.disabled = uploading;
    }
  }

  picker.addEventListener('change', async () => {
    const files = Array.from(picker.files);
    const target = replacement;
    picker.value = '';
    if (!files.length || uploading) return;

    uploading = true;
    syncUploadControls();
    setStatus('Завантаження фото…');

    const uploaded = [];
    const errors = [];
    for (const file of files) {
      try {
        uploaded.push(await upload(file, slider));
      } catch (error) {
        errors.push(`${file.name}: ${error?.message || 'Помилка завантаження'}`);
      }
    }

    uploading = false;
    const changed = uploaded.length > 0 && (target === null || images.includes(target));
    if (changed) {
      if (target === null) {
        images.push(...uploaded);
      } else {
        target.href = uploaded[0].href;
        target.src = uploaded[0].src;
      }
      render();
    }
    syncUploadControls();
    if (errors.length) {
      setStatus(`Не вдалося завантажити ${errors.join(' · ')}`, true);
    } else {
      setStatus(changed ? (target === null ? `Додано фото: ${uploaded.length}` : 'Фото замінено') : 'Фото було видалено');
    }
    if (changed) onChange();
  });

  function markDrop(card, position) {
    if (dropTarget) delete dropTarget.dataset.drop;
    dropTarget = card;
    if (card) card.dataset.drop = position;
  }

  function clearDrag() {
    markDrop(null);
    if (dragged) dragged.card.classList.remove('gallery-dragging');
    dragged = null;
  }

  function move(from, to, focusClass) {
    if (from === to || to < 0 || to >= images.length) return;
    const [image] = images.splice(from, 1);
    images.splice(to, 0, image);
    render();
    if (focusClass) {
      const card = grid.children[to];
      const button = card.querySelector(focusClass);
      (button.disabled ? card : button).focus();
    }
    onChange();
  }

  function renderCard(image, index) {
    const card = element('article', 'gallery-card');
    const controls = element('div', 'gallery-controls');
    const drag = element('span', 'gallery-handle');
    const preview = element('img', 'gallery-preview');
    const previewButton = element('button', 'gallery-preview-button');
    previewButton.type = 'button';
    previewButton.title = 'Збільшити фото';
    previewButton.setAttribute('aria-label', `Збільшити фото ${index + 1}`);
    previewButton.addEventListener('click', () => showPhoto(image));
    previewButton.append(preview);
    const remove = action('remove', 'Видалити фото', () => {
      if (!window.confirm(`Видалити фото ${index + 1}?`)) return;
      images.splice(index, 1);
      render();
      const next = grid.children[Math.min(index, images.length - 1)];
      (next ?? add).focus();
      onChange();
    });

    card.tabIndex = -1;
    preview.alt = slider ? '' : (image.alt ?? '');
    preview.src = image.src || image.href;
    preview.loading = 'lazy';
    preview.draggable = false;

    drag.draggable = true;
    drag.title = 'Перетягнути, щоб змінити порядок';
    drag.setAttribute('aria-hidden', 'true');
    drag.append(icon('drag'));
    drag.addEventListener('dragstart', event => {
      dragged = { index, card };
      card.classList.add('gallery-dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    });
    drag.addEventListener('dragend', clearDrag);
    card.addEventListener('dragover', event => {
      if (!dragged || dragged.index === index) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      markDrop(card, dragged.index > index ? 'before' : 'after');
    });
    card.addEventListener('dragleave', event => {
      if (card === dropTarget && !card.contains(event.relatedTarget)) markDrop(null);
    });
    card.addEventListener('drop', event => {
      if (!dragged) return;
      event.preventDefault();
      const from = dragged.index;
      clearDrag();
      move(from, index);
    });

    const earlier = action('earlier', 'Перемістити раніше', () => move(index, index - 1, '.gallery-earlier'));
    const later = action('later', 'Перемістити пізніше', () => move(index, index + 1, '.gallery-later'));
    earlier.disabled = index === 0;
    later.disabled = index === images.length - 1;
    const replace = action('replace', 'Замінити фото', () => chooseFiles(image));
    replace.disabled = uploading;
    controls.append(drag, earlier, later, replace, remove);
    card.append(previewButton, controls);

    if (!slider) {
      const fields = element('div', 'gallery-fields');
      fields.append(
        editField('Альтернативний текст', image.alt, value => {
          image.alt = value;
          preview.alt = value;
          onChange();
        }),
        editField('Підпис', image.title, value => {
          image.title = value;
          onChange();
        }),
      );
      card.append(fields);
    }

    return card;
  }

  function render() {
    clearDrag();
    if (!images.length) {
      grid.replaceChildren(element('p', 'gallery-empty', 'Додайте фото, щоб почати.'));
      return;
    }
    grid.replaceChildren(...images.map(renderCard));
  }

  render();
}
