import { upload } from './upload.js';
import { imageTools } from './images.js';

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const allowedElements = new Set((
  'a abbr address article b bdi bdo blockquote br caption center cite code col colgroup dd del details dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark ol p pre q rp rt ruby s samp section small span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr'
).split(' '));
const removeWithContents = new Set('applet audio embed iframe noembed noframes noscript object script style template title video'.split(' '));
const allowedAttributes = new Set((
  'abbr align alt axis bgcolor border cellpadding cellspacing cite class clear color cols colspan compact datetime dir face frame headers height hidden id lang loading name referrerpolicy reversed role rows rowspan rules scope size span start summary title type valign value width wrap'
).split(' '));
const formattingProperties = /^(?:align(?:-[a-z]+)?|background(?:-[a-z]+)?|border(?:-[a-z]+)*|box-sizing|caption-side|clear|color|column(?:-[a-z]+)?|cursor|direction|display|empty-cells|float|font(?:-[a-z]+)*|gap|(?:min-|max-)?(?:height|width)|inline-size|justify(?:-[a-z]+)?|letter-spacing|line-height|list-style(?:-[a-z]+)?|margin(?:-[a-z]+)*|object-fit|padding(?:-[a-z]+)*|overflow-wrap|row-gap|table-layout|text(?:-[a-z]+)+|vertical-align|white-space|word(?:-[a-z]+)+|flex(?:-[a-z]+)*|grid(?:-[a-z]+)*)$/;
const safeStyleValue = /^(?:[^\\@()]|(?:calc|min|max|clamp|rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|linear-gradient|radial-gradient)\([^\\@]*\))*$/i;
const unsafeStyleFunction = /(?:\burl|\bimage(?:-set)?|\bexpression|\battr|\bvar)\s*\(/i;

const icons = {
  bold: '<path d="M6 4h6a4 4 0 0 1 0 8H6zm0 8h7a4 4 0 0 1 0 8H6z"/>',
  italic: '<path d="M12 4h7M5 20h7M15 4 9 20"/>',
  heading: '<path d="M4 5v14m9-14v14M4 12h9m4-1a2 2 0 1 1 3 2l-3 3h4"/>',
  bullets: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  numbered: '<path d="M10 6h10m-10 6h10m-10 6h10M4 4l1-1v5m-2 4a1.5 1.5 0 1 1 2.5 1.2L3 16h3"/>',
  alignLeft: '<path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>',
  alignCenter: '<path d="M4 5h16M7 10h10M4 15h16M7 20h10"/>',
  alignRight: '<path d="M4 5h16M10 10h10M4 15h16M10 20h10"/>',
  alignJustify: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16"/>',
  link: '<path d="m10 13 4-4M8 16l-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m5 0 1-1a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0" transform="translate(0 -1)"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m3 17 4-4 3 3 5-6 6 7"/>',
  undo: '<path d="m8 6-5 5 5 5m-5-5h11a5 5 0 0 1 5 5v2"/>',
  redo: '<path d="m16 6 5 5-5 5m5-5H10a5 5 0 0 0-5 5v2"/>',
  source: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
};

function safeURL(value, image = false) {
  if (image && /^data:image\/(?:avif|gif|jpe?g|png|webp);base64,[a-z0-9+/=\s]+$/i.test(value)) {
    return true;
  }
  try {
    const url = new URL(value, 'https://editor.invalid/');
    return /^(https?:)$/.test(url.protocol) || (!image && /^(mailto:|tel:)$/.test(url.protocol));
  } catch {
    return false;
  }
}

function cleanStyle(element) {
  for (const property of Array.from(element.style)) {
    const value = element.style.getPropertyValue(property);
    if (!formattingProperties.test(property) || !safeStyleValue.test(value) || unsafeStyleFunction.test(value)) {
      element.style.removeProperty(property);
    }
  }
  if (!element.style.length) element.removeAttribute('style');
}

function cleanHTML(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const parsedHTML = template.innerHTML;

  for (const element of template.content.querySelectorAll('*')) {
    const tag = element.localName;
    if (element.namespaceURI !== HTML_NAMESPACE || removeWithContents.has(tag)) {
      element.remove();
      continue;
    }
    if (!allowedElements.has(tag)) {
      element.replaceWith(...element.childNodes);
      continue;
    }

    for (const { name, value } of Array.from(element.attributes)) {
      if (name === 'style') {
        cleanStyle(element);
      } else if (name === 'href' && tag === 'a' && safeURL(value)) {
        continue;
      } else if (name === 'src' && tag === 'img' && safeURL(value, true)) {
        continue;
      } else if (name === 'srcset' && tag === 'img' && value.split(',').every(candidate => {
        const [url] = candidate.trim().split(/\s+/);
        return url && safeURL(url);
      })) {
        continue;
      } else if (name === 'target' && tag === 'a' && /^(?:_blank|_self)$/i.test(value)) {
        continue;
      } else if (!allowedAttributes.has(name) && !/^(?:aria-|data-)/.test(name) && !['rel', 'sizes'].includes(name)) {
        element.removeAttribute(name);
      }
    }
  }

  const sanitizedHTML = template.innerHTML;
  const modified = sanitizedHTML !== parsedHTML;
  return { fragment: template.content, html: modified ? sanitizedHTML : html, modified };
}

function toolbarButton(icon, label, action, text = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'editor-button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[icon]}</svg>`;
  if (text) button.append(text);
  button.addEventListener('click', action);
  return button;
}

export function mountEditor(root, html, onChange) {
  const shell = document.createElement('div');
  shell.className = 'editor-shell';

  const toolbar = document.createElement('div');
  toolbar.className = 'editor-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Форматування тексту');

  const visual = document.createElement('div');
  visual.className = 'editor-visual';
  visual.contentEditable = 'true';
  visual.setAttribute('role', 'textbox');
  visual.setAttribute('aria-label', 'Текст сторінки');
  visual.setAttribute('aria-multiline', 'true');

  const source = document.createElement('textarea');
  source.className = 'editor-source';
  source.setAttribute('aria-label', 'HTML-код сторінки');
  source.spellcheck = false;
  source.hidden = true;

  const status = document.createElement('div');
  status.className = 'editor-status';
  status.setAttribute('role', 'status');

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;

  // Gallery-only edits must preserve the original source, including legacy markup.
  let currentHTML = html;
  let visualSnapshot;
  let renderedHTML;
  let showingSource = false;
  let photoRange;
  const revisions = [currentHTML];
  const selections = [];
  let revision = 0;

  function rememberSelection() {
    if (showingSource) {
      selections[revision] = { start: source.selectionStart, end: source.selectionEnd };
      return;
    }
    const selection = document.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!visual.contains(range.commonAncestorContainer)) return;
    function point(node, offset) {
      const path = [];
      while (node !== visual) {
        path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
        node = node.parentNode;
      }
      return { path, offset };
    }
    selections[revision] = {
      start: point(range.startContainer, range.startOffset),
      end: point(range.endContainer, range.endOffset),
    };
  }

  function restoreSelection(saved) {
    if (!saved) return;
    if (showingSource) {
      if (typeof saved.start === 'number') source.setSelectionRange(saved.start, saved.end);
      return;
    }
    if (typeof saved.start === 'number') return;
    function resolve(point) {
      let node = visual;
      for (const index of point.path) node = node.childNodes[index];
      return [node, Math.min(point.offset, node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length)];
    }
    try {
      const range = document.createRange();
      range.setStart(...resolve(saved.start));
      range.setEnd(...resolve(saved.end));
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } catch {
      // The DOM may have been normalized since the selection was saved.
    }
  }

  function recordHTML(nextHTML) {
    if (nextHTML === currentHTML) return;
    currentHTML = nextHTML;
    revisions.splice(revision + 1);
    revisions.push(currentHTML);
    revision++;
    if (revisions.length > 150) {
      revisions.shift();
      selections.shift();
      revision--;
    }
    rememberSelection();
    onChange();
  }

  function moveHistory(direction) {
    const next = revision + direction;
    if (next < 0 || next >= revisions.length) return;
    revision = next;
    currentHTML = revisions[revision];
    if (showingSource) {
      source.value = currentHTML;
    } else {
      renderVisual();
      visual.focus();
    }
    restoreSelection(selections[revision]);
    onChange();
  }

  function renderVisual() {
    pictures.clear();
    visual.replaceChildren(cleanHTML(currentHTML).fragment);
    visualSnapshot = visual.innerHTML;
    renderedHTML = currentHTML;
  }

  function updateVisual() {
    const nextHTML = visual.innerHTML;
    if (nextHTML === visualSnapshot) return;
    visualSnapshot = nextHTML;
    renderedHTML = nextHTML;
    recordHTML(nextHTML);
  }

  function updateSource() {
    const result = cleanHTML(source.value);
    recordHTML(result.html);
    status.textContent = result.modified ? 'Непідтримувані елементи або атрибути буде вилучено під час збереження зміненого HTML.' : '';
  }

  function selectedRange() {
    const selection = document.getSelection();
    if (selection?.rangeCount && visual.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      return selection.getRangeAt(0).cloneRange();
    }
    const range = document.createRange();
    range.selectNodeContents(visual);
    range.collapse(false);
    return range;
  }

  function setRange(range) {
    visual.focus();
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(visual.contains(range.commonAncestorContainer) ? range : selectedRange());
  }

  function runCommand(command, value = null, range = selectedRange()) {
    setRange(range);
    document.execCommand(command, false, value);
    updateVisual();
  }

  function insertLink() {
    const range = selectedRange();
    const start = range.startContainer;
    const existing = (start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement)?.closest('a');
    const href = window.prompt('Введіть адресу посилання', existing?.getAttribute('href') ?? 'https://')?.trim();
    if (!href) return;
    if (!safeURL(href)) {
      status.textContent = 'Введіть коректну адресу посилання.';
      return;
    }

    status.textContent = '';
    if (!range.collapsed) {
      runCommand('createLink', href, range);
      return;
    }

    if (existing && visual.contains(existing)) range.selectNodeContents(existing);
    if (!range.collapsed) {
      runCommand('createLink', href, range);
      return;
    }

    const link = document.createElement('a');
    link.setAttribute('href', href);
    link.textContent = href;
    runCommand('insertHTML', link.outerHTML, range);
  }

  function createGroup(buttons) {
    const group = document.createElement('div');
    group.className = 'editor-tools';
    for (const button of buttons) {
      button.addEventListener('mousedown', event => event.preventDefault());
      group.append(button);
    }
    toolbar.append(group);
    return group;
  }

  const formatting = createGroup([
    toolbarButton('bold', 'Жирний', () => runCommand('bold')),
    toolbarButton('italic', 'Курсив', () => runCommand('italic')),
    toolbarButton('heading', 'Заголовок другого рівня', () => runCommand('formatBlock', 'h2')),
    toolbarButton('bullets', 'Маркований список', () => runCommand('insertUnorderedList')),
    toolbarButton('numbered', 'Нумерований список', () => runCommand('insertOrderedList')),
  ]);
  const alignButtons = [
    ['alignLeft', 'Вирівняти текст ліворуч', 'justifyLeft'],
    ['alignCenter', 'Вирівняти текст по центру', 'justifyCenter'],
    ['alignRight', 'Вирівняти текст праворуч', 'justifyRight'],
    ['alignJustify', 'Вирівняти текст за шириною', 'justifyFull'],
  ].map(([icon,label,command]) => {
    const button = toolbarButton(icon,label,() => {
      runCommand(command);
      updateTextAlignment();
    });
    button.dataset.command = command;
    button.setAttribute('aria-pressed','false');
    return button;
  });
  const alignment = createGroup(alignButtons);
  alignment.setAttribute('role','group');
  alignment.setAttribute('aria-label','Вирівнювання тексту');
  function updateTextAlignment() {
    const selection = document.getSelection();
    const inText = !showingSource && selection?.rangeCount &&
      visual.contains(selection.getRangeAt(0).commonAncestorContainer);
    for (const button of alignButtons) {
      button.disabled = !inText;
      button.setAttribute('aria-pressed',String(!!inText && document.queryCommandState(button.dataset.command)));
    }
  }
  document.addEventListener('selectionchange',updateTextAlignment);

  const photo = toolbarButton('photo', 'Вставити фото', () => {
    photoRange = selectedRange();
    fileInput.click();
  });
  const insertion = createGroup([toolbarButton('link', 'Вставити посилання', insertLink), photo]);
  const history = createGroup([
    toolbarButton('undo', 'Скасувати', () => moveHistory(-1)),
    toolbarButton('redo', 'Повторити', () => moveHistory(1)),
  ]);

  const toggle = toolbarButton('source', 'Редагувати HTML', () => {
    pictures.clear();
    if (!showingSource) {
      source.value = currentHTML;
    } else if (renderedHTML !== currentHTML) {
      renderVisual();
    }
    showingSource = !showingSource;
    source.hidden = !showingSource;
    visual.hidden = showingSource;
    for (const group of [formatting, alignment, insertion, history]) group.hidden = showingSource;
    toggle.setAttribute('aria-pressed', String(showingSource));
    status.textContent = '';
    (showingSource ? source : visual).focus();
    updateTextAlignment();
  }, 'HTML');
  toggle.classList.add('editor-toggle');
  toggle.setAttribute('aria-pressed', 'false');
  toolbar.append(toggle);

  visual.addEventListener('input', updateVisual);
  source.addEventListener('input', updateSource);
  for (const field of [visual, source]) {
    field.addEventListener('beforeinput', event => {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        moveHistory(event.inputType === 'historyUndo' ? -1 : 1);
      } else {
        rememberSelection();
      }
    });
  }
  shell.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    moveHistory(key === 'y' || event.shiftKey ? 1 : -1);
  });
  visual.addEventListener('click', event => {
    if (event.target.closest('a, summary')) event.preventDefault();
  });
  visual.addEventListener('auxclick', event => {
    if (event.target.closest('a')) event.preventDefault();
  });

  function insertTransfer(data, range = selectedRange()) {
    const richText = data?.getData('text/html');
    if (richText) {
      const sanitized = document.createElement('div');
      sanitized.append(cleanHTML(richText).fragment);
      runCommand('insertHTML', sanitized.innerHTML, range);
      return;
    }
    const plainText = data?.getData('text/plain');
    if (plainText) runCommand('insertText', plainText, range);
  }

  visual.addEventListener('paste', event => {
    event.preventDefault();
    insertTransfer(event.clipboardData);
  });
  visual.addEventListener('drop', event => {
    event.preventDefault();
    const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
    const range = position ? document.createRange() : document.caretRangeFromPoint?.(event.clientX, event.clientY) ?? selectedRange();
    if (position) {
      range.setStart(position.offsetNode, position.offset);
      range.collapse(true);
    }
    insertTransfer(event.dataTransfer, range);
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;

    const range = photoRange;
    photo.disabled = true;
    toggle.disabled = true;
    status.textContent = 'Завантаження фото…';
    try {
      const { href, src } = await upload(file);
      if (!href || !src || !safeURL(href) || !safeURL(src, true)) {
        throw new Error('Сервер повернув некоректну адресу фото.');
      }
      if (!root.contains(visual)) return;

      const link = document.createElement('a');
      const image = document.createElement('img');
      link.setAttribute('href', href);
      image.setAttribute('src', src);
      image.alt = '';
      link.append(image);
      runCommand('insertHTML', link.outerHTML, range);
      status.textContent = '';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Не вдалося завантажити фото.';
    } finally {
      fileInput.value = '';
      photo.disabled = false;
      toggle.disabled = false;
    }
  });

  const pictures = imageTools(shell, visual, updateVisual);
  renderVisual();
  shell.append(toolbar, visual, source, status, fileInput);
  root.replaceChildren(shell);
  updateTextAlignment();

  return { getHTML: () => currentHTML, destroy() {
    document.removeEventListener('selectionchange',updateTextAlignment);
    pictures.destroy();
  }};
}
