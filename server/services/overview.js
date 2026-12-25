import { financeOverview } from './finance.js';
import { fitnessOverview } from './fitness.js';
import { bodySummary } from './body.js';
import { exposedProfile } from './profile.js';
import { hobbiesOverview } from './hobbies.js';
import { diaryOverview } from './diary.js';
import { vaultOverview } from './vault.js';
import { careerOverview } from './career.js';
import { credentialsOverview } from './credentials.js';
import { mediaOverview } from './media.js';
import { tripsOverview } from './trips.js';
import { rpgOverview } from './rpg.js';


export function overview() {
  const diary = diaryOverview();
  const vault = vaultOverview();
  const career = careerOverview();
  const trips = tripsOverview();
  const media = mediaOverview();
  const credentials = credentialsOverview();
  const finance = financeOverview();
  const body = bodySummary();
  const fitness = fitnessOverview();
  const hobbies = hobbiesOverview();
  return {
    finance,
    body,
    fitness,
    hobbies,
    profile: exposedProfile(),
    diary: { count: diary.stats.count, totalChars: diary.stats.totalChars, latest: diary.diaries[0] || null, tags: diary.tags.slice(0, 6) },
    vault: { expiring: vault.expiring.slice(0, 6), stats: vault.stats },
    career: { profile: career.profile, stats: career.stats, timeline: career.timeline, goals: career.goals.slice(0, 4) },
    trips: { stats: trips.stats, mapPoints: trips.mapPoints, latest: trips.trips.slice(0, 3) },
    media: { stats: media.stats, items: media.items.slice(0, 4), byKind: media.byKind },
    credentials: { stats: credentials.stats, expiring: credentials.expiring },
    rpg: rpgOverview({ diary, career, hobby: hobbies, fitness, body, finance, media, trips, credentials }),
  };
}
