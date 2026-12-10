// Tasarım sistemi: "Konya Mikromobilite Operasyon Uygulaması.html" referansından.
// Tüm renk, yazı ve ölçüler burada; ekranlar yalnızca buradan okur.

export const renk = {
  // Zemin ve yüzeyler
  arkaplan: '#F3F4F1',
  yuzey: '#FFFFFF',
  yuzeyIkincil: '#F3F4F1', // kart içi kutucuklar
  segmentZemin: '#EEF0EB',
  girdiZemin: '#FAFAF8',
  haritaZemin: '#E9EBE5',

  // Metin
  metin: '#14181F',
  metinIkincil: '#5B6270',
  metinUcuncul: '#3F4652',
  metinSoluk: '#9097A0',

  // Çizgiler
  kenar: '#E3E5E0',
  kenarGuclu: '#D3D6CF',
  kenarGirdi: '#C9CDC5',
  ayirici: '#EEF0EB',

  // Ana renk (koyu teal)
  ana: '#0F5F57',
  anaKoyu: '#0A4540',
  anaAcik: '#E8F2F0',
  anaKenar: '#CFE2DE',

  // Durum renkleri
  basari: '#2F9E5F',
  basariYazi: '#1F6B43',
  basariZemin: '#E7F4EE',
  hata: '#C2361F',
  hataYazi: '#8E2413',
  hataZemin: '#FDECE8',
  hataKenar: '#F2C9BF',
  hataKenarAcik: '#E4B4A8',
  bilgi: '#2563EB',
  bilgiYazi: '#1D4FC4',
  bilgiZemin: '#EAF0FD',
  bilgiKenar: '#CFDDF8',
  uyari: '#B97A00',
  uyariYazi: '#8A4B00',
  uyariZemin: '#FCEBD5',
  uyariKenar: '#F1D3A8',
  mor: '#6D4FC2',
  morYazi: '#4B3396',
  morZemin: '#F1EDFB',
  morKenar: '#DCD2F4',
  notr: '#5E636B',
  notrZemin: '#EEF0EB',

  golge: '#14181F',
};

export const font = {
  normal: 'Inter_400Regular',
  orta: 'Inter_500Medium',
  yariKalin: 'Inter_600SemiBold',
  kalin: 'Inter_700Bold',
  baslik: 'SpaceGrotesk_700Bold',
  baslikOrta: 'SpaceGrotesk_600SemiBold',
};

export const bosluk = { xxs: 2, xs: 4, s: 8, m: 10, l: 12, xl: 14, xxl: 16, xxxl: 24 };

export const kose = { kucuk: 6, rozet: 8, kutu: 10, kart: 12, bolum: 14, sayfa: 18, tam: 999 };

export const golge = {
  kart: {
    shadowColor: renk.golge,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  buton: {
    shadowColor: renk.golge,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  panel: {
    shadowColor: renk.golge,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
};

// --- Bölge kullanım tipleri -------------------------------------------------
export type TipRenkleri = { kisa: string; cizgi: string; dolgu: string; rozetZemin: string; rozetYazi: string };

const TIPLER: Record<string, TipRenkleri> = {
  'Şehir içi / mahalle': {
    kisa: 'Şehir içi', cizgi: '#2F7D4F', dolgu: 'rgba(47,125,79,0.16)', rozetZemin: '#E7F4EE', rozetYazi: '#1F6B43',
  },
  'Gezinti (park ve yurt)': {
    kisa: 'Gezinti', cizgi: '#2563EB', dolgu: 'rgba(37,99,235,0.14)', rozetZemin: '#EAF0FD', rozetYazi: '#1D4FC4',
  },
  'Kampüs / ulaşım': {
    kisa: 'Kampüs', cizgi: '#C56F05', dolgu: 'rgba(224,138,30,0.18)', rozetZemin: '#FCEBD5', rozetYazi: '#8A4B00',
  },
};

export function tipRenkleri(kullanimTipi: string, yedekRenk = renk.notr): TipRenkleri {
  return (
    TIPLER[kullanimTipi] ?? {
      kisa: kullanimTipi.split(/[\s/(]/)[0], cizgi: yedekRenk, dolgu: 'rgba(91,98,112,0.14)', rozetZemin: renk.notrZemin, rozetYazi: renk.notr,
    }
  );
}

/** Bisiklet eksiği olan bölge: kırmızı kesik kenar */
export const eksikBolge = { cizgi: renk.hata, rozetZemin: renk.hataZemin, rozetYazi: renk.hataYazi, kesik: [7, 4] };

// --- Uyarı türleri --------------------------------------------------------------
export type UyariRenkleri = { zemin: string; yazi: string; kenar: string };

export const uyariRenkleri: Record<string, UyariRenkleri> = {
  DAĞITIM: { zemin: renk.hataZemin, yazi: renk.hataYazi, kenar: renk.hataKenar },
  HAVA: { zemin: renk.bilgiZemin, yazi: renk.bilgiYazi, kenar: renk.bilgiKenar },
  YOĞUN: { zemin: renk.morZemin, yazi: renk.morYazi, kenar: renk.morKenar },
  BİLGİ: { zemin: renk.anaAcik, yazi: renk.ana, kenar: renk.anaKenar },
};

// --- Grafik -----------------------------------------------------------------------
export const grafik = { normal: renk.ana, yogun: renk.hata };

// --- Görev türleri ve çalışan durumları ---------------------------------------------
export type DurumRenkleri = { ad: string; zemin: string; yazi: string; nokta: string };

export type GorevRenkleri = { zemin: string; yazi: string; cubuk: string; ad: string; birim: string };

export const gorevRenkleri: Record<string, GorevRenkleri> = {
  TAKVİYE: { zemin: renk.anaAcik, yazi: renk.ana, cubuk: renk.ana, ad: 'Takviye', birim: 'bisiklet' },
  TOPLAMA: { zemin: renk.bilgiZemin, yazi: renk.bilgiYazi, cubuk: renk.bilgi, ad: 'Toplama', birim: 'bisiklet' },
  BAKIM: { zemin: renk.uyariZemin, yazi: renk.uyariYazi, cubuk: renk.uyari, ad: 'Bakım', birim: 'bisiklet' },
};

/** İstasyon doluluğu: boş (kırmızı), az (turuncu), dengede (yeşil), dolu (mavi) */
export const istasyonRenkleri: Record<string, DurumRenkleri> = {
  boş: { ad: 'Boş', zemin: renk.hataZemin, yazi: renk.hataYazi, nokta: renk.hata },
  az: { ad: 'Az', zemin: renk.uyariZemin, yazi: renk.uyariYazi, nokta: renk.uyari },
  dengede: { ad: 'Dengede', zemin: renk.basariZemin, yazi: renk.basariYazi, nokta: renk.basari },
  dolu: { ad: 'Dolu', zemin: renk.bilgiZemin, yazi: renk.bilgiYazi, nokta: renk.bilgi },
};

export const calisanDurumRenkleri: Record<string, DurumRenkleri> = {
  müsait: { ad: 'Müsait', zemin: renk.basariZemin, yazi: renk.basariYazi, nokta: renk.basari },
  yolda: { ad: 'Yolda', zemin: renk.anaAcik, yazi: renk.ana, nokta: renk.ana },
  görevde: { ad: 'Görevde', zemin: renk.bilgiZemin, yazi: renk.bilgiYazi, nokta: renk.bilgi },
  mola: { ad: 'Molada', zemin: renk.notrZemin, yazi: renk.metinUcuncul, nokta: renk.metinSoluk },
};

/** Çalışan avatarı: kişiye sabit renk; moladayken gri */
const AVATAR = ['#14181F', '#B07A00', '#2563EB', '#2F7D4F', '#C56F05', '#6D4FC2', '#0F5F57', '#8E2413'];
export const avatarRengi = (id: number, molada = false) => (molada ? renk.notr : AVATAR[(id - 1) % AVATAR.length]);

/** "Çalışan gözünden" telefon ekranı (koyu teal kilit ekranı) */
export const telefon = {
  ust: '#0F2321',
  zemin: '#1A302D',
  ikincilYazi: '#B9CCC8',
  bildirim: '#F4F5F2',
  eskiBildirim: '#CDD3CF',
};
