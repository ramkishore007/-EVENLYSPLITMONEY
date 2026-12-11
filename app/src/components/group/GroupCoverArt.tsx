import type { ReactElement } from 'react';

/**
 * Default background for a group that has no cover photo yet: a small illustration that matches
 * the group type (Trip, Home, Dining, Office, Other). Pure SVG, so it is sharp at any size, works
 * offline and in the native app, and adds nothing to download.
 */
export default function GroupCoverArt({ type, className = '' }: { type?: string; className?: string }) {
  const Scene = SCENES[type || 'Other'] || SCENES.Other;
  return (
    <svg viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <Scene />
    </svg>
  );
}

const Trip = () => (
  <>
    <defs>
      <linearGradient id="tripSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#F6C177" />
        <stop offset="0.55" stopColor="#F4A261" />
        <stop offset="1" stopColor="#E76F51" />
      </linearGradient>
      <linearGradient id="tripSea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#2A9D8F" />
        <stop offset="1" stopColor="#1D4E6B" />
      </linearGradient>
    </defs>
    <rect width="400" height="160" fill="url(#tripSky)" />
    <circle cx="290" cy="92" r="30" fill="#FFE8B0" opacity="0.95" />
    <path d="M40 40 q8 -6 16 0 q8 -6 16 0" stroke="#7A3E2B" strokeWidth="2" fill="none" opacity="0.5" />
    <path d="M90 28 q6 -5 12 0 q6 -5 12 0" stroke="#7A3E2B" strokeWidth="2" fill="none" opacity="0.4" />
    <rect y="100" width="400" height="60" fill="url(#tripSea)" />
    <path d="M0 112 q25 -6 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0" stroke="#8ED6CB" strokeWidth="2" fill="none" opacity="0.6" />
    <path d="M0 128 q25 -6 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0" stroke="#8ED6CB" strokeWidth="1.5" fill="none" opacity="0.4" />
    <path d="M230 104 h34 l-6 7 h-22 z" fill="#3B2A22" />
    <path d="M246 104 v-18 l12 16 z" fill="#FFF4E0" />
    <path d="M0 160 v-22 q60 -10 130 4 q40 8 70 18 z" fill="#E9C46A" />
    <path d="M62 146 q-4 -40 8 -78" stroke="#4A2F23" strokeWidth="5" fill="none" strokeLinecap="round" />
    <path d="M70 68 q-26 -6 -42 10 q22 -14 42 -6 z M70 68 q-6 -24 -30 -30 q22 14 30 30 z M70 68 q14 -22 40 -20 q-26 6 -40 20 z M70 68 q26 2 36 22 q-16 -16 -36 -18 z M70 68 q-22 10 -26 34 q10 -22 26 -30 z" fill="#2D5A3D" />
  </>
);

const Home = () => (
  <>
    <defs>
      <linearGradient id="homeSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1C325E" />
        <stop offset="1" stopColor="#5B6FA3" />
      </linearGradient>
    </defs>
    <rect width="400" height="160" fill="url(#homeSky)" />
    {[[40, 22], [120, 40], [210, 18], [330, 30], [370, 60], [80, 64]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" fill="#DCE6FF" />)}
    <circle cx="320" cy="44" r="16" fill="#F2EFE9" />
    <circle cx="327" cy="40" r="14" fill="#2A3F70" />
    <path d="M0 160 v-30 q100 -14 200 0 t200 0 v30 z" fill="#2B3A5C" />
    {[
      { x: 40, w: 70, h: 58, roof: '#B5523B', wall: '#F2EFE9' },
      { x: 125, w: 90, h: 76, roof: '#612922', wall: '#EAE6DF' },
      { x: 230, w: 66, h: 52, roof: '#B5523B', wall: '#F8F7F4' },
      { x: 310, w: 80, h: 64, roof: '#7D3F37', wall: '#EAE6DF' },
    ].map((b) => {
      const top = 160 - b.h;
      return (
        <g key={b.x}>
          <rect x={b.x} y={top} width={b.w} height={b.h} fill={b.wall} />
          <path d={`M${b.x - 6} ${top} L${b.x + b.w / 2} ${top - 26} L${b.x + b.w + 6} ${top} z`} fill={b.roof} />
          <rect x={b.x + 10} y={top + 12} width="14" height="14" fill="#F6C177" />
          <rect x={b.x + b.w - 24} y={top + 12} width="14" height="14" fill="#F6C177" />
          <rect x={b.x + b.w / 2 - 8} y={160 - 24} width="16" height="24" fill="#122346" />
        </g>
      );
    })}
  </>
);

const Dining = () => (
  <>
    <rect width="400" height="160" fill="#7D3F37" />
    <path d="M0 18 q100 30 200 0 t200 0" stroke="#3B2A22" strokeWidth="1.5" fill="none" />
    {Array.from({ length: 13 }, (_, i) => {
      const x = 15 + i * 31;
      const y = 18 + 15 * Math.sin((i / 12) * Math.PI * 2) * (i % 2 ? 1 : 0.6);
      return <circle key={x} cx={x} cy={y + 10} r="4" fill={['#F6C177', '#FFE8B0', '#F4A261'][i % 3]} />;
    })}
    <rect y="104" width="400" height="56" fill="#4A2F23" />
    <ellipse cx="120" cy="112" rx="58" ry="14" fill="#F8F7F4" />
    <ellipse cx="120" cy="110" rx="40" ry="9" fill="#E9C46A" />
    <ellipse cx="270" cy="114" rx="50" ry="12" fill="#F8F7F4" />
    <ellipse cx="270" cy="112" rx="32" ry="7" fill="#2A9D8F" />
    <path d="M200 72 h18 q0 22 -9 26 q-9 -4 -9 -26 z" fill="#FFDAD6" opacity="0.9" />
    <path d="M209 98 v14 M201 114 h16" stroke="#F8F7F4" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M345 70 h16 q0 20 -8 24 q-8 -4 -8 -24 z" fill="#F6C177" opacity="0.9" />
    <path d="M353 94 v16 M346 112 h14" stroke="#F8F7F4" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M44 92 v28 M38 92 v10 q6 4 12 0 v-10" stroke="#EAE6DF" strokeWidth="2.5" fill="none" strokeLinecap="round" />
  </>
);

const Office = () => (
  <>
    <defs>
      <linearGradient id="officeSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#9EC5E8" />
        <stop offset="1" stopColor="#DCE6FF" />
      </linearGradient>
    </defs>
    <rect width="400" height="160" fill="url(#officeSky)" />
    <ellipse cx="80" cy="34" rx="30" ry="9" fill="#FFFFFF" opacity="0.8" />
    <ellipse cx="300" cy="24" rx="40" ry="10" fill="#FFFFFF" opacity="0.7" />
    {[
      { x: 10, w: 50, h: 80, c: '#4A5568' },
      { x: 65, w: 60, h: 120, c: '#1C325E' },
      { x: 130, w: 45, h: 92, c: '#5B6FA3' },
      { x: 180, w: 70, h: 136, c: '#122346' },
      { x: 255, w: 50, h: 100, c: '#4A5568' },
      { x: 310, w: 80, h: 116, c: '#1C325E' },
    ].map((b) => (
      <g key={b.x}>
        <rect x={b.x} y={160 - b.h} width={b.w} height={b.h} fill={b.c} />
        {Array.from({ length: Math.floor((b.h - 14) / 14) }, (_, r) =>
          Array.from({ length: Math.floor((b.w - 8) / 12) }, (_, col) => (
            <rect key={`${r}-${col}`} x={b.x + 6 + col * 12} y={160 - b.h + 8 + r * 14} width="6" height="7" fill={(r + col + b.x) % 4 === 0 ? '#F6C177' : '#DCE6FF'} opacity="0.75" />
          )))}
      </g>
    ))}
  </>
);

const Other = () => (
  <>
    <defs>
      <linearGradient id="otherBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#2A9D8F" />
        <stop offset="1" stopColor="#122346" />
      </linearGradient>
    </defs>
    <rect width="400" height="160" fill="url(#otherBg)" />
    <circle cx="330" cy="30" r="60" fill="#F6C177" opacity="0.25" />
    <circle cx="60" cy="140" r="70" fill="#E76F51" opacity="0.25" />
    <circle cx="210" cy="80" r="34" fill="#FFFFFF" opacity="0.08" />
    {[[120, 40, '#F6C177'], [260, 110, '#FFDAD6'], [170, 130, '#8ED6CB'], [350, 120, '#F6C177'], [40, 50, '#8ED6CB']].map(([x, y, c]) => (
      <rect key={`${x}${y}`} x={x as number} y={y as number} width="10" height="10" rx="2" fill={c as string} transform={`rotate(25 ${x} ${y})`} opacity="0.9" />
    ))}
  </>
);

const SCENES: Record<string, () => ReactElement> = { Trip, Home, Dining, Office, Other };
