const labels = {
  amount: '金额|费用|原价', balance: '余额', category: '分类|类别', note: '备注|说明', date: '日期|记账日', type: '收支类型|类型',
  company: '公司|单位', role: '职位|岗位', department: '部门', period: '期间', start: '开始日期', end: '结束日期',
  current: '当前在职|是否在职', highlights: '成果|亮点', school: '学校', major: '专业', degree: '学历|学位',
  title: '标题|目标名称|名称', detail: '详情|说明', progress: '进度', status: '状态', horizon: '周期', targetDate: '截止日期|目标日期',
  name: '名称|名字|姓名', bucket: '账户类别', openingBalance: '期初余额|初始余额', target: '目标金额',
  number: '号码|编号', issuedBy: '签发机构', issueDate: '签发日期', expireDate: '到期日期',
  provider: '服务商', service: '服务名称|服务', account: '账号|账户', autoRenew: '自动续费', binding: '绑定',
  purchaseDate: '购买日期', forever: '永久有效', app: '应用名称|应用', password: '登录密码|密码', payPassword: '支付密码',
  kind: '种类|类型', content: '正文|内容', tags: '标签', mood: '心情', creator: '作者|导演',
  rating: '评分', review: '评价', gain: '收获', finishedAt: '完成日期', place: '地点', region: '地区',
  lat: '纬度', lng: '经度', startDate: '开始日期', endDate: '结束日期', companions: '同行人',
  part: '训练部位|部位', weight: '体重|训练重量|重量', unit: '单位', level: '级别|等级', startedAt: '开始日期',
  reps: '次数', sets: '组数', minutes: '时长|分钟数', cost: '花费|成本', output: '产出',
  height: '身高', bust: '胸围', waist: '腰围', hip: '臀围', birthday: '生日|出生日期', headline: '职业定位|职业标题',
  phone: '电话', email: '邮箱', location: '地点|所在地', birthYear: '出生年份', education: '教育经历',
  years: '工作年限', summary: '简介|自我介绍', skills: '技能', links: '链接',
};
const numeric = new Set(['amount','balance','openingBalance','target','lat','lng','weight','height','bust','waist','hip','rating','progress','reps','sets','minutes','cost','birthYear','years']);
const boolean = new Set(['current','autoRenew','forever']);
const valueStart = String.raw`\s*(?:改成|改为|更正为|调整为|更新为|设为|设成|是|为|到|[:：])\s*`;
const knownLabels = [...new Set(Object.values(labels).flatMap(group => group.split('|')))].sort((a, b) => b.length - a.length);
const fieldMarker = new RegExp('(' + knownLabels.join('|') + ')' + valueStart + '(.+)$');
const scalar = value => String(value).normalize('NFKC').trim().replace(/[。！!]+$/u, '').replace(/^["“「《]|["”」》]$/gu, '').trim();

function matchesValue(field, stated, proposed) {
  if (numeric.has(field)) {
    const match = stated.match(/^(-?\d+(?:\.\d+)?)(?:\s*(?:元|块|kg|公斤|cm|厘米|岁|年|分钟|次|组|分|%))?$/i);
    return !!match && Number.isFinite(Number(proposed)) && Number(match[1]) === Number(proposed);
  }
  if (boolean.has(field)) {
    if (typeof proposed !== 'boolean') return false;
    return (proposed ? /^(是|开启|有效|启用)$/ : /^(否|关闭|停用)$/).test(stated);
  }
  if (field === 'type') return ({ 收入: 'income', 支出: 'expense', 转账: 'transfer' }[stated] || stated) === proposed;
  if (Array.isArray(proposed)) return proposed.every(item => typeof item === 'string') && scalar(proposed.join('、')) === stated;
  return typeof proposed === 'string' && scalar(proposed) === stated;
}

/** Model-selected edits may include only fields and values stated in the command. */
export function verifyModelPatch(type, data, message) {
  if (!type?.startsWith('update_')) return;
  const mentions = message.normalize('NFKC').split(/[,，;；\n]/).flatMap(clause => {
    const match = clause.match(fieldMarker);
    return match ? [{ label: match[1], value: scalar(match[2]) }] : [];
  });
  const fields = Object.entries(data || {}).filter(([name]) => name !== 'id');
  if (!fields.length) throw new Error('请明确要修改的字段和新值');
  for (const [field, value] of fields) {
    const names = labels[field]?.split('|') || [];
    const index = mentions.findIndex(mention => names.includes(mention.label) && matchesValue(field, mention.value, value));
    if (index >= 0) {
      mentions.splice(index, 1);
      continue;
    }
    throw new Error('这次修改包含未明确给出的字段或新值，请逐项说明后重试');
  }
}
