// Tüm backend çağrıları. Hatalar kullanıcıya gösterilebilir Türkçe mesajlarla ApiHatasi olarak fırlatılır.

import type {
  Bolge, Calisan, CalisanBildirimi, Gorev, GorevIstegi, HaftalikIstek, HaftalikSimulasyon, Hava, Istasyon, Olay, IstasyonDetayi, ModelBasarimi, Plan, Saglik, Senaryo, SahaDurumu,
} from './tipler';

const ZAMAN_ASIMI_MS = 6000;

export class ApiHatasi extends Error {
  constructor(
    message: string,
    public readonly tur: 'adres' | 'zaman_asimi' | 'ag' | 'http' | 'yanit',
    public readonly durumKodu?: number,
  ) {
    super(message);
    this.name = 'ApiHatasi';
  }
}

/** "192.168.1.34:8000/" → "http://192.168.1.34:8000". Geçersizse ApiHatasi. */
export function adresiDuzenle(ham: string): string {
  let adres = ham.trim().replace(/\/+$/, '');
  if (!adres) throw new ApiHatasi('API adresi boş.', 'adres');
  if (!/^https?:\/\//i.test(adres)) adres = `http://${adres}`;
  const eslesme = adres.match(/^(https?):\/\/([^/:?#\s]+)(:(\d{1,5}))?(\/[^\s]*)?$/i);
  if (!eslesme) {
    throw new ApiHatasi(`Geçersiz adres: "${ham.trim()}". Örnek: http://192.168.1.34:8000`, 'adres');
  }
  const port = eslesme[4] ? Number(eslesme[4]) : undefined;
  if (port !== undefined && (port < 1 || port > 65535)) {
    throw new ApiHatasi(`Geçersiz port: ${port}`, 'adres');
  }
  return adres;
}

/** FastAPI "detail": metin ya da doğrulama hataları listesi ([{loc, msg}, …]). */
function hataDetayi(detay: unknown, durum: number): string {
  if (typeof detay === 'string') return detay;
  if (Array.isArray(detay) && detay.length) {
    const satirlar = detay.map((h: { loc?: unknown[]; msg?: string }) => {
      const alan = (h.loc ?? []).filter((p) => p !== 'body' && p !== 'query').join('.');
      return alan ? `${alan}: ${h.msg ?? '?'}` : (h.msg ?? '?');
    });
    return `Geçersiz istek (HTTP ${durum}) — ${satirlar.join('; ')}`;
  }
  return `Sunucu hatası (HTTP ${durum})`;
}

async function istek<T>(adres: string, yol: string, secenekler: RequestInit = {}, zamanAsimiMs = ZAMAN_ASIMI_MS): Promise<T> {
  const taban = adresiDuzenle(adres);
  const denetleyici = new AbortController();
  const zamanlayici = setTimeout(() => denetleyici.abort(), zamanAsimiMs);
  let yanit: Response;
  try {
    yanit = await fetch(`${taban}${yol}`, {
      ...secenekler,
      headers: { 'Content-Type': 'application/json', ...(secenekler.headers ?? {}) },
      signal: denetleyici.signal,
    });
  } catch {
    if (denetleyici.signal.aborted) {
      throw new ApiHatasi(
        `Sunucu ${zamanAsimiMs / 1000} sn içinde yanıt vermedi. Adresi ve telefonla bilgisayarın aynı Wi-Fi'da olduğunu kontrol edin.`,
        'zaman_asimi',
      );
    }
    const port = taban.match(/:(\d+)$/)?.[1] ?? (taban.startsWith('https') ? '443' : '80');
    throw new ApiHatasi(
      `Sunucuya ulaşılamadı (${taban}). Backend'in "--host 0.0.0.0" ile çalıştığını ve güvenlik duvarının ${port} portuna izin verdiğini kontrol edin.`,
      'ag',
    );
  } finally {
    clearTimeout(zamanlayici);
  }

  let govde: unknown = null;
  const metin = await yanit.text();
  if (metin) {
    try {
      govde = JSON.parse(metin);
    } catch {
      throw new ApiHatasi(`Sunucu JSON olmayan bir yanıt döndürdü (HTTP ${yanit.status}). Doğru adres mi?`, 'yanit', yanit.status);
    }
  }
  if (!yanit.ok) {
    throw new ApiHatasi(hataDetayi((govde as { detail?: unknown } | null)?.detail, yanit.status), 'http', yanit.status);
  }
  return govde as T;
}

const tarihParam = (tarih?: string) => (tarih ? `?tarih=${encodeURIComponent(tarih)}` : '');

export const api = {
  saglik: (adres: string) => istek<Saglik>(adres, '/saglik'),
  bolgeler: (adres: string) => istek<Bolge[]>(adres, '/bolgeler'),
  basarim: (adres: string) => istek<ModelBasarimi>(adres, '/model/basarim'),
  istasyonlar: (adres: string, bolge?: number) =>
    istek<Istasyon[]>(adres, `/istasyonlar${bolge !== undefined ? `?bolge=${bolge}` : ''}`),
  hava: (adres: string, tarih?: string) => istek<Hava>(adres, `/hava${tarihParam(tarih)}`),
  plan: (adres: string, tarih?: string) => istek<Plan>(adres, `/plan${tarihParam(tarih)}`),
  senaryoAyarla: (adres: string, senaryo: Senaryo) =>
    istek<{ senaryo: Senaryo }>(adres, '/hava/senaryo', { method: 'POST', body: JSON.stringify(senaryo) }),
  // Hava tahmini ilk istekte Open-Meteo'dan çekildiği için daha uzun süre tanınır
  haftalik: (adres: string, istekGovdesi: HaftalikIstek) =>
    istek<HaftalikSimulasyon>(adres, '/simulasyon/haftalik', { method: 'POST', body: JSON.stringify(istekGovdesi) }, 20000),
  senaryoKaldir: (adres: string) => istek<{ senaryo: null }>(adres, '/hava/senaryo', { method: 'DELETE' }),

  // Bisiklet filosu ve saha ekibi
  saha: (adres: string) => istek<SahaDurumu>(adres, '/saha'),
  sahaAyarla: (adres: string, ayar: { canli?: boolean; hiz_carpani?: number; duraklat?: boolean; sifirla?: boolean; tarih?: string }) =>
    istek<SahaDurumu>(adres, '/saha', { method: 'POST', body: JSON.stringify(ayar) }),
  istasyonDetayi: (adres: string, kod: string) => istek<IstasyonDetayi>(adres, `/saha/istasyonlar/${encodeURIComponent(kod)}`),
  otomatikAyarla: (adres: string, acik: boolean) =>
    istek<SahaDurumu>(adres, '/otomatik', { method: 'POST', body: JSON.stringify({ acik }) }),
  calisanlar: (adres: string) => istek<Calisan[]>(adres, '/calisanlar'),
  bildirimler: (adres: string, calisanId: number) => istek<CalisanBildirimi[]>(adres, `/calisanlar/${calisanId}/bildirimler`),
  gorevler: (adres: string) => istek<Gorev[]>(adres, '/gorevler'),
  gorevOlustur: (adres: string, gorev: GorevIstegi) =>
    istek<Gorev>(adres, '/gorevler', { method: 'POST', body: JSON.stringify(gorev) }),
  gorevIptal: (adres: string, id: number) =>
    istek<Gorev>(adres, `/gorevler/${id}`, { method: 'PATCH', body: JSON.stringify({ durum: 'iptal' }) }),
  olaylar: (adres: string, sonra: number) => istek<Olay[]>(adres, `/olaylar?sonra=${sonra}`),
};

/** Hata nesnesinden kullanıcıya gösterilecek mesaj. */
export function hataMesaji(e: unknown): string {
  if (e instanceof ApiHatasi) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}
