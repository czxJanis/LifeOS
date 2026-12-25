import React from 'react';
import { PageHeader } from '../components/AppShell';
import { Empty, Icon, Loading, Modal, Tag } from '../components/ui';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { money, todayISO } from '../lib/format';
import { toast } from '../lib/toast';
import { readUpload } from '../lib/upload';
import type { Subscription, VaultAccount, VaultOverview } from '../types';

const emptyAccount = { app: '', account: '', password: '', binding: '', payPassword: '', kind: 'app' as 'app' | 'bank', note: '' };
const emptySub = {
  provider: '', service: '', account: '', amount: '', autoRenew: '无', binding: '',
  purchaseDate: '', expireDate: '', forever: false, status: '', note: '',
};

type StagedCard = { name: string; dataUrl: string };

const STATUS_TONE: Record<string, 'emerald' | 'gold' | 'rose' | 'plain' | 'line'> = {
  forever: 'emerald',
  ok: 'emerald',
  warn: 'gold',
  soon: 'rose',
  expired: 'rose',
  unknown: 'plain',
};

export function Vault() {
  const { data, loading, refresh } = useFetch<VaultOverview>('/vault');
  const [tab, setTab] = React.useState<'accounts' | 'subscriptions'>('accounts');
  const [reveal, setReveal] = React.useState<Record<string, boolean>>({});
  const [accountModal, setAccountModal] = React.useState<{ open: boolean; row?: VaultAccount }>({ open: false });
  const [accountForm, setAccountForm] = React.useState({ ...emptyAccount });
  const [cardFiles, setCardFiles] = React.useState<StagedCard[]>([]);
  const [subModal, setSubModal] = React.useState<{ open: boolean; row?: Subscription }>({ open: false });
  const [subForm, setSubForm] = React.useState({ ...emptySub });

  if (loading || !data) {
    return (
      <>
        <PageHeader eyebrow="VAULT · 密码与续费" title="账户与订阅" />
        <div className="card"><Loading /></div>
      </>
    );
  }

  const openAccount = (row?: VaultAccount) => {
    setAccountForm(
      row
        ? { app: row.app, account: row.account, password: row.password || '', binding: row.binding || '', payPassword: row.payPassword || '', kind: row.kind, note: row.note || '' }
        : { ...emptyAccount },
    );
    setCardFiles([]);
    setAccountModal({ open: true, row });
  };

  const pickCards = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 4 - (accountModal.row?.cards || []).length - cardFiles.length;
    if (room <= 0) return toast('最多上传 4 张卡片', 'error');
    try {
      const picked = await Promise.all([...files].slice(0, room).map(async file => ({
        name: file.name,
        dataUrl: await readUpload(file, 'card'),
      })));
      setCardFiles((prev) => [...prev, ...picked]);
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const saveAccount = async () => {
    if (!accountForm.app.trim()) return toast('请填写应用名称', 'error');
    try {
      const saved = accountModal.row
        ? await api.patch<VaultAccount>(`/vault/accounts/${accountModal.row.id}`, accountForm)
        : await api.post<VaultAccount>('/vault/accounts', accountForm);
      for (const card of cardFiles) await api.post(`/vault/accounts/${saved.id}/cards`, card);
      toast(accountModal.row ? '账号已更新' : '账号已保存');
      setAccountModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeCard = async (accountId: string, index: number, fromModal = false) => {
    try {
      await api.del(`/vault/accounts/${accountId}/cards/${index}`);
      if (fromModal) {
        setAccountModal((m) => (m.row ? { ...m, row: { ...m.row, cards: (m.row.cards || []).filter((_, i) => i !== index) } } : m));
      }
      toast('卡片已移除');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeAccount = async (row: VaultAccount) => {
    try {
      await api.del(`/vault/accounts/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const openSub = (row?: Subscription) => {
    setSubForm(
      row
        ? {
            provider: row.provider, service: row.service || '', account: row.account || '', amount: String(row.amount || ''),
            autoRenew: row.autoRenew || '无', binding: row.binding || '', purchaseDate: row.purchaseDate || '',
            expireDate: row.expireDate || '', forever: !!row.forever, status: row.status || '', note: row.note || '',
          }
        : { ...emptySub },
    );
    setSubModal({ open: true, row });
  };

  const saveSub = async () => {
    if (!subForm.provider.trim()) return toast('请填写服务商', 'error');
    try {
      const payload = { ...subForm, amount: Number(subForm.amount) || 0, purchaseDate: subForm.purchaseDate || todayISO() };
      if (subModal.row) await api.patch(`/vault/subscriptions/${subModal.row.id}`, payload);
      else await api.post('/vault/subscriptions', payload);
      toast(subModal.row ? '续费已更新' : '续费已记录');
      setSubModal({ open: false });
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const removeSub = async (row: Subscription) => {
    try {
      await api.del(`/vault/subscriptions/${row.id}`);
      toast('已删除');
      refresh();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const stats = data.stats;

  return (
    <>
      <PageHeader
        eyebrow="VAULT · 密码与续费"
        title="账户与订阅"
        desc="把散落在各处的账号、密码和自动续费收敛到一处。到期提醒先看见，钱才不会被悄悄扣走。"
        actions={
          tab === 'accounts' ? (
            <button className="btn primary" onClick={() => openAccount()}><Icon name="plus" size={14} /> 新增账号</button>
          ) : (
            <button className="btn primary" onClick={() => openSub()}><Icon name="plus" size={14} /> 新增续费</button>
          )
        }
      />

      <div className="stat-strip" style={{ marginBottom: 18 }}>
        {[
          { label: '账号总数', value: stats.accountCount, sub: `${stats.bankCount} 个银行账户` },
          { label: '订阅服务', value: stats.subscriptionCount, sub: `${stats.activeCount} 个生效中` },
          { label: '即将到期', value: stats.expiringCount, sub: '30 天内', accent: stats.expiringCount > 0 },
          { label: '已过期', value: stats.expiredCount, sub: '可续费或清退' },
          { label: '本年支出', value: money(stats.spend), sub: `${stats.spendYear} 年按月份折算` },
        ].map((item) => (
          <div key={item.label} className={`card flat stat-cell ${item.accent ? 'alert' : ''}`}>
            <span className="stat-label">{item.label}</span>
            <span className="stat-value sm">{item.value}</span>
            <span className="stat-sub">{item.sub}</span>
          </div>
        ))}
      </div>

      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={`seg-item ${tab === 'accounts' ? 'active' : ''}`} onClick={() => setTab('accounts')}>
          <Icon name="lock" size={14} /> 账号密码 <em>{stats.accountCount}</em>
        </button>
        <button className={`seg-item ${tab === 'subscriptions' ? 'active' : ''}`} onClick={() => setTab('subscriptions')}>
          <Icon name="clock" size={14} /> 付费续费 <em>{stats.subscriptionCount}</em>
        </button>
      </div>

      {tab === 'accounts' && (
        <>
          {data.accounts.length === 0 ? (
            <div className="card">
              <Empty
                title="还没有账号记录"
                hint="原始表格已无法读取，请在这里手动补录；银行账户会额外记录支付密码。"
                action={<button className="btn primary" onClick={() => openAccount()}><Icon name="plus" size={14} /> 新增第一个账号</button>}
              />
            </div>
          ) : (
            <div className="grid grid-3">
              {data.accounts.map((row) => (
                <article key={row.id} className="card vault-card">
                  <div className="vault-card-head">
                    <div className={`vault-icon ${row.kind === 'bank' ? 'bank' : ''}`}>
                      <Icon name={row.kind === 'bank' ? 'wallet' : 'lock'} size={18} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3 className="truncate">{row.app}</h3>
                      <span className="card-sub">{row.kind === 'bank' ? '银行账户' : '应用账号'}</span>
                    </div>
                    <Tag tone={row.kind === 'bank' ? 'gold' : 'line'}>{row.kind === 'bank' ? '银行' : '应用'}</Tag>
                  </div>

                  <div className="vault-kv-list">
                    <div><span>账号名称</span><strong>{row.account || '—'}</strong></div>
                    <div>
                      <span>{row.kind === 'bank' ? '登录密码' : '密码'}</span>
                      <strong className="vault-secret">
                        {row.password ? (reveal[row.id] ? row.password : '••••••••') : '—'}
                        {row.password && (
                          <button className="icon-btn sm" onClick={() => setReveal((r) => ({ ...r, [row.id]: !r[row.id] }))} title={reveal[row.id] ? '隐藏' : '显示'}>
                            <Icon name={reveal[row.id] ? 'eyeoff' : 'eye'} size={13} />
                          </button>
                        )}
                      </strong>
                    </div>
                    {row.kind === 'bank' && (
                      <div>
                        <span>支付密码</span>
                        <strong className="vault-secret">
                          {row.payPassword ? (reveal[`${row.id}-pay`] ? row.payPassword : '••••••••') : '—'}
                          {row.payPassword && (
                            <button className="icon-btn sm" onClick={() => setReveal((r) => ({ ...r, [`${row.id}-pay`]: !r[`${row.id}-pay`] }))}>
                              <Icon name={reveal[`${row.id}-pay`] ? 'eyeoff' : 'eye'} size={13} />
                            </button>
                          )}
                        </strong>
                      </div>
                    )}
                    <div><span>绑定</span><strong>{row.binding || '—'}</strong></div>
                    {row.note && <div><span>备注</span><strong>{row.note}</strong></div>}
                  </div>

                  {(row.cards || []).length > 0 && (
                    <div className="vault-cards">
                      {(row.cards || []).map((card, i) => (
                        <div key={card.file} className="vault-card-thumb">
                          <a href={`/api/vault/accounts/${row.id}/cards/${i}/file`} target="_blank" rel="noreferrer" title={card.name}>
                            <img src={`/api/vault/accounts/${row.id}/cards/${i}/file`} alt={card.name} loading="lazy" />
                          </a>
                          <button className="vault-card-del" onClick={() => removeCard(row.id, i)} title="删除卡片"><Icon name="close" size={10} /></button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="row-actions">
                    <button className="btn ghost sm" onClick={() => openAccount(row)}><Icon name="edit" size={12} /> 编辑</button>
                    <button className="btn danger-ghost sm" onClick={() => removeAccount(row)}><Icon name="trash" size={12} /> 删除</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'subscriptions' && (
        <>
          {data.subscriptions.length === 0 ? (
            <div className="card"><Empty title="还没有付费服务" hint="把会员、订阅和自动续费都记下来，到期前会自动提醒。" /></div>
          ) : (
            <div className="card sub-table">
              <div className="sub-row sub-head">
                <span>服务</span>
                <span>账号 / 绑定</span>
                <span>金额</span>
                <span>购买</span>
                <span>到期</span>
                <span />
              </div>
              {data.subscriptions.map((row) => (
                <div key={row.id} className="sub-row">
                  <div className="sub-main">
                    <strong>{row.provider}</strong>
                    <span className="card-sub">{row.service || '—'}</span>
                  </div>
                  <div className="sub-account">
                    <strong>{row.account || '—'}</strong>
                    <span>{row.binding || ''}</span>
                  </div>
                  <div className="sub-amount">
                    {money(row.amount)}
                    <span className="sub-year">今年 {money(row.spendThisYear || 0)}</span>
                  </div>
                  <div className="sub-date">{row.purchaseDate || '—'}</div>
                  <div className="sub-expire">
                    {row.forever ? (
                      <Tag tone="emerald">终身</Tag>
                    ) : (
                      <Tag tone={STATUS_TONE[row.expire?.key || 'unknown']}>
                        {row.expire?.label || '日期未填'}
                      </Tag>
                    )}
                    {!row.forever && row.expireDate && <span>{row.expireDate}</span>}
                  </div>
                  <div className="row-actions">
                    <button className="icon-btn" onClick={() => openSub(row)} title="编辑"><Icon name="edit" size={14} /></button>
                    <button className="icon-btn" onClick={() => removeSub(row)} title="删除"><Icon name="trash" size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {data.expiring.length > 0 && (
            <div className="card pale-warn" style={{ marginTop: 16 }}>
              <div className="card-head" style={{ marginBottom: 10 }}>
                <div>
                  <div className="card-title">到期提醒</div>
                  <div className="card-sub">30 天内到期或已过期，共 {data.expiring.length} 项</div>
                </div>
              </div>
              <div className="stack">
                {data.expiring.map((row) => (
                  <div key={row.id} className="warn-row">
                    <strong>{row.provider}</strong>
                    <span>{row.service}</span>
                    <Tag tone={STATUS_TONE[row.expire?.key || 'unknown']}>{row.expire?.label}</Tag>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        open={accountModal.open}
        title={accountModal.row ? '编辑账号' : '新增账号'}
        width={620}
        onClose={() => setAccountModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setAccountModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveAccount}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>类型</label>
            <select className="select" value={accountForm.kind} onChange={(e) => setAccountForm({ ...accountForm, kind: e.target.value as 'app' | 'bank' })}>
              <option value="app">应用账号</option>
              <option value="bank">银行账户</option>
            </select>
          </div>
          <div className="field">
            <label>应用 / 银行名称</label>
            <input className="input" placeholder="例如：支付宝、招商银行" value={accountForm.app} onChange={(e) => setAccountForm({ ...accountForm, app: e.target.value })} />
          </div>
          <div className="field">
            <label>账号名称</label>
            <input className="input" value={accountForm.account} onChange={(e) => setAccountForm({ ...accountForm, account: e.target.value })} />
          </div>
          <div className="field">
            <label>{accountForm.kind === 'bank' ? '登录密码' : '密码'}</label>
            <input className="input" type="password" value={accountForm.password} onChange={(e) => setAccountForm({ ...accountForm, password: e.target.value })} />
          </div>
          {accountForm.kind === 'bank' && (
            <div className="field">
              <label>支付密码</label>
              <input className="input" type="password" value={accountForm.payPassword} onChange={(e) => setAccountForm({ ...accountForm, payPassword: e.target.value })} />
            </div>
          )}
          <div className="field">
            <label>绑定</label>
            <input className="input" placeholder="手机号 / 邮箱 / 微信" value={accountForm.binding} onChange={(e) => setAccountForm({ ...accountForm, binding: e.target.value })} />
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" value={accountForm.note} onChange={(e) => setAccountForm({ ...accountForm, note: e.target.value })} />
          </div>
          <div className="field full">
            <label>卡片照片（最多 4 张，可拍正反面）</label>
            <div className="vault-cards editable">
              {(accountModal.row?.cards || []).map((card, i) => (
                <div key={card.file} className="vault-card-thumb">
                  <a href={`/api/vault/accounts/${accountModal.row!.id}/cards/${i}/file`} target="_blank" rel="noreferrer" title={card.name}>
                    <img src={`/api/vault/accounts/${accountModal.row!.id}/cards/${i}/file`} alt={card.name} loading="lazy" />
                  </a>
                  <button className="vault-card-del" onClick={() => removeCard(accountModal.row!.id, i, true)} title="删除卡片"><Icon name="close" size={10} /></button>
                </div>
              ))}
              {cardFiles.map((card, i) => (
                <div key={`${card.name}-${i}`} className="vault-card-thumb staged">
                  <img src={card.dataUrl} alt={card.name} />
                  <button className="vault-card-del" onClick={() => setCardFiles((prev) => prev.filter((_, idx) => idx !== i))} title="移除"><Icon name="close" size={10} /></button>
                </div>
              ))}
              {(accountModal.row?.cards || []).length + cardFiles.length < 4 && (
                <label className="vault-card-add">
                  <Icon name="upload" size={14} />
                  <span>上传卡片</span>
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => { pickCards(e.target.files); e.target.value = ''; }}
                  />
                </label>
              )}
            </div>
            <p className="form-note">建议正面、反面各一张；图片保存在服务器，仅本机可访问。</p>
          </div>
        </div>
        <p className="form-note" style={{ marginTop: 12 }}>密码仅保存在本地 data/db.json，不会发送给 AI 模型。</p>
      </Modal>

      <Modal
        open={subModal.open}
        title={subModal.row ? '编辑续费' : '新增续费'}
        width={680}
        onClose={() => setSubModal({ open: false })}
        footer={
          <>
            <button className="btn ghost" onClick={() => setSubModal({ open: false })}>取消</button>
            <button className="btn primary" onClick={saveSub}><Icon name="check" size={14} /> 保存</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>服务商</label>
            <input className="input" placeholder="百度网盘 / Keep" value={subForm.provider} onChange={(e) => setSubForm({ ...subForm, provider: e.target.value })} />
          </div>
          <div className="field">
            <label>产品 / 服务</label>
            <input className="input" placeholder="超级会员 1 年" value={subForm.service} onChange={(e) => setSubForm({ ...subForm, service: e.target.value })} />
          </div>
          <div className="field">
            <label>账号</label>
            <input className="input" value={subForm.account} onChange={(e) => setSubForm({ ...subForm, account: e.target.value })} />
          </div>
          <div className="field">
            <label>金额（元）</label>
            <input className="input" type="number" value={subForm.amount} onChange={(e) => setSubForm({ ...subForm, amount: e.target.value })} />
          </div>
          <div className="field">
            <label>自动续费</label>
            <select className="select" value={subForm.autoRenew} onChange={(e) => setSubForm({ ...subForm, autoRenew: e.target.value })}>
              {['无', '微信', '支付宝', '银行卡', 'Apple', '其他'].map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label>绑定</label>
            <input className="input" value={subForm.binding} onChange={(e) => setSubForm({ ...subForm, binding: e.target.value })} />
          </div>
          <div className="field">
            <label>购买日期</label>
            <input className="input" type="date" value={subForm.purchaseDate} onChange={(e) => setSubForm({ ...subForm, purchaseDate: e.target.value })} />
          </div>
          <div className="field">
            <label>到期日期</label>
            <input className="input" type="date" value={subForm.expireDate} disabled={subForm.forever} onChange={(e) => setSubForm({ ...subForm, expireDate: e.target.value })} />
          </div>
          <div className="field full">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={subForm.forever} onChange={(e) => setSubForm({ ...subForm, forever: e.target.checked, expireDate: e.target.checked ? '' : subForm.expireDate })} />
              终身会员（无需填写到期日）
            </label>
          </div>
          <div className="field full">
            <label>备注</label>
            <input className="input" value={subForm.note} onChange={(e) => setSubForm({ ...subForm, note: e.target.value })} />
          </div>
        </div>
        <p className="form-note" style={{ marginTop: 12 }}>
          本年支出按月份折算：终身会员只计购买当年；自动续费按当年剩余月份累计；填写到期日则按有效月份分摊。
        </p>
      </Modal>
    </>
  );
}
