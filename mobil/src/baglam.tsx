// Global durum: API adresi, bağlantı, plan ve bölge verisi, saha ekibi simülasyonu, kullanıcı tercihleri.

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { api, hataMesaji } from './api';
import { planTarihi as tarihHesapla } from './bicim';
import { bildirimIzni, IzinDurumu, olayBildir, ozetBildir } from './bildirim';
import type {
  Bolge, Calisan, Gorev, GorevFormuBaslangici, GorevIstegi, Hava, Istasyon, Olay, Plan, PlanGunu, Saglik, SahaBolgesi, SahaDurumu, Senaryo,
} from './tipler';

const ANAHTAR_ADRES = 'api_adresi';
const ANAHTAR_PLAN_GUNU = 'plan_gunu';
const ANAHTAR_BILDIRIM = 'bildirim_acik';
const SAGLIK_ARALIGI_MS = 5000;
const PLAN_ARALIGI_MS = 10 * 60 * 1000;
const SIM_ARALIGI_MS = 3000;
const OLAY_ARALIGI_MS = 3000;
const OLAY_SAKLAMA = 40;
const TEK_TEK_BILDIRIM = 3; // bir yoklamada bundan fazla olay gelirse geri kalanı özetlenir
const BILDIRILMEYEN: Olay['tur'][] = ['SİSTEM'];
const BACKEND_PORT = 8000;

export type BaglantiDurumu = 'bilinmiyor' | 'bagli' | 'yok';

type Baglam = {
  hazir: boolean; // AsyncStorage'dan ayarlar okundu mu
  apiAdresi: string;
  apiAdresiniKaydet: (adres: string) => Promise<void>;
  baglanti: BaglantiDurumu;
  saglik: Saglik | null;
  sonHata: string | null;
  yenile: () => Promise<void>;

  // Plan
  planGunu: PlanGunu;
  planGunuDegistir: (gun: PlanGunu) => Promise<void>;
  planTarihi: string;
  plan: Plan | null;
  hava: Hava | null;
  planYukleniyor: boolean;
  planHatasi: string | null;
  planYenile: () => Promise<void>;
  senaryoAyarla: (s: Senaryo | null) => Promise<void>;
  senaryoIsleniyor: boolean;

  // Harita verisi
  bolgeler: Bolge[];
  istasyonlar: Istasyon[] | null;
  istasyonlariYukle: () => Promise<void>;

  // Ekranlar arası seçim (Plan → "Haritada göster")
  seciliBolge: number | null;
  setSeciliBolge: (b: number | null) => void;
  seciliIstasyon: string | null;
  setSeciliIstasyon: (kod: string | null) => void;

  // Bisiklet filosu ve saha ekibi (3 sn'de bir yoklanır)
  sim: SahaDurumu | null;
  simBolgeleri: Map<number, SahaBolgesi>; // yalnızca plan günü filonun günüyse dolu
  calisanlar: Calisan[];
  gorevler: Gorev[];
  simHatasi: string | null;
  simYenile: () => Promise<void>;
  simAyarla: (ayar: { canli?: boolean; hiz_carpani?: number; duraklat?: boolean; sifirla?: boolean; tarih?: string }) => Promise<void>;
  otomatikAyarla: (acik: boolean) => Promise<void>;
  gorevOlustur: (istek: GorevIstegi) => Promise<Gorev>;
  gorevIptal: (id: number) => Promise<void>;

  // Yeni görev formu (her ekrandan açılabilir)
  gorevFormu: GorevFormuBaslangici | null;
  gorevFormunuAc: (baslangic?: GorevFormuBaslangici) => void;
  gorevFormunuKapat: () => void;

  // Olaylar ve bildirimler (3 sn'de bir /olaylar yoklanır)
  sonOlaylar: Olay[]; // en yenisi başta
  anlikOlay: Olay | null; // sistem bildirimi gösterilemiyorsa uygulama içi bant
  anlikEk: number; // bant açıkken gelen, ayrıca gösterilmeyen olay sayısı
  anlikOlayiKapat: () => void;
  bildirimIzni: IzinDurumu;

  // Tercihler
  bildirimAcik: boolean;
  bildirimDegistir: (acik: boolean) => Promise<void>;
};

const BaglamNesnesi = createContext<Baglam | null>(null);

/**
 * Expo Go geliştirme sunucusunun adresinden backend adresi:
 * - LAN (ör. 192.168.1.34:8081) → aynı bilgisayarda http://192.168.1.34:8000
 * - tünel (ör. abc-anonymous-8081.exp.direct, port yok) → https://…exp.direct/api (metro.config.js iletir)
 */
function varsayilanAdres(): string {
  // Web: sayfayı sunan geliştirme sunucusu /api'yi backend'e iletir (metro.config.js)
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/api`;
  const hostUri = Constants.expoConfig?.hostUri;
  if (!hostUri) return `http://localhost:${BACKEND_PORT}`;
  const [host, port] = hostUri.split('/')[0].split(':');
  if (!port) return `https://${host}/api`;
  return `http://${host}:${BACKEND_PORT}`;
}

export function BaglamSaglayici({ children }: { children: ReactNode }) {
  const [hazir, setHazir] = useState(false);
  const [apiAdresi, setApiAdresi] = useState(varsayilanAdres);
  const [baglanti, setBaglanti] = useState<BaglantiDurumu>('bilinmiyor');
  const [saglik, setSaglik] = useState<Saglik | null>(null);
  const [sonHata, setSonHata] = useState<string | null>(null);
  const [planGunu, setPlanGunu] = useState<PlanGunu>('yarin');
  const [bildirimAcik, setBildirimAcik] = useState(true);

  const [planHam, setPlan] = useState<Plan | null>(null);
  const [hava, setHava] = useState<Hava | null>(null);
  const [planYukleniyor, setPlanYukleniyor] = useState(false);
  const [planHatasi, setPlanHatasi] = useState<string | null>(null);
  const [senaryoIsleniyor, setSenaryoIsleniyor] = useState(false);
  const [bolgeler, setBolgeler] = useState<Bolge[]>([]);
  const [istasyonlar, setIstasyonlar] = useState<Istasyon[] | null>(null);
  const [seciliBolge, setSeciliBolge] = useState<number | null>(null);
  const [sim, setSim] = useState<SahaDurumu | null>(null);
  const [seciliIstasyon, setSeciliIstasyon] = useState<string | null>(null);
  const [calisanlar, setCalisanlar] = useState<Calisan[]>([]);
  const [gorevler, setGorevler] = useState<Gorev[]>([]);
  const [simHatasi, setSimHatasi] = useState<string | null>(null);
  const [gorevFormu, setGorevFormu] = useState<GorevFormuBaslangici | null>(null);
  const [sonOlaylar, setSonOlaylar] = useState<Olay[]>([]);
  const [anlikOlay, setAnlikOlay] = useState<Olay | null>(null);
  const [anlikEk, setAnlikEk] = useState(0);
  const bantAcik = useRef(false);
  const [izin, setIzin] = useState<IzinDurumu>('bilinmiyor');
  const sonOlayId = useRef<number | null>(null); // null: henüz ilk yoklama yapılmadı

  // Eski bir isteğin yanıtı, adres/tarih değiştikten sonra gelirse yok sayılsın
  const adresRef = useRef(apiAdresi);
  const planTarihiRef = useRef('');
  useEffect(() => {
    adresRef.current = apiAdresi;
  }, [apiAdresi]);

  useEffect(() => {
    (async () => {
      try {
        const kayit = Object.fromEntries(await AsyncStorage.multiGet([ANAHTAR_ADRES, ANAHTAR_PLAN_GUNU, ANAHTAR_BILDIRIM]));
        if (kayit[ANAHTAR_ADRES]) setApiAdresi(kayit[ANAHTAR_ADRES]);
        if (kayit[ANAHTAR_PLAN_GUNU] === 'bugun' || kayit[ANAHTAR_PLAN_GUNU] === 'yarin') setPlanGunu(kayit[ANAHTAR_PLAN_GUNU]);
        if (kayit[ANAHTAR_BILDIRIM] != null) setBildirimAcik(kayit[ANAHTAR_BILDIRIM] === '1');
      } catch {
        // Depolama okunamazsa varsayılanlarla devam
      } finally {
        setHazir(true);
      }
    })();
  }, []);

  // --- Sağlık yoklaması ---------------------------------------------------------
  const yenile = useCallback(async () => {
    const adres = adresRef.current;
    try {
      const s = await api.saglik(adres);
      if (adresRef.current !== adres) return;
      setSaglik(s);
      setBaglanti('bagli');
      setSonHata(null);
    } catch (e) {
      if (adresRef.current !== adres) return;
      setBaglanti('yok');
      setSonHata(hataMesaji(e));
    }
  }, []);

  useOnPlandaTekrarla(hazir, SAGLIK_ARALIGI_MS, yenile, apiAdresi);

  // --- Plan ---------------------------------------------------------------------------
  const modelHazir = baglanti === 'bagli' && !!saglik?.model_yuklendi;
  const planTarihi = tarihHesapla(planGunu);
  useEffect(() => {
    planTarihiRef.current = planTarihi;
  }, [planTarihi]);

  const planYenile = useCallback(async () => {
    const adres = adresRef.current;
    const tarih = planTarihiRef.current;
    setPlanYukleniyor(true);
    try {
      const [p, h] = await Promise.all([api.plan(adres, tarih), api.hava(adres, tarih)]);
      if (adresRef.current !== adres || planTarihiRef.current !== tarih) return;
      setPlan(p);
      setHava(h);
      setPlanHatasi(null);
    } catch (e) {
      if (adresRef.current !== adres) return;
      setPlanHatasi(hataMesaji(e));
    } finally {
      setPlanYukleniyor(false);
    }
  }, []);

  // Model hazırken, adres veya tarih değişince hemen; sonra 10 dk'da bir (yalnızca ön planda)
  useOnPlandaTekrarla(modelHazir, PLAN_ARALIGI_MS, planYenile, `${apiAdresi}|${planTarihi}`);

  const senaryoAyarla = useCallback(
    async (senaryo: Senaryo | null) => {
      setSenaryoIsleniyor(true);
      try {
        if (senaryo) await api.senaryoAyarla(adresRef.current, senaryo);
        else await api.senaryoKaldir(adresRef.current);
        await planYenile();
      } catch (e) {
        setPlanHatasi(hataMesaji(e));
      } finally {
        setSenaryoIsleniyor(false);
      }
    },
    [planYenile],
  );

  // --- Bisiklet filosu ve saha ekibi ---------------------------------------------------------
  const bitenSayisi = useRef<number | null>(null);
  const simYenile = useCallback(async () => {
    const adres = adresRef.current;
    try {
      const [d, c, g] = await Promise.all([api.saha(adres), api.calisanlar(adres), api.gorevler(adres)]);
      if (adresRef.current !== adres) return;
      // Sunucu yeniden başladıysa olay numaraları baştan başlar
      if (sonOlayId.current !== null && d.son_olay_id < sonOlayId.current) sonOlayId.current = d.son_olay_id;
      setSim(d);
      setCalisanlar(c);
      setGorevler(g);
      setSimHatasi(null);
      // Görev bitince/iptal olunca plan uyarıları (takviye ihtiyacı) güncellensin
      const biten = (d.gorev_durumlari.tamamlandı ?? 0) + (d.gorev_durumlari.iptal ?? 0);
      if (bitenSayisi.current !== null && biten !== bitenSayisi.current) planYenile();
      bitenSayisi.current = biten;
    } catch (e) {
      if (adresRef.current !== adres) return;
      setSimHatasi(hataMesaji(e));
    }
  }, [planYenile]);

  useOnPlandaTekrarla(modelHazir, SIM_ARALIGI_MS, simYenile, apiAdresi);

  const simAyarla = useCallback(
    async (ayar: { canli?: boolean; hiz_carpani?: number; duraklat?: boolean; sifirla?: boolean; tarih?: string }) => {
      const d = await api.sahaAyarla(adresRef.current, ayar);
      setSim(d);
      await simYenile();
      if (ayar.sifirla || ayar.canli) await planYenile();
    },
    [simYenile, planYenile],
  );

  const otomatikAyarla = useCallback(
    async (acik: boolean) => {
      setSim(await api.otomatikAyarla(adresRef.current, acik));
      await simYenile();
    },
    [simYenile],
  );

  const gorevOlustur = useCallback(
    async (istek: GorevIstegi) => {
      const g = await api.gorevOlustur(adresRef.current, istek);
      await simYenile();
      return g;
    },
    [simYenile],
  );

  const gorevIptal = useCallback(
    async (id: number) => {
      await api.gorevIptal(adresRef.current, id);
      await simYenile();
    },
    [simYenile],
  );

  const gorevFormunuAc = useCallback((b?: GorevFormuBaslangici) => setGorevFormu(b ?? {}), []);
  const gorevFormunuKapat = useCallback(() => setGorevFormu(null), []);

  // Plan günü filonun günüyse bölgelerdeki kiralanabilir bisiklet ve istasyon eksikleri plana işlenir
  const simBolgeleri = useMemo(
    () => new Map(sim && sim.tarih === planTarihi ? sim.bolgeler.map((b) => [b.bolge, b]) : []),
    [sim, planTarihi],
  );
  const plan = useMemo<Plan | null>(() => {
    if (!planHam || !simBolgeleri.size || planHam.tarih !== planTarihi) return planHam;
    return {
      ...planHam,
      bolgeler: planHam.bolgeler.map((b) => {
        const c = simBolgeleri.get(b.bolge);
        return c ? { ...b, mevcut_arac: c.mevcut_arac, eksik_arac: c.eksik_arac } : b;
      }),
    };
  }, [planHam, simBolgeleri, planTarihi]);

  // --- Olaylar → bildirim ------------------------------------------------------------------
  const bildirimAcikRef = useRef(true);
  useEffect(() => {
    bildirimAcikRef.current = bildirimAcik;
  }, [bildirimAcik]);
  const izinRef = useRef<IzinDurumu>('bilinmiyor');
  useEffect(() => {
    izinRef.current = izin;
  }, [izin]);

  const olaylariYokla = useCallback(async () => {
    const adres = adresRef.current;
    const ilk = sonOlayId.current === null;
    let yeni: Olay[];
    try {
      yeni = await api.olaylar(adres, sonOlayId.current ?? 0);
    } catch {
      return; // bağlantı bandı hatayı zaten gösteriyor
    }
    if (adresRef.current !== adres || !yeni.length) {
      if (ilk && adresRef.current === adres) sonOlayId.current = 0;
      return;
    }
    sonOlayId.current = yeni[yeni.length - 1].id;
    setSonOlaylar((eski) => [...[...yeni].reverse(), ...eski].slice(0, OLAY_SAKLAMA));
    if (ilk) return; // uygulama açılmadan önceki olaylar bildirilmez, yalnızca listede görünür

    const bildirilecek = yeni.filter((o) => !BILDIRILMEYEN.includes(o.tur));
    if (!bildirilecek.length) return;
    const sistem = bildirimAcikRef.current && izinRef.current === 'verildi';
    if (!sistem) {
      // Bant açıkken yeni olay onu değiştirmez (hızlı saatte bant yağmuru olmasın); sayısı eklenir
      if (bantAcik.current) {
        setAnlikEk((n) => n + bildirilecek.length);
        return;
      }
      bantAcik.current = true;
      setAnlikOlay(bildirilecek[bildirilecek.length - 1]);
      setAnlikEk(bildirilecek.length - 1);
      return;
    }
    try {
      const tekTek = bildirilecek.slice(-TEK_TEK_BILDIRIM);
      const kalan = bildirilecek.length - tekTek.length;
      if (kalan > 0) await ozetBildir(kalan, bildirilecek[kalan - 1]);
      for (const o of tekTek) await olayBildir(o);
    } catch {
      bantAcik.current = true;
      setAnlikOlay(bildirilecek[bildirilecek.length - 1]);
    }
  }, []);

  useOnPlandaTekrarla(modelHazir, OLAY_ARALIGI_MS, olaylariYokla, apiAdresi);
  const anlikOlayiKapat = useCallback(() => {
    bantAcik.current = false;
    setAnlikOlay(null);
    setAnlikEk(0);
  }, []);

  // İlk açılışta (bildirimler açıksa) izin istenir
  const izinIstendi = useRef(false);
  useEffect(() => {
    if (!hazir || izinIstendi.current) return;
    izinIstendi.current = true;
    bildirimIzni(bildirimAcik).then(setIzin);
  }, [hazir, bildirimAcik]);

  // --- Bölgeler ve istasyonlar (adres başına bir kez) ---------------------------------
  useEffect(() => {
    if (baglanti !== 'bagli') return;
    const adres = apiAdresi;
    api.bolgeler(adres)
      .then((b) => adresRef.current === adres && setBolgeler(b))
      .catch(() => undefined); // bağlantı bandı zaten hatayı gösteriyor
  }, [baglanti, apiAdresi]);

  const istasyonlariYukle = useCallback(async () => {
    if (istasyonlar) return;
    const adres = adresRef.current;
    const liste = await api.istasyonlar(adres);
    if (adresRef.current === adres) setIstasyonlar(liste);
  }, [istasyonlar]);

  // --- Ayar değiştiriciler -------------------------------------------------------------
  const apiAdresiniKaydet = useCallback(async (adres: string) => {
    setApiAdresi(adres);
    setBaglanti('bilinmiyor');
    setSaglik(null);
    setPlan(null);
    setHava(null);
    setBolgeler([]);
    setIstasyonlar(null);
    setSim(null);
    setCalisanlar([]);
    setGorevler([]);
    bitenSayisi.current = null;
    sonOlayId.current = null;
    setSonOlaylar([]);
    await AsyncStorage.setItem(ANAHTAR_ADRES, adres);
  }, []);

  const planGunuDegistir = useCallback(async (gun: PlanGunu) => {
    setPlanGunu(gun);
    setPlan(null);
    setHava(null);
    await AsyncStorage.setItem(ANAHTAR_PLAN_GUNU, gun);
  }, []);

  const bildirimDegistir = useCallback(async (acik: boolean) => {
    setBildirimAcik(acik);
    if (acik) setIzin(await bildirimIzni(true));
    await AsyncStorage.setItem(ANAHTAR_BILDIRIM, acik ? '1' : '0');
  }, []);

  const deger = useMemo<Baglam>(
    () => ({
      hazir, apiAdresi, apiAdresiniKaydet, baglanti, saglik, sonHata, yenile,
      planGunu, planGunuDegistir, planTarihi, plan, hava, planYukleniyor, planHatasi, planYenile, senaryoAyarla, senaryoIsleniyor,
      bolgeler, istasyonlar, istasyonlariYukle, seciliBolge, setSeciliBolge, seciliIstasyon, setSeciliIstasyon, bildirimAcik, bildirimDegistir,
      sim, simBolgeleri, calisanlar, gorevler, simHatasi, simYenile, simAyarla, otomatikAyarla, gorevOlustur, gorevIptal,
      gorevFormu, gorevFormunuAc, gorevFormunuKapat, sonOlaylar, anlikOlay, anlikEk, anlikOlayiKapat, bildirimIzni: izin,
    }),
    [
      hazir, apiAdresi, apiAdresiniKaydet, baglanti, saglik, sonHata, yenile,
      planGunu, planGunuDegistir, planTarihi, plan, hava, planYukleniyor, planHatasi, planYenile, senaryoAyarla, senaryoIsleniyor,
      bolgeler, istasyonlar, istasyonlariYukle, seciliBolge, seciliIstasyon, bildirimAcik, bildirimDegistir,
      sim, simBolgeleri, calisanlar, gorevler, simHatasi, simYenile, simAyarla, otomatikAyarla, gorevOlustur, gorevIptal,
      gorevFormu, gorevFormunuAc, gorevFormunuKapat, sonOlaylar, anlikOlay, anlikEk, anlikOlayiKapat, izin,
    ],
  );

  return <BaglamNesnesi.Provider value={deger}>{children}</BaglamNesnesi.Provider>;
}

/** Uygulama ön plandayken `fn`'i hemen ve her `ms`'de bir çalıştırır; `anahtar` değişince yeniden başlar. */
function useOnPlandaTekrarla(etkin: boolean, ms: number, fn: () => void, anahtar: unknown) {
  useEffect(() => {
    if (!etkin) return;
    let aralik: ReturnType<typeof setInterval> | null = null;
    const baslat = () => {
      if (aralik) return;
      fn();
      aralik = setInterval(fn, ms);
    };
    const durdur = () => {
      if (aralik) clearInterval(aralik);
      aralik = null;
    };
    baslat();
    const abonelik = AppState.addEventListener('change', (d) => (d === 'active' ? baslat() : durdur()));
    return () => {
      durdur();
      abonelik.remove();
    };
  }, [etkin, ms, fn, anahtar]);
}

export function useBaglam(): Baglam {
  const b = useContext(BaglamNesnesi);
  if (!b) throw new Error('useBaglam, BaglamSaglayici içinde kullanılmalı');
  return b;
}
