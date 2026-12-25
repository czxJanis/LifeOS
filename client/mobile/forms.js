import { healthForms, isHealthKind } from './health.js';
import { mediaForm } from './media.js';
import { isRelationshipKind, relationshipForms } from './relationships.js';
import { isVaultKind } from './vault.js';

export const forms = {
  ...healthForms,
  ...relationshipForms,
  media: mediaForm,
  finance: {
    label: '余额/转入',
    fields: [
      ['type', '记录类型', { options: [['balance', '更新余额'], ['transfer', '储蓄转入日常']] }],
      ['amount', '金额 / 余额（元）', { type: 'number', step: '.01', min: '0', inputMode: 'decimal', required: true }],
      ['accountId', '账户（更新余额时）', { options: [['', '默认日常消费账户']], catalogField: true }],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  diary: {
    label: '日记',
    fields: [
      ['title', '标题', { maxLength: 60 }],
      ['content', '正文', { multiline: true, maxLength: 20000, required: true }],
      ['tags', '标签', { maxLength: 103, placeholder: '可选，多个标签用逗号分隔' }],
    ],
  },
  body: {
    label: '体重',
    fields: [
      ['weight', '体重（kg）', { type: 'number', placeholder: '例如 60.5', step: '.01', min: '.01', max: '1000', inputMode: 'decimal', required: true }],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  workout: {
    label: '训练',
    fields: [
      ['exercise', '动作', { placeholder: '例如深蹲', maxLength: 200, required: true }],
      ['part', '训练部位', { options: [['其他', '其他']], catalogField: true }],
      ['weight', '负重', { type: 'number', value: '0', min: '0', max: '10000', step: 'any', inputMode: 'decimal', required: true }],
      ['unit', '负重单位', { value: 'kg', maxLength: 20, required: true }],
      ['sets', '组数', { type: 'number', value: '4', min: '1', max: '1000', inputMode: 'numeric', required: true }],
      ['reps', '每组次数', { type: 'number', value: '8', min: '1', max: '10000', inputMode: 'numeric', required: true }],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  trip: {
    label: '旅行',
    dateLabel: '出发日期',
    fields: [
      ['title', '旅行名称', { maxLength: 60, required: true }],
      ['place', '地点', { maxLength: 60 }],
      ['region', '国家或地区', { maxLength: 40 }],
      ['endDate', '结束日期（选填）', { type: 'date' }],
      ['companions', '同行者', { maxLength: 60 }],
      ['highlights', '行程与见闻', { multiline: true, maxLength: 800 }],
      ['gain', '收获', { multiline: true, maxLength: 500 }],
      ['tags', '标签', { maxLength: 100, placeholder: '多个标签用逗号分隔' }],
    ],
  },
  'hobby-log': {
    label: '爱好活动',
    fields: [
      ['hobbyName', '爱好项目', { placeholder: '选择爱好或填写完整名称', maxLength: 100, required: true }],
      ['hobbyId', '', { type: 'hidden' }],
      ['minutes', '投入时长（分钟）', { type: 'number', min: '0', max: '1440', inputMode: 'numeric', placeholder: '只记消费可留空' }],
      ['cost', '关联支出（元）', { type: 'number', min: '0', step: '.01', inputMode: 'decimal', placeholder: '选填，有支出会同时记账' }],
      ['output', '产出', { maxLength: 80 }],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  hobby: {
    label: '新增爱好',
    dateLabel: '开始日期',
    fields: [
      ['name', '爱好名称', { maxLength: 100, required: true }],
      ['category', '分类', { maxLength: 20, placeholder: '例如摄影' }],
      ['status', '进度', { options: [['入门', '入门'], ['刚入手', '刚入手'], ['进行中', '进行中'], ['熟练', '熟练']] }],
      ['note', '备注', { maxLength: 200 }],
    ],
  },
  'vault-account': {
    label: '账号密码',
    dateLabel: '录入日期',
    fields: [
      ['kind', '类别', { options: [['app', '应用账号'], ['bank', '银行账号']] }],
      ['app', '应用或银行名称', { maxLength: 40, required: true }],
      ['account', '账号', { maxLength: 80, autocapitalize: 'none', spellcheck: false }],
      ['password', '登录密码', { type: 'password', maxLength: 120, autocomplete: 'off' }],
      ['binding', '绑定信息', { maxLength: 80 }],
      ['payPassword', '支付密码', { type: 'password', maxLength: 120, autocomplete: 'off' }],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  subscription: {
    label: '订阅',
    dateLabel: '购买日期',
    fields: [
      ['provider', '服务商', { maxLength: 40, required: true }],
      ['service', '订阅项目', { maxLength: 60 }],
      ['amount', '金额（元）', { type: 'number', min: '0', step: '.01', inputMode: 'decimal' }],
      ['expireDate', '到期日期', { type: 'date' }],
      ['forever', '期限类型', { options: [['false', '普通订阅'], ['true', '终身']] }],
      ['autoRenew', '自动续费方式', { options: ['无', '微信', '支付宝', '银行卡', 'Apple', '其他'].map(value => [value, value]) }],
      ['account', '账号', { maxLength: 80, autocapitalize: 'none', spellcheck: false }],
      ['binding', '绑定信息', { maxLength: 80 }],
      ['note', '备注', { maxLength: 120 }],
    ],
  },
  quick: {
    label: '自然语言速记',
    dateLabel: '录入日期',
    fields: [
      ['message', '录入内容', { multiline: true, maxLength: 2000, required: true, placeholder: '例如更新余额：日常消费 3200 元，从储蓄转入日常 3000 元' }],
    ],
  },
  'career-challenge': {
    label: '目标挑战',
    dateLabel: '挑战时间',
    fields: [
      ['goalName', '选择目标', { catalogField: true, placeholder: '点击从目标列表选择', required: true }],
      ['goalId', '', { type: 'hidden' }],
      ['challenge', '遇到的挑战', { multiline: true, maxLength: 600, required: true, placeholder: '今天卡在哪了？' }],
      ['mood', '心情', { options: [['', '不记录'], ['happy', '开心'], ['grateful', '感激'], ['touched', '感动'], ['calm', '平静'], ['expecting', '期待'], ['anxious', '焦虑'], ['angry', '生气'], ['sad', '伤心']] }],
      ['encouragement', '鼓励自己的话', { multiline: true, maxLength: 600, placeholder: '给自己一句打气的话' }],
      ['solution', '解决方案', { multiline: true, maxLength: 600, placeholder: '打算怎么破局？' }],
      ['result', '结果', { multiline: true, maxLength: 600, placeholder: '后来怎样了？' }],
    ],
  },
};
export const isPrivateDatedKind = kind => isHealthKind(kind) || isRelationshipKind(kind);
export const isProtectedKind = kind => isVaultKind(kind) || isPrivateDatedKind(kind);

export function secureOptionsReady(kind, catalog) {
  if (!catalog?.vaultKey) return false;
  if (isHealthKind(kind)) return Boolean(catalog.health);
  if (isRelationshipKind(kind)) return Boolean(catalog.relationships);
  return true;
}
