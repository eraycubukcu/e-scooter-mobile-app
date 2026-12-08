// Türkçe sayı, saat ve tarih biçimleri (Hermes'te Intl'e güvenmemek için elle).

import type { PlanGunu } from './tipler';

const EKSI = '−'; // U+2212, tasarımdaki eksi işareti

/** 9.234 → "9,2"; -4 → "−4" */
export function sayi(x: number, ondalik = 1): string {
  const yuvarlak = Number(x.toFixed(ondalik));
  const metin = Math.abs(yuvarlak).toFixed(ondalik).replace('.', ',');
  return yuvarlak < 0 ? `${EKSI}${metin}` : metin;
}

/** Ondalığı gereksizse atar: 29.0 → "29", 9.25 → "9,3" */
export function sayiKisa(x: number, ondalik = 1): string {
  return Number.isInteger(Number(x.toFixed(ondalik))) ? sayi(x, 0) : sayi(x, ondalik);
}

export const sicaklik = (x: number) => `${sayi(Math.round(x), 0)} °C`;
export const sicaklikSade = (x: number) => sayi(Math.round(x), 0);

export const iki = (n: number) => String(n).padStart(2, '0');
export const saat = (h: number) => `${iki(h)}:00`;

/** [7,8,9,17,18] → "07–09, 17–18" */
export function araliklar(saatler: number[]): string {
  const s = [...new Set(saatler)].sort((a, b) => a - b);
  const parca: string[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    parca.push(i === j ? iki(s[i]) : `${iki(s[i])}–${iki(s[j])}`);
    i = j + 1;
  }
  return parca.join(', ');
}

const GUN_KISA = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const GUN_UZUN = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

function isoTarih(iso: string): Date {
  const [y, a, g] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, a - 1, g));
}

/** "2026-12-09" → "Çar 9 Aralık" */
export function tarihKisa(iso: string): string {
  const t = isoTarih(iso);
  return `${GUN_KISA[t.getUTCDay()]} ${t.getUTCDate()} ${AYLAR[t.getUTCMonth()]}`;
}

/** "2026-12-09" → "Çarşamba 9 Aralık" */
export function tarihUzun(iso: string): string {
  const t = isoTarih(iso);
  return `${GUN_UZUN[t.getUTCDay()]} ${t.getUTCDate()} ${AYLAR[t.getUTCMonth()]}`;
}

/** Türkiye saatiyle (UTC+3, yaz saati yok) şu an */
export function trSimdi(): Date {
  return new Date(Date.now() + 3 * 3600 * 1000);
}

/** Bugün / yarın → "YYYY-MM-DD" (Türkiye saatiyle) */
export function planTarihi(gun: PlanGunu): string {
  const t = trSimdi();
  if (gun === 'yarin') t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export const trSaat = () => trSimdi().getUTCHours();

/** "KON 1096 - Tramvay Kampüs Giriş Durağı Yürüyüş Yolu" → "Tramvay Kampüs Giriş Durağı Yürüyüş Yolu" */
export function istasyonAdi(ad: string): string {
  return ad.replace(/^KON\s*\d+\s*-\s*/i, '');
}

/** "Ahmet Yılmaz" → "AY" */
export function basHarfler(ad: string): string {
  return ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toLocaleUpperCase('tr')).join('');
}
