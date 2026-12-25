/**
 * 依据身高 + 胸/腰/臀数据生成的自适应形体图。
 * 宽度按真实围度等比映射，曲线为风格化剪影。
 */
export function BodyFigureFallback({
  height,
  bust,
  waist,
  hip,
}: {
  height: number;
  bust: number;
  waist: number;
  hip: number;
}) {
  const cx = 150;
  const ws = 1.05;
  const b = Math.max(20, bust * ws) / 2;
  const w = Math.max(16, waist * ws) / 2;
  const h = Math.max(22, hip * ws) / 2;
  const sh = Math.max(b * 1.04, w * 1.22);

  const down = (x1: number, y1: number, x2: number, y2: number) => {
    const dy = y2 - y1;
    return `C ${x1} ${y1 + dy * 0.5}, ${x2} ${y2 - dy * 0.5}, ${x2} ${y2}`;
  };
  const up = (x1: number, y1: number, x2: number, y2: number) => {
    const dy = y2 - y1;
    return `C ${x1} ${y1 + dy * 0.5}, ${x2} ${y2 - dy * 0.5}, ${x2} ${y2}`;
  };

  const leftAnchors = [
    { y: 94, x: sh },
    { y: 128, x: b },
    { y: 178, x: w },
    { y: 222, x: h },
    { y: 250, x: h * 0.72 },
    { y: 258, x: h * 0.08 },
  ];

  let torso = `M ${cx - sh} 94`;
  for (let i = 1; i < leftAnchors.length; i++) {
    torso += ` ${down(cx - leftAnchors[i - 1].x, leftAnchors[i - 1].y, cx - leftAnchors[i].x, leftAnchors[i].y)}`;
  }
  for (let i = leftAnchors.length - 2; i >= 0; i--) {
    torso += ` ${up(cx + leftAnchors[i + 1].x, leftAnchors[i + 1].y, cx + leftAnchors[i].x, leftAnchors[i].y)}`;
  }
  torso += ' Z';

  const legOuter = cx - h * 0.72;
  const legInner = cx - h * 0.12;
  const leg = `M ${legOuter} 246
    C ${legOuter - 5} 276, ${legOuter + 3} 300, ${cx - h * 0.55} 322
    C ${cx - h * 0.47} 350, ${cx - h * 0.44} 370, ${cx - 27} 390
    L ${cx - 7} 390
    C ${cx - 8} 362, ${legInner - 2} 322, ${legInner} 282
    L ${legInner + 4} 250 Z`;

  const arm = `M ${cx - sh + 4} 98
    C ${cx - sh - 11} 112, ${cx - sh - 18} 140, ${cx - sh - 15} 172
    C ${cx - sh - 14} 186, ${cx - sh - 8} 191, ${cx - sh - 5} 187
    C ${cx - sh - 7} 162, ${cx - sh - 3} 132, ${cx - sh + 3} 116 Z`;

  const guide = (y: number, half: number, label: string, value: number) => (
    <g key={label}>
      <line x1={cx - half - 12} x2={246} y1={y} y2={y} stroke="rgba(30, 57, 50,0.2)" strokeDasharray="2 4" />
      <circle cx={cx - half - 12} cy={y} r="1.8" fill="rgba(30, 57, 50,0.45)" />
      <text x={249} y={y - 3} fontSize="10" fill="rgba(0, 0, 0, 0.58)" letterSpacing="0.05em">
        {label}
      </text>
      <text x={249} y={y + 11} fontSize="12.5" fill="#1e3932" fontWeight="650">
        {value}
        <tspan fontSize="9" fill="rgba(0, 0, 0, 0.58)" fontWeight="500"> cm</tspan>
      </text>
    </g>
  );

  return (
    <svg viewBox="0 0 300 424" style={{ width: '100%', maxHeight: 400, display: 'block' }} role="img" aria-label="形体示意图">
      <defs>
        <linearGradient id="bodyGrad" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#2f7d6c" stopOpacity="0.62" />
          <stop offset="52%" stopColor="#006241" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#00754a" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id="bodyLine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1e3932" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#1e3932" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      <ellipse cx={cx} cy={412} rx="78" ry="7" fill="rgba(30, 57, 50,0.07)" />

      <ellipse cx={cx} cy="44" rx="20.5" ry="25" fill="url(#bodyGrad)" stroke="url(#bodyLine)" strokeWidth="1" />
      <path
        d={`M ${cx - 9} 68 L ${cx - 10} 82 Q ${cx} 88 ${cx + 10} 82 L ${cx + 9} 68`}
        fill="url(#bodyGrad)"
        stroke="url(#bodyLine)"
        strokeWidth="1"
      />

      <path d={torso} fill="url(#bodyGrad)" stroke="url(#bodyLine)" strokeWidth="1.1" strokeLinejoin="round" />

      <g fill="url(#bodyGrad)" stroke="url(#bodyLine)" strokeWidth="1">
        <path d={arm} />
        <path d={leg} />
        <path d={`M ${cx - 27} 390 q -7 9 -2 13 h 20 q 3 -6 -2 -13 z`} />
      </g>
      <g transform="translate(300,0) scale(-1,1)" fill="url(#bodyGrad)" stroke="url(#bodyLine)" strokeWidth="1">
        <path d={arm} />
        <path d={leg} />
        <path d={`M ${cx - 27} 390 q -7 9 -2 13 h 20 q 3 -6 -2 -13 z`} />
      </g>

      <path
        d={`M ${cx - w - 3} 178 Q ${cx} 186 ${cx + w + 3} 178`}
        fill="none"
        stroke="rgba(176,138,82,0.55)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {guide(128, b, '胸围', bust)}
      {guide(178, w, '腰围', waist)}
      {guide(222, h, '臀围', hip)}

      <text x={cx} y={20} textAnchor="middle" fontSize="10" fill="#a8adb2" letterSpacing="0.14em">
        BODY PROFILE · {height} CM
      </text>
      <text x={cx} y={418} textAnchor="middle" fontSize="9.5" fill="#a8adb2" letterSpacing="0.09em">
        BUST / WAIST / HIP
      </text>
    </svg>
  );
}
