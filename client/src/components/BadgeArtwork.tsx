import { useId } from 'react';
const themes: Record<string, [string,string,string]> = {
  chronicler: ['#6443ad','#c5a6f0','#f1e8ff'], thinker: ['#5361bb','#b7c7ff','#eef2ff'], traveler: ['#d66b39','#ffb489','#fff1df'], global: ['#168d9d','#89ddd7','#e2fbf7'], polymath: ['#2872b7','#8fcaf4','#e8f4ff'], maker: ['#cf8430','#f7cd7e','#fff5df'], disciplined: ['#12846a','#86cfb1','#e4f8ec'], iron: ['#3a6b90','#9ac7df','#eaf4f8'], operator: ['#5c59b6','#c0b8f3','#eeeaff'], goal: ['#c75e60','#f8ae99','#fff0e7'], cushion: ['#b58c2f','#eccc75','#fff7db'], certified: ['#a34d8f','#e3aad4','#fbedf7'],
};
function Emblem({ kind }: { kind: string }) {
  switch(kind) {
    case 'chronicler': return <><path d="M31 36Q40 32 48 37V62Q40 57 31 61ZM65 36Q56 32 48 37V62Q56 57 65 61Z" fill="#fff8e9"/><path d="M35 41L43 42M35 46L43 47M53 42L61 41M53 47L61 46M48 37V62"/><path d="M59 29L66 32L55 51L50 53L51 47Z" fill="#f6c75e"/></>;
    case 'thinker': return <><path d="M43 31C32 26 27 39 32 44C25 52 34 62 42 58M53 31C64 26 69 39 64 44C71 52 62 62 54 58M43 31Q48 29 48 37V59M53 31Q48 29 48 37M34 38Q42 36 42 43M33 49Q41 45 43 52M62 38Q54 36 54 43M63 49Q55 45 53 52" fill="#d3ddff"/><path d="M42 62H54M44 66H52"/></>;
    case 'traveler': return <><circle cx="61" cy="33" r="7" fill="#ffe3a1" stroke="none"/><path d="M26 62L41 35L51 50L58 41L72 62Z" fill="#fff0d8"/><path d="M36 44L41 35L47 45L42 43Z" fill="#fff"/><path d="M31 65Q49 58 68 65"/></>;
    case 'global': return <><circle cx="48" cy="47" r="21" fill="#b4f1e5"/><ellipse cx="48" cy="47" rx="10" ry="21"/><path d="M27 47H69M31 36Q48 43 65 36M31 58Q48 51 65 58"/><path d="M61 24L65 20L67 26L73 27L68 31L68 37L62 34L57 37L58 30L54 26Z" fill="#ffdf8a" stroke="none"/></>;
    case 'polymath': return <><path d="M30 38L48 28L66 38L48 48Z" fill="#eef8ff"/><path d="M35 43V58Q48 67 61 58V43M66 38V56"/><circle cx="66" cy="59" r="3" fill="#ffd277"/><path d="M37 52H56M37 57H52"/></>;
    case 'maker': return <><path d="M48 27C20 27 22 65 43 66C59 68 41 54 57 53C78 55 72 28 48 27Z" fill="#fff0ca"/><circle cx="37" cy="40" r="4" fill="#dd685b" stroke="none"/><circle cx="47" cy="35" r="4" fill="#4aada0" stroke="none"/><circle cx="59" cy="39" r="4" fill="#698bc2" stroke="none"/><path d="M54 62L66 45M50 65L54 57L59 61Z" fill="#955b39"/></>;
    case 'disciplined': return <><path d="M48 27L67 34V47Q64 62 48 69Q32 62 29 47V34Z" fill="#c9efcd"/><path d="M38 46L45 53L59 38" fill="none" strokeWidth="5"/></>;
    case 'iron': return <><path d="M27 39H34V58H27ZM62 39H69V58H62ZM22 44H27V53H22ZM69 44H74V53H69ZM34 45H62V52H34Z" fill="#eaf6ff"/><path d="M48 27L43 39L50 37L46 46L57 32L50 34L53 27Z" fill="#ffdb75" stroke="none"/></>;
    case 'operator': return <><path d="M29 62V50H38V62M43 62V42H52V62M57 62V33H66V62" fill="#e9dcff"/><path d="M28 43L41 35L49 37L66 25M56 25H66V35"/><path d="M24 65H72"/></>;
    case 'goal': return <><path d="M36 29H60V44Q60 57 48 59Q36 57 36 44ZM48 59V67M38 68H58M36 34H27V41Q27 49 38 49M60 34H69V41Q69 49 58 49" fill="#ffe8aa"/><path d="M48 33L51 40L58 41L53 46L54 53L48 49L42 53L43 46L38 41L45 40Z" fill="#df7a5b" stroke="none"/></>;
    case 'cushion': return <><path d="M25 43Q48 18 71 43Z" fill="#fff2b8"/><path d="M48 24V61Q48 69 57 64M36 43Q36 31 48 25Q60 31 60 43"/><circle cx="32" cy="60" r="8" fill="#f7ca60"/><path d="M32 55V65M29 58H34M29 62H34"/></>;
    default: return <><path d="M30 28H65V62H30Z" fill="#fff2dc"/><path d="M36 36H58M36 42H52M36 48H48"/><circle cx="58" cy="56" r="9" fill="#f2c66e"/><path d="M52 62L50 74L58 70L65 74L64 62" fill="#cb7aae"/><path d="M55 56L58 59L62 53"/></>;
  }
}
export function BadgeArtwork({ badgeKey, unlocked, title }: { badgeKey: string; unlocked: boolean; title: string }) {
  const id=useId().replaceAll(':','');const [dark,light,pale]=themes[badgeKey] || themes.certified;
  return <svg className={`badge-artwork ${unlocked ? 'unlocked' : 'locked'}`} viewBox="0 0 96 112" role="img" aria-label={title + (unlocked ? '，已解锁' : '，未解锁')}>
    <defs><linearGradient id={id+'r'} x2="1" y2="1"><stop stopColor={light}/><stop offset="1" stopColor={dark}/></linearGradient><radialGradient id={id+'e'} cx=".3" cy=".2" r=".9"><stop stopColor={pale}/><stop offset="1" stopColor={light}/></radialGradient><linearGradient id={id+'g'} x2=".6" y2="1"><stop stopColor="#fff3b5"/><stop offset=".45" stopColor="#d7a545"/><stop offset=".7" stopColor="#ffe9a1"/><stop offset="1" stopColor="#ad772e"/></linearGradient></defs>
    <path d="M26 69L21 105L36 96L46 108L49 73M47 73L55 108L65 96L80 105L70 69" fill={`url(#${id}r)`} stroke={dark} strokeWidth="1.5"/>
    <path d="M31 76L29 94M64 76L70 94" stroke={light} strokeWidth="3"/>
    <circle cx="48" cy="48" r="40" fill={`url(#${id}g)`} stroke="#b78434"/>
    <circle cx="48" cy="48" r="34" fill={`url(#${id}e)`} stroke={dark} strokeWidth="1.5"/>
    <circle cx="48" cy="48" r="30" fill={dark} fillOpacity=".13" stroke="#fff8db" strokeOpacity=".6"/>
    <g fill="none" stroke={dark} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><Emblem kind={badgeKey}/></g>
    <path d="M20 49Q17 34 31 23" stroke="#fff9df" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".75"/>
    {unlocked && <path d="M77 9L79 15L85 17L79 19L77 25L75 19L69 17L75 15Z" fill="#e5b952"/>}
  </svg>;
}
