export const NAV = [
  { key: 'overview', label: '总览', en: 'OVERVIEW', num: '01', icon: 'grid' as const, group: '生活' },
  { key: 'diary', label: '日记', en: 'DIARY', num: '02', icon: 'book' as const, group: '生活' },
  { key: 'hobby', label: '爱好', en: 'HOBBY', num: '03', icon: 'palette' as const, group: '生活' },
  { key: 'body', label: '身材', en: 'BODY', num: '04', icon: 'body' as const, group: '生活' },
  { key: 'health', label: '健康', en: 'HEALTH', num: '05', icon: 'heart' as const, group: '生活' },
  { key: 'relations', label: '关系', en: 'BONDS', num: '06', icon: 'users' as const, group: '生活' },
  { key: 'finance', label: '金钱', en: 'MONEY', num: '07', icon: 'wallet' as const, group: '资产' },
  { key: 'vault', label: '密码续费', en: 'VAULT', num: '08', icon: 'lock' as const, group: '资产' },
  { key: 'credentials', label: '证件', en: 'CREDENTIALS', num: '09', icon: 'idcard' as const, group: '资产' },
  { key: 'career', label: '职业', en: 'CAREER', num: '10', icon: 'briefcase' as const, group: '成长' },
  { key: 'media', label: '书影音', en: 'MEDIA', num: '11', icon: 'film' as const, group: '成长' },
  { key: 'trips', label: '旅行', en: 'TRAVEL', num: '12', icon: 'plane' as const, group: '成长' },
  { key: 'rpg', label: '人生面板', en: 'RPG', num: '13', icon: 'gamepad' as const, group: '成长' },
  { key: 'assistant', label: 'AI 助理', en: 'ASSISTANT', num: '14', icon: 'spark' as const, group: '系统' },
 ] as const;

export const NAV_GROUPS = ['生活', '资产', '成长', '系统'];

export type Route = (typeof NAV)[number]['key'] | 'cover';
export const ROUTES: readonly string[] = ['cover', ...NAV.map(item => item.key)];

