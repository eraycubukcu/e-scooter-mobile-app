// Global durum: API adresi, bağlantı durumu, plan günü.
// Sonraki aşamalarda plan, bölgeler, çalışanlar, görevler ve olaylar da buraya eklenecek.

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api, hataMesaji } from './api';
import type { PlanGunu, Saglik } from './tipler';

const ANAHTAR_ADRES = 'api_adresi';
const ANAHTAR_PLAN_GUNU = 'plan_gunu';
const SAGLIK_ARALIGI_MS = 5000;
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
  planGunu: PlanGunu;
  planGunuDegistir: (gun: PlanGunu) => Promise<void>;
};

const BaglamNesnesi = createContext<Baglam | null>(null);

/** Expo Go geliştirme sunucusunun IP'si (ör. 192.168.1.34:8081) → aynı bilgisayarda backend. */
function varsayilanAdres(): string {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:${BACKEND_PORT}` : `http://localhost:${BACKEND_PORT}`;
}

export function BaglamSaglayici({ children }: { children: ReactNode }) {
  const [hazir, setHazir] = useState(false);
  const [apiAdresi, setApiAdresi] = useState(varsayilanAdres);
  const [baglanti, setBaglanti] = useState<BaglantiDurumu>('bilinmiyor');
  const [saglik, setSaglik] = useState<Saglik | null>(null);
  const [sonHata, setSonHata] = useState<string | null>(null);
  const [planGunu, setPlanGunu] = useState<PlanGunu>('yarin');

  // Eski bir isteğin yanıtı, adres değiştikten sonra gelirse yok sayılsın
  const adresRef = useRef(apiAdresi);
  useEffect(() => {
    adresRef.current = apiAdresi;
  }, [apiAdresi]);

  useEffect(() => {
    (async () => {
      try {
        const [adres, gun] = await AsyncStorage.multiGet([ANAHTAR_ADRES, ANAHTAR_PLAN_GUNU]);
        if (adres[1]) setApiAdresi(adres[1]);
        if (gun[1] === 'bugun' || gun[1] === 'yarin') setPlanGunu(gun[1]);
      } catch {
        // Depolama okunamazsa varsayılanlarla devam
      } finally {
        setHazir(true);
      }
    })();
  }, []);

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

  // Sağlık yoklaması: uygulama ön plandayken 5 sn'de bir
  useEffect(() => {
    if (!hazir) return;
    let aralik: ReturnType<typeof setInterval> | null = null;
    const baslat = () => {
      if (aralik) return;
      yenile();
      aralik = setInterval(yenile, SAGLIK_ARALIGI_MS);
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
  }, [hazir, apiAdresi, yenile]);

  const apiAdresiniKaydet = useCallback(async (adres: string) => {
    setApiAdresi(adres);
    setBaglanti('bilinmiyor');
    setSaglik(null);
    await AsyncStorage.setItem(ANAHTAR_ADRES, adres);
  }, []);

  const planGunuDegistir = useCallback(async (gun: PlanGunu) => {
    setPlanGunu(gun);
    await AsyncStorage.setItem(ANAHTAR_PLAN_GUNU, gun);
  }, []);

  const deger = useMemo<Baglam>(
    () => ({ hazir, apiAdresi, apiAdresiniKaydet, baglanti, saglik, sonHata, yenile, planGunu, planGunuDegistir }),
    [hazir, apiAdresi, apiAdresiniKaydet, baglanti, saglik, sonHata, yenile, planGunu, planGunuDegistir],
  );

  return <BaglamNesnesi.Provider value={deger}>{children}</BaglamNesnesi.Provider>;
}

export function useBaglam(): Baglam {
  const b = useContext(BaglamNesnesi);
  if (!b) throw new Error('useBaglam, BaglamSaglayici içinde kullanılmalı');
  return b;
}
