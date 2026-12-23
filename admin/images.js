// Each aligned photo occupies its own line. Keep its link and existing dimensions.
export function alignPicture(image, node, alignment) {
  if (!['left','center','right'].includes(alignment)) return;
  for (const element of new Set([image,node])) {
    element.removeAttribute('align');
    element.style.display = 'block';
    element.style.float = 'none';
    element.style.marginLeft = '0px';
    element.style.marginRight = '0px';
  }
  if (node !== image) {
    node.style.width = 'fit-content';
    node.style.maxWidth = '100%';
  }
  node.style.marginLeft = alignment === 'left' ? '0px' : 'auto';
  node.style.marginRight = alignment === 'right' ? '0px' : 'auto';
}

// Selection chrome lives outside contenteditable so it never enters the saved HTML.
export function imageTools(shell, visual, changed) {
  const frame = document.createElement('div');
  frame.className = 'picture-frame';
  frame.hidden = true;
  frame.innerHTML = `
    <div class="picture-fields" role="group" aria-label="Розмір фото">
      <label>Ш <input aria-label="Ширина фото" type="number" min="1" max="4096"></label>
      <span>×</span>
      <label>В <input aria-label="Висота фото" type="number" min="1" max="4096"></label>
      <span>px</span>
      <button type="button" aria-label="Зберігати пропорції" title="Зберігати пропорції" aria-pressed="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>
        </svg>
      </button>
      <button type="button" aria-label="Видалити фото" title="Видалити фото">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 6h18M10 10v7m4-7v7M6 6l1 15h10l1-15M9 6V3h6v3"/>
        </svg>
      </button>
    </div>
    <div class="picture-grip" title="Потягніть, щоб змінити розмір"></div>`;
  const bar = frame.firstElementChild;
  const [width, height] = bar.querySelectorAll('input');
  const [lock, remove] = bar.querySelectorAll('button');
  lock.classList.add('picture-lock');
  const alignments = [
    ['left','Ліворуч','M3 4v16M7 7h12v10H7z'],
    ['center','По центру','M12 3v3m0 12v3M5 7h14v10H5z'],
    ['right','Праворуч','M21 4v16M5 7h12v10H5z']
  ];
  const alignmentGroup = document.createElement('span');
  alignmentGroup.className = 'picture-alignments';
  alignmentGroup.setAttribute('role','group');
  alignmentGroup.setAttribute('aria-label','Вирівнювання фото');
  const alignmentButtons = alignments.map(([alignment,label,path]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.align = alignment;
    button.title = 'Вирівняти ' + label.toLowerCase();
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed','false');
    button.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="' + path + '"/></svg>';
    button.onpointerdown = e => e.preventDefault();
    button.onclick = () => {
      if (!image) return;
      alignPicture(image,unit(image),alignment);
      updateAlignment();
      position();
      changed();
    };
    alignmentGroup.append(button);
    return button;
  });
  bar.insertBefore(alignmentGroup,remove);
  const grip = frame.lastElementChild;
  const marker = document.createElement('div');
  marker.className = 'picture-marker';
  marker.hidden = true;
  shell.append(frame, marker);
  let image, drag, ratio;
  const locked = () => lock.getAttribute('aria-pressed') === 'true';
  const observer = new ResizeObserver(position);
  observer.observe(visual);

  function position() {
    if (!image) return;
    if (!visual.contains(image)) return clear();
    const box = image.getBoundingClientRect();
    const parent = shell.getBoundingClientRect();
    const x = box.left - parent.left - shell.clientLeft;
    const y = box.top - parent.top - shell.clientTop;
    Object.assign(frame.style, {left:x+'px', top:y+'px', width:box.width+'px', height:box.height+'px'});
    bar.style.maxWidth = Math.max(0,shell.clientWidth - 8) + 'px';
    bar.style.left = Math.max(4, Math.min(x, shell.clientWidth - bar.offsetWidth - 4)) - x + 'px';
    const toolbarBottom = shell.querySelector('.editor-toolbar')?.getBoundingClientRect().bottom ?? 0;
    // Keep controls clear of the pinned editor toolbar and reachable near the top.
    const top = Math.max(0,toolbarBottom);
    bar.style.visibility = box.bottom > top && box.top < window.innerHeight ? 'visible' : 'hidden';
    const above = box.top - bar.offsetHeight - 5;
    const barTop = above >= top ? above : Math.max(top+5,Math.min(box.top+5,box.bottom-bar.offsetHeight-5));
    bar.style.top = (barTop-box.top)+'px';
    bar.style.bottom = 'auto';
  }
  function updateAlignment() {
    const style = unit(image).style;
    const left = style.marginLeft === 'auto', right = style.marginRight === 'auto';
    const active = style.display !== 'block' ? null : left ? right ? 'center' : 'right' : right ? 'left' : null;
    for (const button of alignmentButtons) button.setAttribute('aria-pressed',String(button.dataset.align === active));
  }
  function clear() {
    if (image) observer.unobserve(image);
    image = null;
    frame.hidden = marker.hidden = true;
    drag?.ghost?.remove();
    drag = null;
  }
  function dimensions() {
    width.value = image.width;
    height.value = image.height;
    ratio = (image.width || 1) / (image.height || 1);
  }
  function select(img) {
    clear();
    image = img;
    visual.focus({preventScroll:true});
    document.getSelection().removeAllRanges();
    frame.hidden = false;
    dimensions();
    updateAlignment();
    observer.observe(img);
    position();
  }
  function resize(w,h) {
    image.style.removeProperty('width');
    image.style.removeProperty('height');
    image.width = Math.max(1, Math.min(4096, Math.round(w)));
    image.height = Math.max(1, Math.min(4096, Math.round(h)));
    width.value = image.width;
    height.value = image.height;
    position();
  }
  for (const field of [width,height]) {
    field.onchange = () => {
      if (!image) return;
      if (!field.value || !field.validity.valid) return dimensions();
      let w = width.valueAsNumber, h = height.valueAsNumber;
      if (locked()) {
        if (field === width) h = w / ratio;
        else w = h * ratio;
      }
      resize(w,h);
      changed();
    };
    field.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); field.blur(); }
    };
  }
  lock.onclick = () => {
    lock.setAttribute('aria-pressed', String(!locked()));
    lock.title = locked() ? 'Пропорції зафіксовано' : 'Змінювати ширину й висоту окремо';
    dimensions();
  };
  function unit(img) {
    const link = img.closest('a');
    return link && !link.textContent.trim() && link.querySelectorAll('img').length === 1 ? link : img;
  }
  remove.onclick = () => {
    if (!image) return;
    unit(image).remove();
    clear();
    changed();
    visual.focus({preventScroll:true});
  };
  shell.addEventListener('keydown', e => {
    if (!image || e.target.matches('input')) return;
    if (e.key === 'Escape') clear();
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove.click();
    }
  });
  visual.addEventListener('beforeinput', clear);
  visual.addEventListener('scroll', position);
  window.addEventListener('scroll', position, {passive:true});
  visual.addEventListener('load', position, true);
  visual.addEventListener('dragstart', e => {
    if (e.target.closest('img') || drag) e.preventDefault();
  });

  function destination(x,y) {
    const target = document.elementFromPoint(x,y);
    if (!target || !visual.contains(target) || target === image) return null;
    const range = document.createRange();
    const neighbor = target.closest('img,a');
    if (neighbor) {
      const node = neighbor.matches('img') ? unit(neighbor) : neighbor;
      if (node === unit(image)) return null;
      const rect = node.getBoundingClientRect();
      const before = x < rect.left + rect.width / 2;
      if (before) range.setStartBefore(node);
      else range.setStartAfter(node);
      range.collapse(true);
      return {range, left:before ? rect.left : rect.right, top:rect.top, height:rect.height};
    }
    const pos = document.caretPositionFromPoint?.(x,y);
    if (pos) range.setStart(pos.offsetNode,pos.offset);
    else {
      const caret = document.caretRangeFromPoint?.(x,y);
      if (!caret) return null;
      range.setStart(caret.startContainer,caret.startOffset);
    }
    range.collapse(true);
    if (!visual.contains(range.startContainer) || unit(image).contains(range.startContainer)) return null;
    const rect = range.getBoundingClientRect();
    return {range, left:rect.height ? rect.left : x, top:rect.height ? rect.top : y-10, height:rect.height || 20};
  }
  function begin(e) {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    const resizing = e.target === grip;
    if (!resizing && !e.target.matches('img')) return;
    e.preventDefault();
    if (!resizing) select(e.target);
    drag = {resizing, x:e.clientX, y:e.clientY, w:image.width, h:image.height, original:image.cloneNode(), id:e.pointerId};
    shell.setPointerCapture(e.pointerId);
  }
  grip.onpointerdown = visual.onpointerdown = begin;
  function outside(e) {
    if (bar.contains(document.activeElement) && !bar.contains(e.target)) document.activeElement.blur();
    if (!frame.contains(e.target) && !(visual.contains(e.target) && e.target.matches('img'))) clear();
  }
  document.addEventListener('pointerdown', outside, true);

  shell.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (!drag.active && Math.hypot(dx,dy) < 4) return;
    drag.active = true;
    if (drag.resizing) {
      const w = Math.max(1, drag.w + dx);
      resize(w, locked() ? w / ratio : drag.h + dy);
      return;
    }
    if (!drag.ghost) {
      const ghost = document.createElement('img');
      ghost.src = image.currentSrc || image.src;
      ghost.className = 'picture-ghost';
      shell.append(ghost);
      drag.ghost = ghost;
      frame.hidden = true;
    }
    drag.ghost.style.transform = 'translate('+(e.clientX+12)+'px,'+(e.clientY+12)+'px)';
    const drop = destination(e.clientX,e.clientY);
    marker.hidden = !drop;
    if (drop) Object.assign(marker.style, {left:drop.left+'px',top:drop.top+'px',height:drop.height+'px'});
  };
  function finish(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const action = drag;
    drag = null;
    action.ghost?.remove();
    marker.hidden = true;
    const drop = action.active && !action.resizing && e.type === 'pointerup' && destination(e.clientX,e.clientY);
    frame.hidden = false;
    if (!action.active) return;
    if (e.type !== 'pointerup') {
      if (action.resizing) {
        image.replaceWith(action.original);
        select(action.original);
      }
      return;
    }
    if (drop) {
      drop.range.insertNode(unit(image));
      select(image);
    }
    position();
    changed();
  }
  shell.onpointerup = shell.onpointercancel = shell.onlostpointercapture = finish;
  return {clear, destroy() {
    clear();
    observer.disconnect();
    window.removeEventListener('scroll', position);
    document.removeEventListener('pointerdown', outside, true);
  }};
}
