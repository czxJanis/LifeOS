const MONEY = String.raw`\s*(?:¥|RMB\s*|CNY\s*|人民币\s*)?\s*([+\-−]?\d+(?:\.\d+)?)(?:\s*(万|千))?(?:\s*元)?`;
const LINK = String.raw`\s*(?:(?:分别)?(?:是|为|达|约|共|计|约为)|[:：])*\s*`;
const labels = {
  previousSpent: '上月(?:日常)?(?:消费|支出)',
  dailySpent: '(?:本月)?(?:日常)?(?:已花|已用|消费|支出)(?!预算|余额)',
  dailyBudget: '(?:本月)?(?:日常)?预算',
  transfersThisMonth: '(?:本月)?(?:储蓄)?转入',
  assets: '(?:当前)?(?:总余额|总资产|净资产)',
  longTerm: '储蓄(?:账户)?(?:余额)?',
  dailyBalance: '日常(?:消费)?(?:账户)?余额',
  rent: '房租',
};

export function verifyFinanceClaims(fields, figures) {
  const source = [fields.summary, fields.limitation].join('。').normalize('NFKC')
    .replace(/,(?=\d{3}(?:\D|$))/g, '')
    .replace(/上个月的?\s*(?:日常)?(?:消费|支出)|上月的?\s*(?:日常)?(?:消费|支出)/g, '上月消费');
  const verify = (key, value, unit) => {
    const scale = unit === '万' ? 10000 : unit === '千' ? 1000 : 1;
    const figure = figures[key];
    if (figure === null || figure === undefined) {
      throw new Error('模型结论中的余额台账指标缺少对应统计，请重试');
    }
    if (Math.round(Number(value.replace('−', '-')) * scale * 100) !== Math.round(figure * 100)) {
      throw new Error('模型结论中的余额台账指标与账目统计不一致，请重试');
    }
  };
  const pair = new RegExp(String.raw`(预算|日常消费|消费)\s*(?:和|与|及|、)\s*(预算|日常消费|消费)\s*分别` + LINK + MONEY + String.raw`\s*(?:和|与|及|、|,|/)` + MONEY, 'g');
  const keyOf = (word) => word === '预算' ? 'dailyBudget' : 'dailySpent';
  const standalone = source.replace(pair, (all, first, second, firstValue, firstUnit, secondValue, secondUnit) => {
    verify(keyOf(first), firstValue, firstUnit);
    verify(keyOf(second), secondValue, secondUnit);
    return ' '.repeat(all.length);
  });
  for (const [key, label] of Object.entries(labels)) {
    const pattern = new RegExp(label + LINK + MONEY, 'g');
    for (const match of standalone.matchAll(pattern)) verify(key, match[1], match[2]);
  }
}
