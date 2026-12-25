const imageTypes = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const photoTypes = { ...imageTypes, gif: 'image/gif' };

const uploads = {
  resume: { size: 10, types: { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } },
  credential: { size: 6, types: { ...photoTypes, pdf: 'application/pdf' } },
  cover: { size: 4, types: imageTypes },
  card: { size: 10, types: imageTypes },
  tripPhoto: { size: 6, types: photoTypes },
  tripVideo: { size: 100, types: { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' } },
} satisfies Record<string, { size: number; types: Record<string, string> }>;

export function uploadMime(file: Pick<File, 'name' | 'type' | 'size'>, kind: keyof typeof uploads): string {
  const { size, types }: { size: number; types: Record<string, string> } = uploads[kind];
  if (file.size === 0) throw new Error(`${file.name} 是空文件，请重新导出后再上传`);
  if (file.size > size * 1024 * 1024) throw new Error(`${file.name} 不能超过 ${size}MB`);

  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  const reported = file.type.toLowerCase();
  const canInfer = !reported || reported === 'application/octet-stream' || (reported === 'video/x-m4v' && kind === 'tripVideo');
  const mime = canInfer && extension && Object.hasOwn(types, extension) ? types[extension] : reported;
  if (!Object.values(types).includes(mime)) throw new Error(`${file.name} 的格式不受支持`);
  return mime;
}

export async function readUpload(file: File, kind: keyof typeof uploads): Promise<string> {
  const mime = uploadMime(file, kind);
  const source = file.type === mime ? file : file.slice(0, file.size, mime);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const fail = () => reject(new Error(`${file.name} 读取失败`));
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : fail();
    reader.onerror = fail;
    reader.onabort = fail;
    reader.readAsDataURL(source);
  });
}
