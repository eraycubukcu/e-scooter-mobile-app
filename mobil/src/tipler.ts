// Backend yanıtlarının TypeScript karşılıkları (backend/app/main.py)

export type Varsayimlar = {
  arac_basina_gunluk_yolculuk: number;
  guvenlik_payi: number;
  batarya_menzil_km: number;
  sarj_esigi: number;
  sabah_batarya: number;
  hazirlik_suresi_saat: number;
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

export type UyariTuru = 'BİLGİ' | 'YOĞUN' | 'HAVA' | 'ŞARJ' | 'DAĞITIM';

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

// --- Saha ekibi simülasyonu (backend/app/simulasyon.py) ----------------------------
export type GorevTuru = 'TAKVİYE' | 'TOPLAMA' | 'ŞARJ';
export type GorevDurumu = 'bekliyor' | 'atandı' | 'yolda' | 'uygulanıyor' | 'tamamlandı' | 'iptal';
export type CalisanRolu = 'dağıtım' | 'şarj';
export type CalisanDurumu = 'müsait' | 'yolda' | 'görevde' | 'mola';

export type Gorev = {
  id: number;
  tur: GorevTuru;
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
  tahmini_bitis: string | null;
  gecikiyor: boolean;
  kaynak: 'manuel' | 'otomatik';
  ilgili_uyari_id: string | null;
  depo_ugragi: boolean;
  ilerleme: number; // 0–1
  kalan_km: number;
  uygulanan: number | null;
};

export type Calisan = {
  id: number;
  ad: string;
  rol: CalisanRolu;
  konum: Koordinat;
  durum: CalisanDurumu;
  kapasite: number;
  yuk: number;
  aktif_gorev_id: number | null;
  aktif_gorev: Gorev | null;
  hedef: Koordinat | null;
  kalan_km: number | null;
  mola_bitis: string | null;
  bildirim_sayisi: number;
};

export type CalisanBildirimi = { id: number; zaman: string; baslik: string; mesaj: string; gorev_id: number | null };

export type OlayTuru = 'GÖREV_ATANDI' | 'GÖREV_TAMAMLANDI' | 'GÖREV_İPTAL' | 'UYARI' | 'ÇALIŞAN_MÜSAİT' | 'SİMÜLASYON';

export type Olay = {
  id: number;
  zaman: string;
  tur: OlayTuru;
  baslik: string;
  mesaj: string;
  calisan_id: number | null;
  gorev_id: number | null;
  bolge: number | null;
};

export type SimBolge = {
  bolge: number;
  mevcut_arac: number;
  gerekli_arac: number;
  eksik_arac: number;
  birikim: number;
  ort_batarya: number;
  hazir_olma_saati: number;
};

export type SimDurumu = {
  tarih: string;
  saat: string;
  saat_metni: string;
  /** true: saha gerçek saatle akar; false: sunum modu (hızlı saat) */
  canli: boolean;
  hiz_carpani: number;
  duraklatildi: boolean;
  otomatik: boolean;
  depo: Koordinat;
  son_olay_id: number;
  calisan_durumlari: Partial<Record<CalisanDurumu, number>>;
  gorev_durumlari: Partial<Record<GorevDurumu, number>>;
  bolgeler: SimBolge[];
};

export type GorevIstegi = {
  bolge: number;
  tur: GorevTuru;
  adet: number;
  calisan_id?: number | null;
  ilgili_uyari_id?: string | null;
};

/** Görev formunu açarken önceden doldurulacak alanlar */
export type GorevFormuBaslangici = { bolge?: number; tur?: GorevTuru; adet?: number; uyariId?: string };
