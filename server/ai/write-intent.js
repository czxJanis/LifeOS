import { amountIssue, isFinancePlan, statedAccountNames } from './finance-language.js';

export const hasUpdateIntent = text => /修改|更新|改成|改为|改一下|更正|调整|纠正/.test(text);
export const hasDeleteIntent = text => /删除|删掉|移除|撤销(?:这|那|一|账|记)|取消记录/.test(text);
export const hasCorrectionIntent = text => /更正|改成|改为|修改|更新为|更新成|调整|纠正|删除|删掉|移除/.test(text || '');

/** Decide whether a user is supplying data or only asking/discussing it. */
export function mayWrite(message) {
  const text = String(message || '').trim();
  if (/^(?:请|帮我|给我|麻烦)?(?:写(?:一篇)?|记录|新增|添加)?日记[：:]/.test(text)) return true;
  if (/(?:如果|假设|假如|比如|例如|举例|演示|不要(?:写入|记录|保存)|先别(?:记录|保存)|暂不(?:记录|保存))/.test(text)) return false;
  if (/(?:怎么|如何|是否|能否|可以不可以|要不要).{0,8}(?:记录|记下|新增|添加|保存|更新|修改|删除|移除|记住|忘记)/.test(text)) return false;
  if (/^(?:查看|查询|列出|统计|分析|总结|你.{0,5}记得|你记住了|我的长期记忆)/.test(text)) return false;
  const explicit = /(?:帮我|请)?(?:记录|记下|记一笔|新增|添加|保存|更新|修改|改成|改为|改一下|更正|删除|删掉|移除|记住|忘掉|忘记|写日记)/.test(text);
  if (/(?:怎么|如何|查询|查看|统计|分析|评价|建议|正常吗|是否|多少|几次|几天|[？?])/.test(text) && !explicit) return false;
  return explicit || hasUpdateIntent(text) || hasDeleteIntent(text) || /(?:体重|胸围|腰围|臀围)\s*(?:是|为|[:：])?\s*\d/.test(text)
    || /(?:读完|看完|听完|花了|消费|付了|买了|工资|收入|退款|到账|午餐|午饭|晚饭|早餐|打车|练|训练|完成|小时|分钟|我现在|我目前|余额|转入|转存|转给|转到)/.test(text);
}
export function validateActionIntent(message, kind, checkAmount = true) {
  if (!mayWrite(message)) throw new Error('这条消息是查询或假设，未写入业务数据');
  if (kind?.startsWith('update_') && !hasUpdateIntent(message)) {
    throw new Error('请明确要修改的记录，未执行修改');
  }
  if (kind?.startsWith('delete_') && !hasDeleteIntent(message)) throw new Error('用户没有提出删除要求，未执行删除');
  if (kind === 'forget' && !/忘掉|忘记|别记/.test(message)) throw new Error('用户没有提出遗忘要求');
  if (kind === 'add_transaction' && (hasUpdateIntent(message) || hasDeleteIntent(message))) {
    throw new Error('本次是更正或删除账目，未新增流水');
  }
  if ((kind === 'add_balance' || kind === 'add_transfer' || kind === 'add_transaction') && hasDeleteIntent(message)) {
    throw new Error('本次是删除记录，未新增记录');
  }
  if (checkAmount && (kind === 'add_balance' || kind === 'add_transfer') && hasCorrectionIntent(message)) {
    throw new Error('本次是修改或删除余额台账，未新增记录');
  }
  if (checkAmount && kind === 'add_transaction' && isFinancePlan(message)) {
    throw new Error('预算或消费计划未作为已发生支出入账');
  }
  if (checkAmount && (kind === 'add_balance' || kind === 'add_transfer' || kind === 'update_balance' || kind === 'update_transfer') && isFinancePlan(message)) {
    throw new Error('预算或资金计划未作为已发生的余额变动入账');
  }
  if (checkAmount && kind === 'add_transaction' && statedAccountNames(message).length) {
    throw new Error('请明确指定可识别的资金账户，未使用默认账户');
  }
  if (checkAmount && ['add_transaction', 'update_transaction', 'add_balance', 'update_balance', 'add_transfer', 'update_transfer'].includes(kind)) {
    const issue = amountIssue(message);
    if (issue) throw new Error(issue);
  }
}
