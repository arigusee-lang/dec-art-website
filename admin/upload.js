export async function request(path, data) {
  const res = await fetch('/admin/api/' + path, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Decart': 'local' },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Помилка збереження');
  return result;
}

function resize(bitmap, maxWidth, maxHeight, crop) {
  const canvas = document.createElement('canvas');
  const scale = crop ? Math.max(maxWidth / bitmap.width, maxHeight / bitmap.height)
    : Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  canvas.width = crop ? maxWidth : w;
  canvas.height = crop ? maxHeight : h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.88).split(',')[1];
}

export async function upload(file, slider = false) {
  if (!/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) throw new Error('Виберіть JPEG, PNG, AVIF або WebP.');
  window.dispatchEvent(new CustomEvent('uploading', { detail: 1 }));
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    return await request('upload', slider ? { slider: true, big: resize(bitmap, 990, 350, true) }
      : { big: resize(bitmap, 1920, 1920), small: resize(bitmap, 360, 300) });
  } finally {
    bitmap?.close();
    window.dispatchEvent(new CustomEvent('uploading', { detail: -1 }));
  }
}
