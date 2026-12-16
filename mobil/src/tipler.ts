// Backend yanıtlarının TypeScript karşılıkları (backend/app/main.py)

export type Varsayimlar = {
  arac_basina_gunluk_yolculuk: number;
  guvenlik_payi: number;
  hazirlik_suresi_saat: number;
  filo_bisiklet: number;
  yuva_araligi: [number, number];
  kamyonet_kapasite: number;
  ariza_olasiligi: number;
};

export type Saglik = {
  durum: 'hazır' | 'modeller eğitiliyor' | 'hata';
  model_yuklendi: boolean;
  model_hatasi: string | null;
  modeller: {
    sehir: string;
    bolge: string;
    yogun_saat: string;
    egitim_suresi_sn: number;
  } | null;
  veri_tarih_araligi: { baslangic: string; bitis: string };
  bolge_sayisi: number;
  istasyon_sayisi: number;
  varsayimlar: Varsayimlar;
};

export type Koordinat = [number, number]; // [enlem, boylam]

export type Bolge = {
  bolge: number;
  kullanim_tipi: string;
  renk: string;
  merkez: Koordinat;
  poligon: Koordinat[];
  istasyon_sayisi: number;
  ornek_istasyon: string;
  ort_mesafe_km: number;
  medyan_sure_dk: number;
  donus_orani: number;
  net_akis_orani: number;
  tepe_saat_is: number;
  tepe_saat_tatil: number;
};

export type Istasyon = {
  kod: string;
  ad: string;
  enlem: number;
  boylam: number;
  bolge: number | null;
  profil_kume: number | null;
  kiralama: number;
  gunluk_ort: number;
};

export type HavaKaynagi = 'Open-Meteo' | 'Senaryo' | 'Senaryo (iklim ortalaması)';

export type Senaryo = {
  tarih?: string | null;
  sicaklik_max: number;
  sicaklik_min?: number | null;
  yagis_baslangic?: number | null;
  yagis_bitis?: number | null;
  yagis_mm_saat?: number;
  kar?: boolean;
  ruzgar_kmh?: number;
  nem?: number;
};

export type HavaSaat = {
  saat: number;
  sicaklik: number;
  hissedilen: number;
  yagis: number;
  kar: number;
  ruzgar: number;
  nem: number;
  hava_kodu: number;
};

export type Hava = {
  tarih: string;
  kaynak: HavaKaynagi;
  senaryo: Senaryo | null;
  ozet: {
    sicaklik_min: number;
    sicaklik_max: number;
    sicaklik_ort: number;
    yagis_toplam: number;
    kar_toplam: number;
    ruzgar_max: number;
    yagisli_saatler: number[];
  };
  saatlik: HavaSaat[];
};

export type UyariTuru = 'BİLGİ' | 'YOĞUN' | 'HAVA' | 'DAĞITIM';

export type Uyari = {
  id: string;
  tur: UyariTuru;
  bolge: number | null;
  oncelik: 1 | 2 | 3;
  saat: number | null;
  mesaj: string;
};

export type BolgePlani = {
  bolge: number;
  kullanim_tipi: string;
  ornek_istasyon: string;
  merkez: Koordinat;
  renk: string;
  tahmin_kiralama: number;
  gerekli_arac: number;
  tepe_saat: number;
  tepe_saat_talep: number;
  hazir_olma_saati: number;
  toplam_km: number;
  toplam_tuketim_yuzde: number;
  gun_ici_sarj_degisimi: number;
  gun_sonu_ort_batarya: number;
  beklenen_net_akis: number;
  mevcut_arac: number | null;
  eksik_arac: number | null;
};

export type Plan = {
  tarih: string;
  gun_tipi: 'iş günü' | 'hafta sonu' | 'tatil';
  takvim: { hafta_sonu: number; tatil: number; arife: number; okul_donemi: number };
  hava_kaynagi: HavaKaynagi | string;
  varsayimlar: Varsayimlar;
  sehir: {
    toplam_tahmin: number;
    toplam_arac: number;
    yogun_saatler: number[];
    saatlik: { saat: number; tahmin: number; profil_tahmin: number; yogun_olasilik: number }[];
  };
  bolgeler: BolgePlani[];
  uyarilar: Uyari[];
};

export type PlanGunu = 'bugun' | 'yarin';

// --- Bisiklet filosu ve saha ekibi (backend/app/saha.py) -----------------------------
export type GorevTuru = 'TAKVİYE' | 'TOPLAMA' | 'BAKIM';
export type GorevDurumu = 'bekliyor' | 'atandı' | 'yolda' | 'uygulanıyor' | 'tamamlandı' | 'iptal';
export type CalisanRolu = 'dağıtım' | 'bakım';
export type CalisanDurumu = 'müsait' | 'yolda' | 'görevde' | 'mola';
export type IstasyonDurumu = 'boş' | 'az' | 'dengede' | 'dolu';

export type Gorev = {
  id: number;
  tur: GorevTuru;
  istasyon: string; // "KON 1011"
  istasyon_ad: string;
  bolge: number;
  adet: number;
  durum: GorevDurumu;
  asama: string;
  calisan_id: number | null;
  calisan_ad: string | null;
  olusturma: string; // "2026-12-09T13:01" (Türkiye saati)
  atama: string | null;
  son_saat: string;
  bitis: string | null;
  gecikiyor: boolean;
  kaynak: 'manuel' | 'otomatik';
  depo_ugragi: boolean;
  ilerleme: number; // 0–1
  kalan_km: number;
  rota_km: number;
  uygulanan: number | null;
};

export type Calisan = {
  id: number;
  ad: string;
  rol: CalisanRolu;
  konum: Koordinat;
  durum: CalisanDurumu;
  kapasite: number; // dağıtım: kamyonet; bakım: 0
  yuk: number; // kamyonetteki bisiklet
  aktif_gorev: Gorev | null;
  hedef: Koordinat | null;
  kalan_km: number | null;
  mola_bitis: string | null;
};

export type CalisanBildirimi = { id: number; zaman: string; baslik: string; mesaj: string; gorev_id: number | null };

export type OlayTuru = 'GÖREV_ATANDI' | 'GÖREV_TAMAMLANDI' | 'GÖREV_İPTAL' | 'UYARI' | 'ÇALIŞAN_MÜSAİT' | 'SİSTEM';

export type Olay = {
  id: number;
  zaman: string;
  tur: OlayTuru;
  baslik: string;
  mesaj: string;
  calisan_id: number | null;
  gorev_id: number | null;
  bolge: number | null;
  istasyon: string | null;
};

/** Canlı istasyon: kiralanabilir bisiklet, arızalı, yuva, plandan gelen hedef */
export type SahaIstasyonu = {
  kod: string;
  ad: string;
  bolge: number;
  konum: Koordinat;
  yuva: number;
  bisiklet: number;
  arizali: number;
  hedef: number;
  durum: IstasyonDurumu;
  bugun_kiralama: number;
  bugun_karsilanamayan: number;
  beklenen_kiralama: number;
};

export type IstasyonDetayi = SahaIstasyonu & {
  bisikletler: { id: string; arizali: boolean; yolculuk_sayisi: number }[];
  oneri: Record<GorevTuru, number>;
};

export type SahaBolgesi = {
  bolge: number;
  mevcut_arac: number;
  gerekli_arac: number;
  eksik_arac: number;
  hazir_olma_saati: number;
  istasyon_durumlari: Record<IstasyonDurumu, number>;
};

export type SahaDurumu = {
  tarih: string;
  saat: string;
  saat_metni: string;
  /** true: filo gerçek saatle akar; false: sunum modu (hızlı saat) */
  canli: boolean;
  hiz_carpani: number;
  duraklatildi: boolean;
  otomatik: boolean;
  depo: Koordinat;
  son_olay_id: number;
  filo: { toplam: number; istasyonda: number; yolculukta: number; arizali: number; kamyonette: number; depoda: number };
  bugun: { kiralama: number; karsilanamayan: number; saatlik: number[]; bos_istasyon: number; dolu_istasyon: number };
  calisan_durumlari: Partial<Record<CalisanDurumu, number>>;
  gorev_durumlari: Partial<Record<GorevDurumu, number>>;
  bolgeler: SahaBolgesi[];
  istasyonlar: SahaIstasyonu[];
};

export type GorevIstegi = {
  istasyon: string;
  tur: GorevTuru;
  adet: number;
  calisan_id?: number | null;
};

/** Görev formunu açarken önceden doldurulacak alanlar (bölge verilirse en ihtiyaçlı istasyonu seçilir) */
export type GorevFormuBaslangici = { istasyon?: string; bolge?: number; tur?: GorevTuru; adet?: number };

/** Geriye dönük test (backend/app/modeller.py: gecmis_test) */
export type ModelBasarimi = {
  gun: number;
  baslangic: string;
  bitis: string;
  ort_gercek: number;
  mae: number;
  ortalama_mae: number;
  iyilesme_yuzde: number;
  wape_yuzde: number;
  gunluk: { tarih: string; gercek: number; tahmin: number }[];
};

// --- Haftalık simülasyon (POST /simulasyon/haftalik) ---
export type HaftalikIstek = {
  filo: number;
  baslangic?: string;
  gun_sayisi?: number;
  guvenlik_payi?: number;
  arac_basina_gunluk_yolculuk?: number;
};

export type FiloDurumu = 'yeterli' | 'sinirda' | 'yetersiz';

export type HaftalikBolge = {
  bolge: number;
  kullanim_tipi: string;
  ornek_istasyon: string;
  tahmin_kiralama: number;
  gerekli_arac: number;
  atanan_arac: number;
  eksik_arac: number;
  kapasite: number;
  karsilanan_kiralama: number;
  kullanim_orani: number | null;
  kullanilacak_arac: number;
  tepe_saat: number;
  hazir_olma_saati: number;
};

export type HaftalikGun = {
  tarih: string;
  gun_adi: string;
  gun_tipi: string;
  hava: {
    sicaklik_min: number;
    sicaklik_max: number;
    yagis_mm: number;
    gunduz_yagisli_saat: number;
    ruzgar_ort: number;
    kar_cm: number;
    ozet: string;
    hava_kodu: number;
  };
  toplam_tahmin: number;
  gerekli_arac: number;
  atanan_arac: number;
  depoda_kalan: number;
  karsilanan_yuzde: number;
  durum: FiloDurumu;
  yogun_saatler: number[];
  bolgeler: HaftalikBolge[];
};

export type HaftalikSimulasyon = {
  filo: number;
  hava_kaynagi: string; // "Open-Meteo" | "senaryo"
  varsayimlar: { guvenlik_payi: number; arac_basina_gunluk_yolculuk: number };
  hafta: {
    toplam_tahmin: number;
    ort_karsilanan_yuzde: number;
    yetersiz_gun: number;
    en_yogun_gun: string;
    onerilen_min_filo: number;
  };
  gunler: HaftalikGun[];
};
