import { isValidDate } from '../lib/dates.js';
import { getDb } from '../store.js';
import { createAccount, editAccount } from '../services/finance.js';
import { updateProfile } from '../services/body.js';
import { createExperience, editExperience, createEducation, editEducation, editGoal, updateCareerProfile } from '../services/career.js';
import { editDiary } from '../services/diary.js';
import { editMedia } from '../services/media.js';
import { editTrip } from '../services/trips.js';
import { createCredential, editCredential } from '../services/credentials.js';
import { createSubscription, editSubscription, createVaultAccount, editVaultAccount } from '../services/vault.js';
import { editHobby } from '../services/hobbies.js';
import { editExercise } from '../services/fitness.js';

const operations = {
  add_account: { run: createAccount, entity: 'accounts', label: '资金账户', field: 'name', fields: ['name','bucket','openingBalance','target','note'] },
  update_account: { run: editAccount, entity: 'accounts', label: '资金账户', fields: ['name','bucket','openingBalance','target','note'], update: true },
  add_career_experience: { run: createExperience, entity: 'careerExperiences', label: '工作经历', field: 'company', fields: ['company','role','department','period','start','end','current','highlights','note'] },
  update_career_experience: { run: editExperience, entity: 'careerExperiences', label: '工作经历', fields: ['company','role','department','period','start','end','current','highlights','note'], update: true },
  add_career_education: { run: createEducation, entity: 'careerEducation', label: '教育经历', field: 'school', fields: ['school','major','degree','period','start','end','current','highlights'] },
  update_career_education: { run: editEducation, entity: 'careerEducation', label: '教育经历', fields: ['school','major','degree','period','start','end','current','highlights'], update: true },
  update_career_goal: { run: editGoal, entity: 'careerGoals', label: '职业目标', fields: ['title','detail','progress','status','horizon','targetDate','category'], update: true },
  add_credential: { run: createCredential, entity: 'credentials', label: '证件', field: 'title', fields: ['title','type','number','issuedBy','issueDate','expireDate','note'] },
  update_credential: { run: editCredential, entity: 'credentials', label: '证件', fields: ['title','type','number','issuedBy','issueDate','expireDate','note'], update: true },
  add_subscription: { run: createSubscription, entity: 'subscriptions', label: '续费订阅', field: 'provider', fields: ['provider','service','account','amount','autoRenew','binding','purchaseDate','expireDate','forever','status','note'] },
  update_subscription: { run: editSubscription, entity: 'subscriptions', label: '续费订阅', fields: ['provider','service','account','amount','autoRenew','binding','purchaseDate','expireDate','forever','status','note'], update: true },
  add_vault_account: { run: createVaultAccount, entity: 'vaultAccounts', label: '应用账号', field: 'app', fields: ['app','account','password','binding','payPassword','kind','note'] },
  update_vault_account: { run: editVaultAccount, entity: 'vaultAccounts', label: '应用账号', fields: ['app','account','password','binding','payPassword','kind','note'], update: true },
  update_diary: { run: editDiary, entity: 'diaries', label: '日记', fields: ['title','date','content','tags','mood'], update: true },
  update_media: { run: editMedia, entity: 'mediaItems', label: '书影音', fields: ['title','kind','creator','status','rating','review','gain','finishedAt','tags'], update: true },
  update_trip: { run: editTrip, entity: 'trips', label: '旅行', fields: ['title','place','region','lat','lng','startDate','endDate','companions','highlights','gain','tags'], update: true },
  update_hobby: { run: editHobby, entity: 'hobbies', label: '爱好', fields: ['name','category','status','startedAt','note'], update: true },
  update_exercise: { run: editExercise, entity: 'exercises', label: '动作档案', fields: ['name','part','weight','unit','level','note','defaultSets','defaultReps'], update: true },
  update_career_profile: { run: updateCareerProfile, entity: 'careerProfile', label: '职业档案', fields: ['name','headline','location','phone','email','birthYear','education','years','summary','skills','links'], singleton: true },
  update_body_profile: { run: updateProfile, entity: 'profile', label: '身体档案', fields: ['name','birthday','height','weight','bust','waist','hip'], singleton: true },
};
export const BUSINESS_ACTION_TYPES = Object.fromEntries(Object.entries(operations).map(([type,op]) => [type, { desc: (op.update || op.singleton ? '修改' : '新增') + op.label, data: { ...(op.update ? { id: '必须是现有记录id' } : {}), ...Object.fromEntries(op.fields.map(f => [f, '用户明确提供的' + f])) } }]));
export const businessActionCollection = type => operations[type]?.entity;

export function executeBusinessAction(type, data) {
  const op = operations[type];
  if (!op) return null;
  if (op.field && !String(data[op.field] || '').trim()) throw new Error(op.label + '缺少' + op.field);
  const payload = Object.fromEntries(op.fields.filter(f => Object.hasOwn(data,f)).map(f => [f,data[f]]));
  if (!Object.keys(payload).length) throw new Error('没有可写入的字段');
  if (op.update && (!data.id || !(getDb()[op.entity] || []).some(row => row.id === data.id))) throw new Error('请指定唯一的' + op.label + '记录，未执行修改');
  for (const [key,value] of Object.entries(payload)) {
    if (['date','start','end','issueDate','expireDate','purchaseDate','targetDate','finishedAt','startDate','endDate','startedAt'].includes(key) && value && !isValidDate(value)) throw new Error(key+'日期无效');
    if (['amount','openingBalance','target','rating','progress','years','height','weight'].includes(key) && (value === '' || !Number.isFinite(Number(value)))) throw new Error(key + '必须为有效数字');
    if (key === 'progress' && (Number(value)<0 || Number(value)>100)) throw new Error('目标进度必须在0到100之间');
    if (key === 'rating' && (Number(value)<0 || Number(value)>5)) throw new Error('评分必须在0到5之间');
  }
  const record = op.update ? op.run(data.id,payload) : op.run(payload);
  return { ok: true, type, entity: op.entity, label: op.label, record: { ...record, id: record.id || op.entity }, summary: (op.update || op.singleton ? '更新' : '新增') + op.label + ' · ' + String(record.title || record.name || record.company || record.school || record.provider || record.app || record.headline || '档案') };
}
