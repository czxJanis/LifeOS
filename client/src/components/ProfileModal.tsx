import React from 'react';
import { Avatar } from './Avatar';
import { Modal } from './ui';
import { toast } from '../lib/toast';

export function ProfileModal({
  open,
  name,
  birthday,
  age,
  gender,
  avatarUrl,
  onClose,
  onUpload,
  onRemove,
  onSave,
}: {
  open: boolean;
  name: string;
  birthday: string;
  age: number | null;
  gender: string;
  avatarUrl: string | null;
  onClose: () => void;
  onUpload: (dataUrl: string) => Promise<void>;
  onRemove: () => Promise<void>;
  onSave: (patch: { name: string; birthday?: string; gender: string }) => Promise<void>;
}) {
  const [form, setForm] = React.useState({ name: '', birthday: '', gender: '' });
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setForm({ name: name || '', birthday: birthday || '', gender: gender || '' });
  }, [open, name, birthday, gender]);

  const save = async () => {
    const trimmed = form.name.trim();
    if (!trimmed) return toast('请填写姓名', 'error');
    const patch: { name: string; birthday?: string; gender: string } = { name: trimmed, gender: form.gender };
    const birthdayValue = form.birthday.trim();
    if (birthdayValue) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdayValue) || Number.isNaN(Date.parse(birthdayValue))) {
        return toast('生日格式应为 YYYY-MM-DD', 'error');
      }
      if (birthdayValue > new Date().toISOString().slice(0, 10)) {
        return toast('生日不能晚于今天', 'error');
      }
      patch.birthday = birthdayValue;
    } else {
      patch.birthday = '';
    }
    setSaving(true);
    try {
      await onSave(patch);
      onClose();
    } catch (err: any) {
      toast(err?.message || '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const initial = (form.name || 'J').slice(0, 1).toUpperCase();
  return (
    <Modal
      open={open}
      title="编辑个人资料"
      sub="头像、姓名与生日会同步显示在侧栏与关系图谱的中心，年龄由生日自动推算"
      width={460}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
        </>
      }
    >
      <div className="profile-edit">
        <div className="profile-edit-avatar">
          <Avatar url={avatarUrl} fallback={initial} onUpload={onUpload} onRemove={onRemove} />
        </div>
        <div className="form-grid">
          <div className="field full">
            <label>姓名</label>
            <input className="input" placeholder="你的称呼" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={40} />
          </div>
          <div className="field">
            <label>生日</label>
            <input className="input" type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} />
            {age != null ? <span style={{ fontSize: 12, color: 'var(--muted, #888)' }}>当前 {age} 岁（由生日推算）</span> : null}
          </div>
          <div className="field">
            <label>性别</label>
            <select className="select" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="">保密</option>
              <option value="female">女</option>
              <option value="male">男</option>
            </select>
          </div>
        </div>
      </div>
    </Modal>
  );
}
