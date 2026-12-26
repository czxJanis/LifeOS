export interface Account {
  id: string;
  name: string;
  bucket: 'savings' | 'daily';
  openingBalance: number;
  target: number;
  note: string;
  balance: number;
  latestDate: string;
  hasSnapshot: boolean;
  progress: number;
}

export interface BalanceSnapshot {
  id: string;
  accountId: string;
  date: string;
  balance: number;
  note: string;
  source?: string;
  createdAt?: string;
}

export interface Transfer {
  id: string;
  date: string;
  amount: number;
  note: string;
  source?: string;
  createdAt?: string;
}

export interface MonthLedger {
  month: string;
  label: string;
  accountId: string;
  transfers: number;
  transferCount: number;
  spent: number | null;
  rawSpent: number | null;
  hasData: boolean;
  estimated: boolean;
  baselineDate: string;
  baselineBalance: number | null;
  baselineEstimated: boolean;
  endDate: string;
  endBalance: number | null;
  endEstimated: boolean;
}

export interface Transaction {
  id: string;
  date: string;
  type: 'income' | 'expense' | 'transfer';
  amount: number;
  category: string;
  accountId: string;
  targetAccountId?: string;
  note: string;
  source?: string;
  /** 预支：仅支出可用，跨月后自动确认为正常支出 */
  advance?: boolean;
  /** 发生时间：开启逐月自动计费时的起始日期 */
  occurrenceDate?: string;
  /** 是否逐月自动计费 */
  autoBilling?: boolean;
  /** 由哪条主记录衍生而来（自动计费生成的记录） */
  generatedFrom?: string;
  createdAt?: string;
}

export interface FinanceOverview {
  accounts: Account[];
  totals: {
    assets: number;
    longTerm: number;
    dailyBalance: number;
    dailySpent: number | null;
    dailySpentEstimated: boolean;
    transfersThisMonth: number;
  };
  month: string;
  current: MonthLedger;
  series: MonthLedger[];
  balanceSeries: {
    accountId: string;
    name: string;
    bucket: 'savings' | 'daily';
    points: { date: string; balance: number; note: string }[];
  }[];
  transfers: Transfer[];
  budget: {
    daily: number;
    dailySpent: number | null;
    dailyPct: number | null;
    dailyRemaining: number | null;
    /** 日常消费账户最新余额 */
    dailyBalance: number;
    dailyBalanceDate: string;
    hasDailyBalance: boolean;
    baselineDate: string;
    endDate: string;
    estimated: boolean;
    hasDailyData: boolean;
    rent: number;
  };
  rules: string;
  principles: string;
  transactions?: Transaction[];
}

export type InsuranceKind = 'pension' | 'medical' | 'unemployment' | 'injury' | 'maternity' | 'housing';

export interface InsuranceRecord {
  id: string;
  kind: InsuranceKind;
  month: string;
  status: InsuranceStatus;
  region: string;
  base: number;
  personalRatio: number;
  companyRatio: number;
  personal: number;
  company: number;
  total?: number;
  note: string;
  /** 发生时间：开启逐月自动计费时的起始日期 */
  startDate?: string;
  /** 是否逐月自动计费 */
  autoBilling?: boolean;
  /** 由哪条主记录衍生而来（自动计费生成的记录） */
  generatedFrom?: string;
  createdAt?: string;
  source?: string;
}

/** 社保公积金支出：独立记录，不进入日常账目 */
export interface InsuranceExpense {
  id: string;
  date: string;
  kind: string;
  label?: string;
  amount: number;
  note?: string;
  createdAt?: string;
}

export type InsuranceStatus = 'normal' | 'pending' | 'transferable' | 'surplus' | 'frozen' | 'other';

export interface InsuranceStatusMeta {
  key: InsuranceStatus;
  label: string;
}

export interface InsuranceKindMeta {
  key: InsuranceKind;
  label: string;
  short: string;
  personalRatio: number;
  companyRatio: number;
  regionAware?: boolean;
}

export interface InsuranceOverview {
  records: InsuranceRecord[];
  expenses: InsuranceExpense[];
  kinds: InsuranceKindMeta[];
  statuses: InsuranceStatusMeta[];
  months: { month: string; label: string; personal: number; company: number; total: number; count: number }[];
  byKind: { key: InsuranceKind; label: string; short: string; personal: number; company: number; total: number; months: number }[];
  stats: {
    recordCount: number;
    normalCount: number;
    untrackedCount: number;
    monthCount: number;
    personalTotal: number;
    companyTotal: number;
    total: number;
    avgMonthlyTotal: number;
    housingTotal: number;
    housingRegions: string[];
    expenseCount: number;
    expenseTotal: number;
    latestMonth: string;
    latest: { month: string; personal: number; company: number; total: number } | null;
    latestHousing: InsuranceRecord | null;
  };
}

export interface BodyProfile {
  name: string;
  age: number | null;
  birthday?: string;
  gender: string;
  height: number;
  weight: number;
  bust: number;
  waist: number;
  hip: number;
}

export interface BodyMetric {
  id: string;
  date: string;
  weight: number;
  bust: number;
  waist: number;
  hip: number;
  note: string;
}

export interface BodyModelInfo {
  custom: boolean;
  version: string | null;
  format: string | null;
  name: string;
}

export interface BodySummary {
  profile: BodyProfile;
  models: { male: BodyModelInfo };
  latest: {
    weight: number;
    bust: number;
    waist: number;
    hip: number;
    height: number;
    bmi: number;
    whr: number;
    date: string;
  };
  metrics: BodyMetric[];
  trend: { date: string; weight: number; bust: number; waist: number; hip: number }[];
  shape: { key: string; label: string; detail: string; snapshot: unknown };
  whrLine: number;
  axes: { key: string; label: string; actual: number; ideal: number; score: number }[];
  overallScore: number;
  idealWeight: { min: number; max: number };
  evaluation: string;
  changes: { weight: number; waist: number; count: number };
}

export interface Exercise {
  id: string;
  part: string;
  name: string;
  weight: number;
  unit: string;
  level: string;
  note: string;
  defaultSets?: number;
  defaultReps?: number;
  evaluate: {
    ratio: number;
    target: number;
    progress: number;
    assistance: boolean;
    coef: string;
  };
}

export interface Workout {
  id: string;
  date: string;
  part: string;
  exercise: string;
  weight: number;
  unit: string;
  reps: number;
  sets: number;
  note: string;
}

export interface FitnessOverview {
  exercises: Exercise[];
  workouts: Workout[];
  parts: string[];
  /** 统一默认打卡组次 */
  defaults: { sets: number; reps: number };
  /** 每周训练目标（天），用于节律环达标判定 */
  weeklyGoal: number;
  weekly: { week: string; sessions: number; volume: number; parts: string[] }[];
  recentDays: { date: string; part: string; exercises: number; volume: number }[];
  heat: { date: string; count: number }[];
  stats: {
    totalSessions: number;
    thisWeek: number;
    avgPerWeek: number;
    streak: number;
    totalVolume: number;
    lastDate: string | null;
  };
}

/* ---------------- 健康 ---------------- */
export type HealthMetricType = 'bloodPressure' | 'heartRate' | 'bloodSugar' | 'temperature' | 'oxygen' | 'uricAcid' | 'cholesterol';

export interface HealthEpisode {
  id: string;
  name: string;
  type: string;
  startDate: string;
  endDate: string;
  severity: '轻' | '中' | '重';
  symptoms: string[];
  medication: string;
  hospital: string;
  cost: number;
  note: string;
  status: 'active' | 'recovered';
  days: number;
  createdAt?: string;
}

export interface HealthMetric {
  id: string;
  type: HealthMetricType;
  date: string;
  value: number;
  value2?: number;
  note: string;
  label: string;
  unit: string;
  status: 'normal' | 'high' | 'low';
  createdAt?: string;
}

export interface HealthLatest {
  id: string;
  type: HealthMetricType;
  date: string;
  value: number;
  value2?: number;
  label: string;
  unit: string;
  status: 'normal' | 'high' | 'low';
}

export interface HealthSummary {
  episodes: HealthEpisode[];
  metrics: HealthMetric[];
  checkups: HealthCheckup[];
  periods: HealthPeriod[];
  latest: Partial<Record<HealthMetricType, HealthLatest>>;
  stats: {
    activeCount: number;
    episodeCount: number;
    sickDaysThisYear: number;
    lastEpisode: { name: string; date: string } | null;
    anomalyCount: number;
    checkupCount: number;
    lastCheckup: { type: string; date: string } | null;
    nextCheckup: HealthCheckup | null;
  };
  trends: Record<HealthMetricType, { date: string; value: number; value2?: number }[]>;
  periodStats: PeriodStats;
  /** 性别为男时为 false，健康页据此隐藏经期记录 */
  periodsVisible: boolean;
}

/* ---------------- 健康 - 检查记录 ---------------- */
export interface HealthCheckup {
  id: string;
  type: string;
  date: string;
  hospital: string;
  items: string[];
  abnormal: string;
  cost: number;
  note: string;
  nextDate: string;
  createdAt?: string;
}

/* ---------------- 健康 - 经期记录 ---------------- */
export type PeriodFlow = '少' | '中' | '多';
export type PeriodPain = '无' | '轻' | '中' | '重';

export interface HealthPeriod {
  id: string;
  startDate: string;
  endDate: string;
  flow: PeriodFlow;
  pain: PeriodPain;
  symptoms: string[];
  note: string;
  status: 'active' | 'finished';
  days: number;
  createdAt?: string;
}

export interface PeriodStats {
  count: number;
  last: HealthPeriod | null;
  avgCycle: number | null;
  avgDuration: number | null;
  active: HealthPeriod | null;
}

export interface Hobby {
  id: string;
  name: string;
  category: string;
  status: string;
  startedAt: string;
  note: string;
  avatarFile?: string | null;
  totalMinutes: number;
  sessions: number;
  outputCount: number;
  spend: number;
  lastAt: string | null;
  recentOutputs: HobbyLog[];
}

export interface HobbyLog {
  id: string;
  hobbyId: string;
  date: string;
  minutes: number;
  cost?: number;
  transactionId?: string | null;
  output: string;
  note: string;
}

export interface HobbiesOverview {
  hobbies: Hobby[];
  logs: HobbyLog[];
  weekly: { week: string; minutes: number; outputs: number }[];
  stats: {
    totalMinutes: number;
    totalHours: number;
    outputCount: number;
    activeDays: number;
    hobbySpend: number;
    avgSession: number;
  };
  recentOutputs: HobbyLog[];
}

export interface ChatAction {
  type: string;
  summary: string;
  entity: string;
  label?: string;
  id?: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  at: string;
  actions?: ChatAction[];
  provider?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  count: number;
  lastAt: string;
  preview: string;
}

export interface Memory {
  id: string;
  text: string;
  at: string;
}

/* ---------------- 日记 ---------------- */
export interface Diary {
  id: string;
  title: string;
  date: string;
  content: string;
  tags: string[];
  mood: string;
  source: string;
  createdAt?: string;
}

export interface DiaryOverview {
  diaries: Diary[];
  tags: { tag: string; count: number }[];
  years: { year: string; count: number }[];
  presets: string[];
  stats: {
    count: number;
    totalChars: number;
    avgChars: number;
    longest: number;
    activeDays: number;
    tagCount: number;
    firstDate: string | null;
    lastDate: string | null;
  };
}

/* ---------------- 关系图谱 ---------------- */
export interface Person {
  id: string;
  name: string;
  type: 'person' | 'pet';
  relation?: string;
  birthday: string;
  closeness: number;
  note: string;
  createdAt?: string;
  daysToBirthday?: number | null;
  turningAge?: number | null;
  birthdayDisplay?: string;
  upcomingBirthday?: string | null;
  isLunarBirthday?: boolean;
}

export interface Relation {
  id: string;
  fromId: string;
  toId: string;
  label: string;
  note: string;
  createdAt?: string;
}

export interface Milestone {
  id: string;
  personId: string;
  title: string;
  date: string;
  category: string;
  note: string;
  createdAt?: string;
}

export interface Mood {
  id: string;
  personId: string;
  mood: string;
  date: string;
  intensity: number;
  trigger: string;
  note: string;
  createdAt?: string;
}

export interface MoodTypeMeta {
  key: string;
  label: string;
  tone: string;
}

export interface MeProfile {
  id: 'me';
  name: string;
  age: number | null;
  avatarFile?: string | null;
}

export interface RelationshipsOverview {
  me: MeProfile;
  persons: Person[];
  relations: Relation[];
  milestones: Milestone[];
  moods: Mood[];
  relationLabels: string[];
  personRelations: string[];
  milestoneCategories: string[];
  moodTypes: MoodTypeMeta[];
  upcoming: Person[];
  stats: {
    personCount: number;
    petCount: number;
    relationCount: number;
    birthdaySoon: number;
    avgCloseness: number;
    milestoneCount: number;
    moodCount: number;
  };
}

/* ---------------- 密码 & 续费 ---------------- */
export interface VaultAccount {
  id: string;
  app: string;
  account: string;
  password: string;
  binding: string;
  payPassword: string;
  kind: 'app' | 'bank';
  note: string;
  cards: StoredFile[];
  createdAt?: string;
}

export interface Subscription {
  id: string;
  provider: string;
  service: string;
  account: string;
  amount: number;
  autoRenew: string;
  binding: string;
  purchaseDate: string;
  expireDate: string;
  forever: boolean;
  status: string;
  note: string;
  expire?: { key: 'forever' | 'expired' | 'unknown' | 'soon' | 'warn' | 'ok'; label: string };
  daysLeft?: number | null;
  spendThisYear?: number;
  createdAt?: string;
}

export interface VaultOverview {
  accounts: VaultAccount[];
  subscriptions: Subscription[];
  expiring: Subscription[];
  stats: {
    accountCount: number;
    bankCount: number;
    subscriptionCount: number;
    activeCount: number;
    expiringCount: number;
    expiredCount: number;
    spend: number;
    spendYear: number;
  };
}

/* ---------------- 职业 ---------------- */
export interface CareerProfile {
  name: string;
  headline: string;
  location: string;
  phone: string;
  email: string;
  birthYear: string;
  education: string;
  years: number;
  summary: string;
  avatarFile?: string | null;
  skills: string[];
  links: string[];
  resumeFile?: string | null;
  resumeName?: string | null;
  resumeAt?: string;
  updatedAt?: string;
}

export interface CareerExperience {
  id: string;
  company: string;
  role: string;
  department: string;
  period: string;
  start: string;
  end: string;
  current: boolean;
  highlights: string[];
  note: string;
  createdAt?: string;
}

export interface CareerEducation {
  id: string;
  school: string;
  major: string;
  degree: string;
  period: string;
  start: string;
  end: string;
  current: boolean;
  highlights: string[];
  createdAt?: string;
}

export interface CareerGoal {
  id: string;
  title: string;
  horizon: string;
  category: string;
  detail: string;
  progress: number;
  status: string;
  targetDate: string;
  analysis: { at: string; score: number; items: { label: string; text: string }[] } | null;
  createdAt?: string;
}

export interface CareerChallenge {
  id: string;
  goalId: string;
  date: string;
  challenge: string;
  mood: string;
  encouragement: string;
  solution: string;
  result: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CareerTimelineItem {
  id: string;
  kind: 'work' | 'education';
  title: string;
  org: string;
  department?: string;
  period: string;
  start: string;
  end: string;
  current: boolean;
  highlights: string[];
}

export interface CareerMetric {
  key: string;
  label: string;
  value: number;
  detail: string;
  tone: string;
}

export interface CareerAnalysis {
  score: number;
  rank: { min: number; level: string; label: string; en: string };
  peer: { percentile: number; label: string };
  metrics: CareerMetric[];
  radar: { label: string; score: number }[];
  directions: { key: string; label: string; text: string; tone: string }[];
}

export interface CareerOverview {
  profile: CareerProfile;
  experiences: CareerExperience[];
  education: CareerEducation[];
  goals: CareerGoal[];
  challenges: CareerChallenge[];
  timeline: CareerTimelineItem[];
  analysis: CareerAnalysis;
  horizons: string[];
  stats: {
    companies: number;
    experienceCount: number;
    milestoneCount: number;
    skillCount: number;
    goalCount: number;
    avgGoalProgress: number;
    achievedGoals: number;
    years: number;
  };
}

/* ---------------- 证件 ---------------- */
export interface StoredFile {
  file: string;
  name: string;
  mime: string;
  size: number;
  caption?: string;
}

export interface Credential {
  id: string;
  type: string;
  title: string;
  number: string;
  issuedBy: string;
  issueDate: string;
  expireDate: string;
  note: string;
  files: StoredFile[];
  createdAt?: string;
}

export interface CredentialsOverview {
  items: Credential[];
  types: { type: string; count: number }[];
  presets: string[];
  expiring: (Credential & { daysLeft: number })[];
  stats: { count: number; fileCount: number; typeCount: number; expiringCount: number; permanentCount: number };
}

/* ---------------- 读书 / 影音 ---------------- */
export interface MediaItem {
  id: string;
  kind: string;
  title: string;
  creator: string;
  year: string;
  status: string;
  rating: number;
  review: string;
  gain: string;
  finishedAt: string;
  tags: string[];
  coverFile?: string | null;
  createdAt?: string;
}

export interface MediaOverview {
  items: MediaItem[];
  kinds: { key: string; label: string }[];
  statuses: Record<string, string[]>;
  byKind: { key: string; label: string; count: number; done: number }[];
  years: { year: string; count: number; avgRating: number }[];
  stats: {
    count: number;
    doneCount: number;
    ratingCount: number;
    avgRating: number;
    thisYear: number;
    topRated: number;
    gainCount: number;
  };
}

/* ---------------- 旅行 ---------------- */
export interface Trip {
  id: string;
  title: string;
  place: string;
  region: string;
  lat: number | null;
  lng: number | null;
  geoSource?: 'manual' | 'local' | 'ai' | '';
  startDate: string;
  endDate: string;
  companions: string;
  highlights: string;
  gain: string;
  photos: StoredFile[];
  videos: StoredFile[];
  coverFile?: string | null;
  tags: string[];
  days?: number;
  cover?: string | null;
  createdAt?: string;
}

export interface TripsOverview {
  trips: Trip[];
  regions: { region: string; trips: number; days: number }[];
  mapPoints: { id: string; title: string; place: string; region: string; lat: number; lng: number; date: string; cover: string | null }[];
  stats: { count: number; places: number; countries: number; regions: number; days: number; photoCount: number; videoCount: number };
}

/* ---------------- RPG ---------------- */
export interface RpgAttribute {
  key: string;
  label: string;
  en: string;
  icon: string;
  value: number;
  detail: string;
  tone: string;
}

export interface RpgBadge {
  key: string;
  name: string;
  desc: string;
  current: number;
  target: number;
  unlocked: boolean;
  pct: number;
  tone: string;
}

export interface RpgOverview {
  attributes: RpgAttribute[];
  level: { level: number; title: string; en: string; xp: number; base: number; next: number; progress: number; nextTitle: string | null };
  badges: RpgBadge[];
  guidance: { key: string; label: string; value: number; tone: string; title: string; detail: string; prompt: string }[];
  yearReport: {
    year: string;
    attributes: { key: string; label: string; value: number; tone: string }[];
    stats: { label: string; value: number; unit: string }[];
    narrative: string[];
    highlights: { date: string; title: string; kind: string }[];
  };
  unlockedBadges: number;
  totalBadges: number;
}

export interface AIStatus {
  provider: 'ollama' | 'openai' | 'offline';
  ready: boolean;
  model: string;
  models: string[];
  ollamaOnline: boolean;
  ollamaUrl: string;
  openaiReady: boolean;
  preference: string;
  detail: string;
  hint: string;
  settings: {
    provider: string;
    ollamaUrl: string;
    ollamaModel: string;
    openaiBaseUrl: string;
    openaiModel: string;
    hasOpenaiKey: boolean;
  };
}

export interface AutostartState {
  enabled: boolean;
  stale: boolean;
  error?: string;
}

/** Shape of the aggregate endpoint; domain types remain owned by each feature. */
export interface Overview {
  profile: BodyProfile & { avatarFile?: string | null };
  finance: FinanceOverview;
  body: BodySummary;
  fitness: FitnessOverview;
  hobbies: HobbiesOverview;
  diary: { count: number; totalChars: number; latest: Diary | null; tags: string[] };
  vault: Pick<VaultOverview, 'expiring' | 'stats'>;
  career: Pick<CareerOverview, 'profile' | 'stats' | 'timeline' | 'goals'>;
  trips: Pick<TripsOverview, 'stats' | 'mapPoints'> & { latest: Trip[] };
  media: Pick<MediaOverview, 'stats' | 'items' | 'byKind'>;
  credentials: Pick<CredentialsOverview, 'stats' | 'expiring'>;
  rpg: RpgOverview;
}
