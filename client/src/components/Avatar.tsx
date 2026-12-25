import React from 'react';
import { Icon } from './ui';
import { toast } from '../lib/toast';
import { assertImageFile, toSquareDataUrl } from '../lib/image';

/** 图片中心裁剪为 256×256 方形 dataUrl（webp），见 lib/image */
export function Avatar({
  url,
  fallback,
  onUpload,
  onRemove,
  onEdit,
}: {
  url: string | null;
  fallback: string;
  onUpload: (dataUrl: string) => Promise<void>;
  onRemove: () => Promise<void>;
  /** 传入后，点击头像不再直接弹文件选择，而是打开资料编辑（头像上传仍在编辑面板内进行） */
  onEdit?: () => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);

  const activate = () => {
    if (busy) return;
    if (onEdit) onEdit();
    else inputRef.current?.click();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      assertImageFile(file);
      const dataUrl = await toSquareDataUrl(file);
      await onUpload(dataUrl);
      toast('头像已更新');
    } catch (err: any) {
      toast(err?.message || '头像上传失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setBusy(true);
    try {
      await onRemove();
      toast('头像已移除');
    } catch (err: any) {
      toast(err?.message || '移除失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`avatar ${busy ? 'busy' : ''}`}
      onClick={activate}
      title={onEdit ? '点击编辑资料' : url ? '点击更换头像' : '点击上传头像'}
      role="button"
      tabIndex={0}
      onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); activate(); } }}
      aria-label="头像"
    >
      {url ? <img src={url} alt="" draggable={false} /> : <span className="avatar-fallback">{fallback || <Icon name="user" size={19} />}</span>}
      <span className="avatar-mask">
        {url && (
          <button className="avatar-del" onClick={remove} title="移除头像" aria-label="移除头像">
            ×
          </button>
        )}
        <span className="avatar-hint">{busy ? '处理中' : '编辑'}</span>
      </span>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onFile} />
    </div>
  );
}

