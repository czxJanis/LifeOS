/** 把本地图片裁剪为 256×256 方形 dataUrl（webp），用于头像上传 */
export function toSquareDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('浏览器不支持图片处理'));
      ctx.drawImage(img, sx, sy, side, side, 0, 0, 256, 256);
      resolve(canvas.toDataURL('image/webp', 0.9));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片读取失败'));
    };
    img.src = url;
  });
}

/** 校验图片类型与体积，不通过时抛出可展示的错误 */
export function assertImageFile(file: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('仅支持 PNG / JPEG / WebP 图片');
  if (file.size > 10 * 1024 * 1024) throw new Error('图片不能超过 10MB');
}
