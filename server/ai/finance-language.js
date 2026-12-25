/** Money phrases that require an exact positive amount before a write. */
const NUMBER = String.raw`\d+(?:\.\d+)?`;
const RANGE = new RegExp(NUMBER + String.raw`\s*(?:元|块)?\s*(?:到|至|或|[-~～—–])\s*` + NUMBER);
const FOREIGN = /美元|美金|欧元|英镑|日元|日圆|港元|港币|澳元|澳币|加元|加币|新加坡元|新币|韩元|台币|新台币|卢布|泰铢|卢比|越南盾|印尼盾|林吉特|马币|澳门元|瑞郎|瑞士法郎|挪威克朗|瑞典克朗|新西兰元|比索|迪拉姆|里亚尔|土耳其里拉|雷亚尔|墨西哥元|港纸|[€£₩₽₹฿₱₫]|(?:\$\s*\d|\d\s*\$)|(?<![a-z])(?:USD|EUR|GBP|JPY|HKD|AUD|CAD|SGD|KRW|TWD|RUB|THB|INR|VND|IDR|MYR|MOP|CHF|NOK|SEK|NZD|PHP|AED|SAR|TRY|BRL|MXN)(?![a-z])/i;
export const FOREIGN_AMOUNT_NOTICE = '这是外币或币种有歧义，本账本使用人民币。请另发确认后的人民币金额';
const SIGNED = new RegExp(String.raw`(?<![A-Za-z0-9])[-−]\s*` + NUMBER);

export const FINANCE_SUBJECT = /账目|记账|账单|交易|支出|消费|入账|收入|工资|退款|报销|买了|花了|支付|早餐|午餐|午饭|晚餐|晚饭|打车|餐饮|交通|房租|余额|转入|转存|储蓄|账户|预算/;
export const FINANCE_WORDS = new RegExp(FINANCE_SUBJECT.source + String.raw`|\d+(?:\.\d+)?\s*(?:元|块)`);

export function withoutDates(text) {
  return text.replace(/\d{4}-\d{2}-\d{2}|\d{1,2}\s*月\s*\d{1,2}\s*[日号]/g, date => ' '.repeat(date.length));
}

export function amountIssue(text) {
  const content = withoutDates(text.normalize('NFKC'));
  const moneyText = content.replace(/《[^》]*》|“[^”]*”|「[^」]*」/g, ' ');
  if (/\d/.test(moneyText) && FOREIGN.test(moneyText)) return FOREIGN_AMOUNT_NOTICE;
  if (RANGE.test(content) || /(?:大约|大概|约莫|约为|左右|差不多|至少|最多)/.test(content)) {
    return '金额不明确，请提供一个准确金额';
  }
  if (SIGNED.test(content)) return '负金额未录入。请明确这是退款、收入还是要更正原账目';
  return '';
}

export const isFinancePlan = text => /预算|打算|预计|计划|预留|预估/.test(text) &&
  !/实际|已经支付|已消费|已扣|花了|付了|买了|支付了|入账|到账/.test(text);

export const SHARED_FUNDING = /(?:都|均|全部|统一|一并|一起|两笔|这些|这几笔)\s*(?:从|用|由)/;
const accountPattern = /(?:从|用|由)\s*([^,，;；\n]{1,45}?)\s*(?:扣款|扣除|扣|支付|付款|支出|付)(?:[。！!]|$)/g;

export function statedAccountNames(text) {
  return [...text.matchAll(accountPattern)].map(match => match[1].trim());
}
