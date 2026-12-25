const MIB = 1024 * 1024;
const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = MIB;
export const TRIP_PHOTO_BUDGET = 9 * MIB;

function photoSize(dataUrl) {
  const encoded = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const padding = encoded.endsWith('==') ? 2 : Number(encoded.endsWith('='));
  return Math.floor(encoded.length * 3 / 4) - padding;
}

export function tripPhotoBytes(entry) {
  if (entry.kind !== 'trip' || !Array.isArray(entry.data?.photos)) return 0;
  return entry.data.photos.reduce((total, photo) => total + photoSize(photo), 0);
}

async function compressPhoto(file) {
  if (file.size === 0) throw new Error('选中的照片是空文件。');
  if (file.size > 16 * MIB) throw new Error('原图超过 16 MB，请选一张较小的照片，或稍后在电脑上添加。');
  if (file.type && file.type !== 'application/octet-stream' && !file.type.startsWith('image/')) {
    throw new Error('请选图片文件。');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const source = new Image();
      source.onload = () => resolve(source);
      source.onerror = () => reject(new Error('手机暂时无法读取这张图片，请换一张照片。'));
      source.src = url;
    });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height || width * height > 65_000_000) throw new Error('照片尺寸过大，请选一张较小的照片。');
    const canvas = document.createElement('canvas');
    const render = (pixels, qualities) => {
      const scale = Math.min(1, pixels / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('此浏览器暂时无法压缩照片。');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of qualities) {
        const output = canvas.toDataURL('image/jpeg', quality);
        if (output.startsWith('data:image/jpeg;base64,') && photoSize(output) <= MAX_PHOTO_BYTES) return output;
      }
    };
    const compressed = render(1600, [0.82, 0.65]) || render(1024, [0.72]);
    if (!compressed) throw new Error('压缩后的照片仍过大，请换一张照片。');
    return compressed;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function mountTripPhotos(container, initial = []) {
  const photos = [...initial];
  let busy = false;
  const label = document.createElement('label');
  label.htmlFor = 'trip-photos';
  label.textContent = '旅行照片（选填）';
  const input = document.createElement('input');
  input.id = label.htmlFor;
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  const caption = document.createElement('p');
  caption.className = 'feedback';
  caption.setAttribute('role', 'status');
  const previews = document.createElement('div');
  previews.className = 'trip-photos';
  container.append(label, input, caption, previews);

  function render(message) {
    input.disabled = busy || photos.length >= MAX_PHOTOS;
    caption.textContent = message || `${photos.length} / ${MAX_PHOTOS} 张`;
    previews.replaceChildren();
    for (const [index, photo] of photos.entries()) {
      const tile = document.createElement('div');
      const thumb = new Image();
      thumb.src = photo;
      thumb.alt = `照片 ${index + 1}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary';
      remove.textContent = `移除照片 ${index + 1}`;
      remove.disabled = busy;
      remove.addEventListener('click', () => { photos.splice(index, 1); render(); });
      tile.append(thumb, remove);
      previews.append(tile);
    }
  }

  input.addEventListener('change', async () => {
    const files = [...(input.files || [])];
    input.value = '';
    if (files.length + photos.length > MAX_PHOTOS) return render(`每条旅行最多 ${MAX_PHOTOS} 张照片，请重新选择。`);
    if (!files.length) return;
    busy = true;
    render('正在压缩照片…');
    let message;
    try {
      const selected = [];
      for (const file of files) selected.push(await compressPhoto(file));
      photos.push(...selected);
    } catch (error) {
      message = error.message;
    } finally {
      busy = false;
      render(message);
    }
  });
  render();
  return { photos: () => [...photos], busy: () => busy };
}
