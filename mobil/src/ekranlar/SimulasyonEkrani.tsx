// Haftalık simülasyon: filo girilir, önümüzdeki 7 günün bölge ihtiyacı tahmin edilip filo dağıtılır.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import type { SekmeParametreleri } from '../../App';
import { api, hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { araliklar, saat, sayi, sayiKisa, sicaklikSade, tarihKisa, tarihUzun } from '../bicim';
import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { havaDurumu, Ikon } from '../bilesenler/Ikon';
import { Bolum, BosDurum, Buton, KucukKutu, Metin, Rozet, Satir, TurEtiketi, Yukleniyor } from '../bilesenler/Temel';
import { bosluk, font, kose, renk, tipRenkleri } from '../tema';
import type { FiloDurumu, HaftalikBolge, HaftalikGun, HaftalikSimulasyon } from '../tipler';

const ANAHTAR_FILO = 'haftalik_filo';
const FILO_MIN = 1;
const FILO_MAX = 1000;
const VARSAYILAN_FILO = 40;

const DURUM: Record<FiloDurumu, { ad: string; zemin: string; yazi: string; cizgi: string }> = {
  yeterli: { ad: 'Yeterli', zemin: renk.basariZemin, yazi: renk.basariYazi, cizgi: renk.basari },
  sinirda: { ad: 'Sınırda', zemin: renk.uyariZemin, yazi: renk.uyariYazi, cizgi: renk.uyari },
  yetersiz: { ad: 'Yetersiz', zemin: renk.hataZemin, yazi: renk.hataYazi, cizgi: renk.hata },
};

/** "1,25" / "1.25" → 1.25; boş ya da geçersizse undefined */
const ondalik = (metin: string) => {
  const x = Number(metin.replace(',', '.'));
  return metin.trim() && Number.isFinite(x) && x > 0 ? x : undefined;
};
const yuzde = (x: number) => `%${sayi(x, x % 1 ? 1 : 0)}`;

export function SimulasyonEkrani() {
  const { apiAdresi, saglik, setSeciliBolge, setSeciliIstasyon } = useBaglam();
  const gezinti = useNavigation<BottomTabNavigationProp<SekmeParametreleri>>();

  const [filoMetni, setFiloMetni] = useState(String(VARSAYILAN_FILO));
  const [gelismis, setGelismis] = useState(false);
  const [payMetni, setPayMetni] = useState('');
  const [yolculukMetni, setYolculukMetni] = useState('');
  const [sonuc, setSonuc] = useState<HaftalikSimulasyon | null>(null);
  const [seciliTarih, setSeciliTarih] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const istekNo = useRef(0);

  // Son girilen filo
  useEffect(() => {
    AsyncStorage.getItem(ANAHTAR_FILO).then((k) => { if (k) setFiloMetni(k); }).catch(() => {});
  }, []);

  const v = saglik?.varsayimlar;
  const filo = Math.round(Number(filoMetni));
  const filoGecerli = Number.isFinite(filo) && filo >= FILO_MIN && filo <= FILO_MAX && /^\s*\d+\s*$/.test(filoMetni);
  const pay = ondalik(payMetni);
  const yolculuk = ondalik(yolculukMetni);
  const gelismisHatali = (payMetni.trim() !== '' && (pay === undefined || pay > 5))
    || (yolculukMetni.trim() !== '' && (yolculuk === undefined || yolculuk > 50));

  const filoDegistir = (fark: number) => {
    const yeni = Math.min(FILO_MAX, Math.max(FILO_MIN, (Number.isFinite(filo) ? filo : VARSAYILAN_FILO) + fark));
    setFiloMetni(String(yeni));
  };

  const simuleEt = useCallback(async () => {
    if (!filoGecerli || gelismisHatali) return;
    const no = ++istekNo.current;
    setYukleniyor(true);
    setHata(null);
    AsyncStorage.setItem(ANAHTAR_FILO, String(filo)).catch(() => {});
    try {
      const s = await api.haftalik(apiAdresi, { filo, guvenlik_payi: pay, arac_basina_gunluk_yolculuk: yolculuk });
      if (no !== istekNo.current) return;
      setSonuc(s);
      // Seçili gün yeni sonuçta da varsa korunur, yoksa ilk gün
      setSeciliTarih((onceki) => (onceki && s.gunler.some((g) => g.tarih === onceki) ? onceki : s.gunler[0]?.tarih ?? null));
    } catch (e) {
      if (no === istekNo.current) setHata(hataMesaji(e));
    } finally {
      if (no === istekNo.current) setYukleniyor(false);
    }
  }, [apiAdresi, filo, filoGecerli, gelismisHatali, pay, yolculuk]);

  const haritadaAc = (b: number) => {
    setSeciliIstasyon(null);
    setSeciliBolge(b);
    gezinti.navigate('Harita');
  };

  const gun = sonuc?.gunler.find((g) => g.tarih === seciliTarih) ?? sonuc?.gunler[0] ?? null;
  const ilk = sonuc?.gunler[0];
  const son = sonuc?.gunler[sonuc.gunler.length - 1];
  const kaynak = sonuc ? (sonuc.hava_kaynagi === 'Open-Meteo' ? 'Open-Meteo' : 'senaryo (iklim ortalaması)') : null;

  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik="Haftalık simülasyon"
        altBaslik={ilk && son ? `${tarihKisa(ilk.tarih)} – ${tarihKisa(son.tarih)} · ${sonuc?.filo} araç · ${kaynak}` : 'Önümüzdeki 7 gün için filo dağıtımı'}
      />
      <BaglantiBandi />
      <EkranGovdesi>
        {/* 1. Filo girişi */}
        <Bolum baslik="Araç filosu">
          <View style={s.filoSatiri}>
            <Pressable
              onPress={() => filoDegistir(-1)}
              accessibilityRole="button"
              accessibilityLabel="Filoyu bir azalt"
              style={({ pressed }) => [s.adimButonu, pressed && s.basili]}
            >
              <Ikon ad="eksi" boyut={20} renk={renk.metin} />
            </Pressable>
            <TextInput
              value={filoMetni}
              onChangeText={(t) => setFiloMetni(t.replace(/[^\d]/g, '').slice(0, 4))}
              keyboardType="number-pad"
              returnKeyType="done"
              onSubmitEditing={simuleEt}
              style={[s.filoGirdi, !filoGecerli && s.girdiHatali]}
              accessibilityLabel="Araç filosu"
              selectTextOnFocus
            />
            <Pressable
              onPress={() => filoDegistir(1)}
              accessibilityRole="button"
              accessibilityLabel="Filoyu bir artır"
              style={({ pressed }) => [s.adimButonu, pressed && s.basili]}
            >
              <Ikon ad="arti" boyut={20} renk={renk.metin} />
            </Pressable>
          </View>
          {!filoGecerli ? (
            <Metin boyut={12} renk={renk.hataYazi}>Filo {FILO_MIN}–{FILO_MAX} arasında bir tam sayı olmalı.</Metin>
          ) : null}

          <Pressable
            onPress={() => setGelismis((a) => !a)}
            accessibilityRole="button"
            accessibilityState={{ expanded: gelismis }}
            style={s.gelismisBaslik}
          >
            <Metin agirlik="yariKalin" boyut={13} renk={renk.ana}>Gelişmiş</Metin>
            <View style={{ transform: [{ rotate: gelismis ? '90deg' : '0deg' }] }}>
              <Ikon ad="sag" boyut={16} renk={renk.ana} />
            </View>
          </Pressable>
          {gelismis ? (
            <View style={s.gelismis}>
              <AyarGirdisi
                etiket="Güvenlik payı"
                ipucu={`Varsayılan ${sayi(v?.guvenlik_payi ?? 1.2, 1)}`}
                deger={payMetni}
                onChange={setPayMetni}
                hatali={payMetni.trim() !== '' && (pay === undefined || pay > 5)}
              />
              <AyarGirdisi
                etiket="Araç başına günlük yolculuk"
                ipucu={`Varsayılan ${sayi(v?.arac_basina_gunluk_yolculuk ?? 5, 0)}`}
                deger={yolculukMetni}
                onChange={setYolculukMetni}
                hatali={yolculukMetni.trim() !== '' && (yolculuk === undefined || yolculuk > 50)}
              />
            </View>
          ) : null}

          <Buton
            baslik={sonuc ? 'Yeniden simüle et' : 'Simüle et'}
            onPress={simuleEt}
            yukleniyor={yukleniyor}
            devreDisi={!filoGecerli || gelismisHatali}
          />
        </Bolum>

        {/* Yükleniyor / hata / boş */}
        {hata ? (
          <View style={s.hataKutusu} accessibilityRole="alert">
            <Metin agirlik="kalin" boyut={14} renk={renk.hataYazi}>Sunucuya ulaşılamadı</Metin>
            <Metin boyut={13} renk={renk.hataYazi} style={{ lineHeight: 18 }}>{hata}</Metin>
            <Buton baslik="Tekrar dene" tur="tehlike" ikon="yenile" onPress={simuleEt} yukleniyor={yukleniyor} yukseklik={40} />
          </View>
        ) : null}
        {!sonuc && yukleniyor ? <Bolum><Yukleniyor metin="Hava tahmini alınıyor, bölgeler hesaplanıyor…" /></Bolum> : null}
        {!sonuc && !yukleniyor && !hata ? (
          <Bolum>
            <BosDurum
              ikon="takvim"
              baslik="Henüz simülasyon yok"
              aciklama="Elindeki araç sayısını girip “Simüle et”e bas. Model önümüzdeki 7 günün gerçek hava tahminiyle her bölgenin ihtiyacını hesaplar ve filoyu bölgelere dağıtır."
            />
          </Bolum>
        ) : null}

        {sonuc && gun ? (
          <View style={{ gap: bosluk.xl, opacity: yukleniyor ? 0.55 : 1 }}>
            <HaftaOzeti sonuc={sonuc} />
            <TakvimSeridi gunler={sonuc.gunler} filo={sonuc.filo} secili={gun.tarih} onSec={setSeciliTarih} />
            <HavaDetayi gun={gun} kaynak={kaynak ?? ''} />
            <GunOzeti gun={gun} />
            <Metin agirlik="kalin" boyut={15} style={{ marginTop: bosluk.xs }}>Bölgeler</Metin>
            {gun.bolgeler.map((b) => (
              <BolgeKarti key={b.bolge} b={b} onPress={() => haritadaAc(b.bolge)} />
            ))}
          </View>
        ) : null}
      </EkranGovdesi>
    </View>
  );
}

function AyarGirdisi({ etiket, ipucu, deger, onChange, hatali }: {
  etiket: string; ipucu: string; deger: string; onChange: (t: string) => void; hatali: boolean;
}) {
  return (
    <View style={s.ayarSatiri}>
      <View style={{ flex: 1, gap: 1 }}>
        <Metin agirlik="yariKalin" boyut={13}>{etiket}</Metin>
        <Metin boyut={12} renk={hatali ? renk.hataYazi : renk.metinIkincil}>{hatali ? 'Geçersiz değer' : ipucu}</Metin>
      </View>
      <TextInput
        value={deger}
        onChangeText={(t) => onChange(t.replace(/[^\d.,]/g, '').slice(0, 5))}
        placeholder={ipucu.replace('Varsayılan ', '')}
        placeholderTextColor={renk.metinSoluk}
        keyboardType="decimal-pad"
        style={[s.ayarGirdi, hatali && s.girdiHatali]}
        accessibilityLabel={etiket}
      />
    </View>
  );
}

// --- 2. Hafta özeti -------------------------------------------------------------------
function HaftaOzeti({ sonuc }: { sonuc: HaftalikSimulasyon }) {
  const h = sonuc.hafta;
  const eksik = h.onerilen_min_filo > sonuc.filo;
  return (
    <Bolum baslik="Hafta özeti" ek={`en yoğun gün ${tarihKisa(h.en_yogun_gun)}`}>
      <View style={s.izgara}>
        <View style={s.izgaraHucre}><KucukKutu etiket="Tahmini kiralama" deger={sayiKisa(h.toplam_tahmin, 0)} /></View>
        <View style={s.izgaraHucre}><KucukKutu etiket="Karşılanan talep" deger={yuzde(h.ort_karsilanan_yuzde)} /></View>
        <View style={s.izgaraHucre}>
          <KucukKutu etiket="Yetersiz gün" deger={`${h.yetersiz_gun} / ${sonuc.gunler.length}`} zemin={h.yetersiz_gun ? renk.hataZemin : renk.yuzeyIkincil} />
        </View>
        <View style={s.izgaraHucre}>
          <KucukKutu etiket="Önerilen filo" deger={`${h.onerilen_min_filo} araç`} zemin={eksik ? renk.uyariZemin : renk.basariZemin} />
        </View>
      </View>
      {eksik ? (
        <View style={s.uyariSatiri}>
          <Ikon ad="uyari" boyut={16} renk={renk.uyariYazi} />
          <Metin boyut={13} renk={renk.uyariYazi} style={{ flex: 1, lineHeight: 18 }}>
            Bu hafta hiç eksik kalmamak için {h.onerilen_min_filo} araç gerekiyor; filon {sonuc.filo}. {h.onerilen_min_filo - sonuc.filo} araç daha eklemek en yoğun günü karşılar.
          </Metin>
        </View>
      ) : (
        <Metin boyut={13} renk={renk.basariYazi}>Filo haftanın her günü ihtiyacı karşılıyor.</Metin>
      )}
    </Bolum>
  );
}

// --- 3. 7 günlük takvim şeridi -----------------------------------------------------------
function TakvimSeridi({ gunler, filo, secili, onSec }: {
  gunler: HaftalikGun[]; filo: number; secili: string; onSec: (t: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.serit} style={{ marginHorizontal: -bosluk.xxl }}>
      {gunler.map((g) => {
        const d = DURUM[g.durum];
        const hd = havaDurumu(g.hava.hava_kodu);
        const sec = g.tarih === secili;
        const [gunKisa, gunNo, ay] = tarihKisa(g.tarih).split(' ');
        return (
          <Pressable
            key={g.tarih}
            onPress={() => onSec(g.tarih)}
            accessibilityRole="button"
            accessibilityState={{ selected: sec }}
            accessibilityLabel={`${tarihUzun(g.tarih)}, ${hd.metin}, gerekli ${g.gerekli_arac} araç, filo ${filo}, ${d.ad}`}
            style={({ pressed }) => [s.gunKarti, sec && s.gunKartiSecili, pressed && !sec && s.basili]}
          >
            <Metin agirlik="yariKalin" boyut={12} renk={sec ? renk.ana : renk.metinIkincil}>{gunKisa}</Metin>
            <Metin agirlik="baslik" boyut={20}>{gunNo}</Metin>
            <Metin boyut={11} renk={renk.metinIkincil}>{ay.slice(0, 3)}</Metin>
            <View style={s.gunHava}>
              <Ikon ad={hd.ikon} boyut={18} renk={renk.bilgi} />
              <Metin boyut={12} renk={renk.metinUcuncul}>
                {sicaklikSade(g.hava.sicaklik_min)}° / {sicaklikSade(g.hava.sicaklik_max)}°
              </Metin>
            </View>
            <Metin agirlik="kalin" boyut={15}>
              {g.gerekli_arac}<Metin boyut={12} renk={renk.metinIkincil}>/{filo}</Metin>
            </Metin>
            <View style={[s.durumEtiketi, { backgroundColor: d.zemin }]}>
              <View style={[s.durumNokta, { backgroundColor: d.cizgi }]} />
              <Metin agirlik="yariKalin" boyut={11} renk={d.yazi}>{d.ad}</Metin>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// --- 4a. Hava ------------------------------------------------------------------------------
function HavaDetayi({ gun, kaynak }: { gun: HaftalikGun; kaynak: string }) {
  const h = gun.hava;
  const hd = havaDurumu(h.hava_kodu);
  return (
    <Bolum baslik={tarihUzun(gun.tarih)} ek={gun.gun_tipi}>
      <View style={s.havaUst}>
        <Ikon ad={hd.ikon} boyut={34} renk={renk.bilgi} />
        <View style={{ flex: 1 }}>
          <Metin agirlik="baslik" boyut={22}>{sicaklikSade(h.sicaklik_min)}° / {sicaklikSade(h.sicaklik_max)} °C</Metin>
          <Metin boyut={13} renk={renk.metinIkincil}>{h.ozet} · kaynak: {kaynak}</Metin>
        </View>
      </View>
      <Satir etiket="Yağış" deger={`${sayi(h.yagis_mm, 1)} mm`} />
      <Satir etiket="Gündüz yağışlı saat (08–20)" deger={h.gunduz_yagisli_saat ? `${h.gunduz_yagisli_saat} saat` : 'yok'} />
      <Satir etiket="Rüzgar (ortalama)" deger={`${sayi(h.ruzgar_ort, 0)} km/sa`} />
      {h.kar_cm > 0 ? <Satir etiket="Kar" deger={`${sayi(h.kar_cm, 1)} cm`} /> : null}
    </Bolum>
  );
}

// --- 4b. Gün özeti -------------------------------------------------------------------------
function GunOzeti({ gun }: { gun: HaftalikGun }) {
  const d = DURUM[gun.durum];
  return (
    <Bolum baslik="Gün özeti" sag={<Rozet metin={d.ad} zemin={d.zemin} yazi={d.yazi} />}>
      <View style={s.izgara}>
        <View style={s.izgaraUcte}><KucukKutu etiket="Tahmini kiralama" deger={sayiKisa(gun.toplam_tahmin, 0)} /></View>
        <View style={s.izgaraUcte}><KucukKutu etiket="Gerekli araç" deger={String(gun.gerekli_arac)} /></View>
        <View style={s.izgaraUcte}><KucukKutu etiket="Atanan araç" deger={String(gun.atanan_arac)} /></View>
        <View style={s.izgaraUcte}><KucukKutu etiket="Depoda kalan" deger={String(gun.depoda_kalan)} /></View>
        <View style={s.izgaraUcte}>
          <KucukKutu etiket="Karşılanan talep" deger={yuzde(gun.karsilanan_yuzde)} zemin={gun.karsilanan_yuzde < 100 ? d.zemin : renk.yuzeyIkincil} />
        </View>
        <View style={s.izgaraUcte}>
          <KucukKutu etiket="Yoğun saatler" deger={gun.yogun_saatler.length ? araliklar(gun.yogun_saatler) : '–'} />
        </View>
      </View>
      {!gun.yogun_saatler.length ? <Metin boyut={12} renk={renk.metinIkincil}>Yoğun saat beklenmiyor.</Metin> : null}
    </Bolum>
  );
}

// --- 4c. Bölge kartı -------------------------------------------------------------------------
function BolgeKarti({ b, onPress }: { b: HaftalikBolge; onPress: () => void }) {
  const t = tipRenkleri(b.kullanim_tipi);
  const oran = b.kullanim_orani;
  const asiyor = oran != null && oran > 1;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Bölge ${b.bolge}, ${t.kisa}. ${b.atanan_arac} / ${b.gerekli_arac} araç${b.eksik_arac ? `, ${b.eksik_arac} araç eksik` : ''}. Haritada açmak için dokunun`}
      style={({ pressed }) => [s.bolgeKarti, { borderLeftColor: t.cizgi }, pressed && s.basili]}
    >
      <View style={s.bolgeUst}>
        <Metin agirlik="kalin" boyut={15}>Bölge {b.bolge}</Metin>
        <TurEtiketi metin={t.kisa} zemin={t.rozetZemin} yazi={t.rozetYazi} />
        <View style={{ flex: 1 }} />
        {b.eksik_arac ? <Rozet metin={`${b.eksik_arac} araç eksik`} zemin={renk.hataZemin} yazi={renk.hataYazi} /> : null}
        <Ikon ad="sag" boyut={16} renk={renk.metinSoluk} />
      </View>
      <View style={s.bolgeSayilar}>
        <BolgeSayi etiket="Tahmin" deger={sayi(b.tahmin_kiralama, 1)} />
        <BolgeSayi etiket="Atanan/gerekli" deger={`${b.atanan_arac} / ${b.gerekli_arac}`} kirmizi={b.eksik_arac > 0} genis />
        <BolgeSayi etiket="Kullanılacak" deger={String(b.kullanilacak_arac)} />
        <BolgeSayi etiket="Hazır" deger={saat(b.hazir_olma_saati)} />
      </View>
      <View style={{ gap: 4 }}>
        <View style={s.cubukZemin}>
          <View style={[s.cubuk, { width: `${Math.min(1, oran ?? 0) * 100}%`, backgroundColor: asiyor ? renk.hata : t.cizgi }]} />
        </View>
        <Metin boyut={11} renk={asiyor ? renk.hataYazi : renk.metinIkincil}>
          {oran == null
            ? 'Bu bölgeye araç atanmadı'
            : `Kullanım %${Math.round(oran * 100)} · kapasite ${sayi(b.kapasite, 0)} yolculuk${asiyor ? ' · talep kapasiteyi aşıyor' : ''}`}
        </Metin>
      </View>
    </Pressable>
  );
}

function BolgeSayi({ etiket, deger, kirmizi, genis }: { etiket: string; deger: string; kirmizi?: boolean; genis?: boolean }) {
  return (
    <View style={{ flex: genis ? 1.35 : 1, gap: 1 }}>
      <Metin boyut={11} renk={renk.metinIkincil} numberOfLines={1}>{etiket}</Metin>
      <Metin agirlik="kalin" boyut={14} renk={kirmizi ? renk.hataYazi : renk.metin} numberOfLines={1}>{deger}</Metin>
    </View>
  );
}

const s = StyleSheet.create({
  filoSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.m },
  adimButonu: {
    width: 48, height: 48, borderRadius: kose.kutu, backgroundColor: renk.yuzeyIkincil,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: renk.kenar,
  },
  basili: { backgroundColor: renk.segmentZemin },
  filoGirdi: {
    flex: 1, minWidth: 0, width: '100%', height: 48, borderRadius: kose.kutu, borderWidth: 1, borderColor: renk.kenarGirdi, backgroundColor: renk.girdiZemin,
    textAlign: 'center', fontFamily: font.baslik, fontSize: 22, color: renk.metin,
  },
  girdiHatali: { borderColor: renk.hata, backgroundColor: renk.hataZemin },
  gelismisBaslik: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2 },
  gelismis: { gap: bosluk.m, padding: bosluk.l, borderRadius: kose.kart, backgroundColor: renk.yuzeyIkincil },
  ayarSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l },
  ayarGirdi: {
    width: 76, height: 40, borderRadius: kose.kutu, borderWidth: 1, borderColor: renk.kenarGirdi, backgroundColor: renk.yuzey,
    textAlign: 'center', fontFamily: font.yariKalin, fontSize: 15, color: renk.metin,
  },
  hataKutusu: {
    gap: bosluk.s, padding: bosluk.xl, borderRadius: kose.bolum, backgroundColor: renk.hataZemin,
    borderWidth: 1, borderColor: renk.hataKenar,
  },
  izgara: { flexDirection: 'row', flexWrap: 'wrap', gap: bosluk.s },
  izgaraHucre: { flexBasis: '47%', flexGrow: 1 },
  izgaraUcte: { flexBasis: '30%', flexGrow: 1 },
  uyariSatiri: {
    flexDirection: 'row', gap: bosluk.s, alignItems: 'flex-start', padding: bosluk.m,
    borderRadius: kose.kutu, backgroundColor: renk.uyariZemin,
  },
  serit: { gap: bosluk.s, paddingHorizontal: bosluk.xxl },
  gunKarti: {
    width: 96, alignItems: 'center', gap: 3, paddingVertical: bosluk.l, paddingHorizontal: bosluk.s,
    backgroundColor: renk.yuzey, borderRadius: kose.bolum, borderWidth: 2, borderColor: 'transparent',
  },
  gunKartiSecili: { borderColor: renk.ana, backgroundColor: renk.anaAcik },
  gunHava: { flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 2 },
  durumEtiketi: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: kose.tam, marginTop: 2 },
  durumNokta: { width: 7, height: 7, borderRadius: 4 },
  havaUst: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l },
  bolgeKarti: {
    gap: bosluk.m, padding: bosluk.xl, backgroundColor: renk.yuzey, borderRadius: kose.bolum, borderLeftWidth: 4,
  },
  bolgeUst: { flexDirection: 'row', alignItems: 'center', gap: bosluk.s },
  bolgeSayilar: { flexDirection: 'row', gap: bosluk.s },
  cubukZemin: { height: 6, borderRadius: 3, backgroundColor: renk.segmentZemin, overflow: 'hidden' },
  cubuk: { height: 6, borderRadius: 3 },
});
