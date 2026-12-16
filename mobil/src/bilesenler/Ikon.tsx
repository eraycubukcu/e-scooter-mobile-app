// Tasarımdaki çizgi ikonlar (24×24, stroke). Hava ikonları aynı stil ile tamamlandı.

import Svg, { Circle, Path } from 'react-native-svg';

import { renk } from '../tema';

type Parca = { d?: string; daire?: [number, number, number] };
type IkonTanimi = { parcalar: Parca[]; kalinlik?: number; birlesim?: 'round' | 'miter' };

const IKONLAR = {
  harita: { parcalar: [{ d: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z' }, { d: 'M9 4v14M15 6v14' }] },
  plan: { parcalar: [{ d: 'M4 20V10M10 20V4M16 20v-7M22 20H2' }] },
  takvim: { parcalar: [{ d: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5' }, { d: 'M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01' }] },
  gorevler: { parcalar: [{ d: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2' }] },
  calisanlar: {
    parcalar: [
      { daire: [9, 8, 3.5] },
      { d: 'M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 010 7M18 14.8c1.8.7 3 2.5 3.5 5.2' },
    ],
  },
  ayarlar: {
    parcalar: [
      { daire: [12, 12, 3] },
      {
        d: 'M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
      },
    ],
  },
  // Hava
  gunes: { parcalar: [{ d: 'M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9' }, { daire: [12, 12, 3] }], kalinlik: 1.8 },
  bulut: { parcalar: [{ d: 'M7 18h10.5a4 4 0 00.4-7.98A6 6 0 006.2 9.2 4.5 4.5 0 007 18z' }], kalinlik: 1.8 },
  yagmur: {
    parcalar: [{ d: 'M7 14h10.5a4 4 0 00.4-7.98A6 6 0 006.2 5.2 4.5 4.5 0 007 14z' }, { d: 'M8 17l-1 3M12 17l-1 3M16 17l-1 3' }],
    kalinlik: 1.8,
  },
  kar: {
    parcalar: [{ d: 'M7 14h10.5a4 4 0 00.4-7.98A6 6 0 006.2 5.2 4.5 4.5 0 007 14z' }, { d: 'M8 18h.01M12 20h.01M16 18h.01M10 21h.01M14 22h.01' }],
    kalinlik: 1.8,
  },
  sis: { parcalar: [{ d: 'M4 9h16M3 13h18M5 17h14M8 5h8' }], kalinlik: 1.8 },
  // Harita ve eylemler
  hedef: { parcalar: [{ daire: [12, 12, 7] }, { d: 'M12 2v3M12 19v3M2 12h3M19 12h3' }] },
  katmanlar: { parcalar: [{ d: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5' }], birlesim: 'round' },
  arti: { parcalar: [{ d: 'M12 5v14M5 12h14' }], kalinlik: 2.2 },
  uyari: { parcalar: [{ d: 'M12 3.5L22 20H2zM12 10v4.5M12 17.5h.01' }] },
  eksi: { parcalar: [{ d: 'M5 12h14' }], kalinlik: 2.2 },
  depo: { parcalar: [{ d: 'M3 10l9-6 9 6v10H3zM8 20v-6h8v6' }] },
  kapat: { parcalar: [{ d: 'M6 6l12 12M18 6L6 18' }], kalinlik: 2.2 },
  onay: { parcalar: [{ d: 'M5 12l5 5 9-10' }], kalinlik: 2.4 },
  sag: { parcalar: [{ d: 'M9 6l6 6-6 6' }] },
  sol: { parcalar: [{ d: 'M15 6l-6 6 6 6' }], kalinlik: 2.2 },
  kamyonet: { parcalar: [{ d: 'M3 7h11v9H3zM14 10h4l3 3v3h-7' }], kalinlik: 2.4 },
  anahtar: { parcalar: [{ d: 'M14.7 6.3a4 4 0 00-5.3 5.3L3 18v3h3l6.4-6.4a4 4 0 005.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z' }] },
  bisiklet: { parcalar: [{ daire: [5.5, 17, 3.5] }, { daire: [18.5, 17, 3.5] }, { d: 'M5.5 17l4-8h7l2 8M9.5 9L12 17h-6.5M14 6h3' }] },
  simsek: { parcalar: [{ d: 'M13 2L4 14h7l-1 8 9-12h-7z' }], kalinlik: 2.4 },
  plan_gunu: { parcalar: [{ d: 'M12 3v3M12 18v3M3 12h3M18 12h3' }, { daire: [12, 12, 4] }], kalinlik: 2.4 },
  baglanti_yok: { parcalar: [{ d: 'M2 8.8a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16.1a5 5 0 017 0M12 20h.01M3 3l18 18' }] },
  yenile: { parcalar: [{ d: 'M21 12a9 9 0 11-2.6-6.4M21 4v5h-5' }] },
} satisfies Record<string, IkonTanimi>;

export type IkonAdi = keyof typeof IKONLAR;

export function Ikon({ ad, boyut = 20, renk: r = renk.metin, kalinlik }: { ad: IkonAdi; boyut?: number; renk?: string; kalinlik?: number }) {
  const t: IkonTanimi = IKONLAR[ad];
  const kal = kalinlik ?? t.kalinlik ?? 2;
  const birlesim = t.birlesim ?? 'round';
  return (
    <Svg width={boyut} height={boyut} viewBox="0 0 24 24" fill="none">
      {t.parcalar.map((p, i) =>
        p.daire ? (
          <Circle key={i} cx={p.daire[0]} cy={p.daire[1]} r={p.daire[2]} stroke={r} strokeWidth={kal} />
        ) : (
          <Path key={i} d={p.d} stroke={r} strokeWidth={kal} strokeLinecap="round" strokeLinejoin={birlesim} />
        ),
      )}
    </Svg>
  );
}

/** WMO hava kodu → ikon ve kısa açıklama */
export function havaDurumu(kod: number): { ikon: IkonAdi; metin: string } {
  if (kod === 0) return { ikon: 'gunes', metin: 'Açık' };
  if (kod <= 2) return { ikon: 'gunes', metin: 'Az bulutlu' };
  if (kod === 3) return { ikon: 'bulut', metin: 'Kapalı' };
  if (kod === 45 || kod === 48) return { ikon: 'sis', metin: 'Sisli' };
  if ((kod >= 71 && kod <= 77) || kod === 85 || kod === 86) return { ikon: 'kar', metin: 'Karlı' };
  if (kod >= 51 && kod <= 57) return { ikon: 'yagmur', metin: 'Çiseleme' };
  if (kod >= 95) return { ikon: 'yagmur', metin: 'Gök gürültülü' };
  if (kod >= 61) return { ikon: 'yagmur', metin: 'Yağmurlu' };
  return { ikon: 'bulut', metin: 'Bulutlu' };
}
