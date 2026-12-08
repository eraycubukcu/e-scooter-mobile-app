// "Yeni görev" alt sayfası (tasarım ekran 4). Haritadaki bölge panelinden, plan uyarılarından
// ve Görevler ekranındaki + butonundan açılır.

import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { istasyonAdi, km, mesafeKm, saat, saatDk } from '../bicim';
import { bosluk, calisanDurumRenkleri, gorevRenkleri, kose, renk, tipRenkleri } from '../tema';
import type { Calisan, GorevFormuBaslangici, GorevTuru, SimBolge } from '../tipler';
import { Ikon } from './Ikon';
import { Avatar } from './SahaBilesenleri';
import { Buton, Metin } from './Temel';

const TURLER: GorevTuru[] = ['TAKVİYE', 'TOPLAMA', 'ŞARJ'];
const SARJ_SINIRI = 30; // backend: SARJ_ESIGI + BATARYA_UYARI_PAYI
const ROL: Record<GorevTuru, Calisan['rol']> = { TAKVİYE: 'dağıtım', TOPLAMA: 'dağıtım', ŞARJ: 'şarj' };
const UST_SINIR: Record<GorevTuru, number> = { TAKVİYE: 10, TOPLAMA: 10, ŞARJ: 15 };

function oneriTur(b: SimBolge | undefined): GorevTuru {
  if (!b) return 'TAKVİYE';
  if (b.eksik_arac > 0) return 'TAKVİYE';
  if (b.ort_batarya < SARJ_SINIRI && b.mevcut_arac > 0) return 'ŞARJ';
  if (b.birikim > 2) return 'TOPLAMA';
  return 'TAKVİYE';
}

function oneriAdet(tur: GorevTuru, b: SimBolge | undefined): { adet: number; neden: string } {
  if (!b) return { adet: 1, neden: '' };
  if (tur === 'TAKVİYE') return b.eksik_arac ? { adet: b.eksik_arac, neden: 'planla eksik farkı' } : { adet: 1, neden: 'bölgede eksik yok' };
  if (tur === 'TOPLAMA') return b.birikim ? { adet: b.birikim, neden: 'plandan fazla araç' } : { adet: 1, neden: 'bölgede fazla araç yok' };
  return { adet: Math.min(15, Math.max(1, b.mevcut_arac)), neden: 'bölgedeki araç sayısı' };
}

export function GorevFormu() {
  const { gorevFormu, gorevFormunuKapat } = useBaglam();
  if (!gorevFormu) return null;
  return <Form baslangic={gorevFormu} kapat={gorevFormunuKapat} />;
}

function Form({ baslangic, kapat }: { baslangic: GorevFormuBaslangici; kapat: () => void }) {
  const { sim, calisanlar, bolgeler, plan, gorevOlustur, baglanti } = useBaglam();
  const { bottom } = useSafeAreaInsets();
  const simBolge = useMemo(() => new Map(sim?.bolgeler.map((b) => [b.bolge, b]) ?? []), [sim]);

  const ilkBolge = baslangic.bolge
    ?? [...(sim?.bolgeler ?? [])].sort((a, b) => b.eksik_arac - a.eksik_arac)[0]?.bolge
    ?? bolgeler[0]?.bolge ?? 0;
  const ilkTur = baslangic.tur ?? oneriTur(simBolge.get(ilkBolge));
  const [bolge, setBolge] = useState(ilkBolge);
  const [tur, setTur] = useState<GorevTuru>(ilkTur);
  const [adet, setAdet] = useState(baslangic.adet ?? oneriAdet(ilkTur, simBolge.get(ilkBolge)).adet);
  const [seciliCalisan, setSeciliCalisan] = useState<number | null | undefined>(undefined); // undefined: en yakını kullan
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const b = simBolge.get(bolge);
  const bilgi = bolgeler.find((x) => x.bolge === bolge);
  const planB = plan?.bolgeler.find((x) => x.bolge === bolge);
  const oneri = oneriAdet(tur, b);
  const r = gorevRenkleri[tur];

  const bolgeSec = (yeni: number) => {
    setBolge(yeni);
    setAdet(oneriAdet(tur, simBolge.get(yeni)).adet);
    setSeciliCalisan(undefined);
  };
  const turSec = (yeni: GorevTuru) => {
    setTur(yeni);
    setAdet(oneriAdet(yeni, b).adet);
    setSeciliCalisan(undefined);
  };

  // Rolü uyan çalışanlar: müsaitler yakından uzağa, sonra meşguller
  const adaylar = useMemo(() => {
    const merkez = bilgi?.merkez;
    return calisanlar
      .filter((c) => c.rol === ROL[tur])
      .map((c) => ({ c, km: merkez ? mesafeKm(c.konum, merkez) : 0 }))
      .sort((x, y) => Number(x.c.durum !== 'müsait') - Number(y.c.durum !== 'müsait') || x.km - y.km);
  }, [calisanlar, tur, bilgi]);
  const enYakin = adaylar.find((a) => a.c.durum === 'müsait')?.c.id ?? null;
  const secili = seciliCalisan === undefined ? enYakin : seciliCalisan;
  const seciliC = adaylar.find((a) => a.c.id === secili)?.c;

  const gonder = async () => {
    setGonderiliyor(true);
    setHata(null);
    try {
      await gorevOlustur({ bolge, tur, adet, calisan_id: secili, ilgili_uyari_id: baslangic.uyariId ?? null });
      kapat();
    } catch (e) {
      setHata(hataMesaji(e));
    } finally {
      setGonderiliyor(false);
    }
  };

  const tip = bilgi ? tipRenkleri(bilgi.kullanim_tipi, bilgi.renk) : null;
  const durumMetni = b
    ? b.eksik_arac ? `${b.eksik_arac} araç eksik` : b.birikim ? `${b.birikim} araç fazla` : 'araç yeterli'
    : '';
  const altBilgi = [
    tip?.kisa,
    bilgi ? istasyonAdi(bilgi.ornek_istasyon).replace(/ (Durağı|Yürüyüş).*$/, '') : null,
    b ? `${durumMetni}, hazır ${saat(planB?.hazir_olma_saati ?? b.hazir_olma_saati)} · batarya %${Math.round(b.ort_batarya)}` : null,
  ].filter(Boolean).join(' · ');

  const depoNotu = seciliC && tur === 'TAKVİYE' && seciliC.yuk < adet
    ? `Kamyonette ${seciliC.yuk} araç var; önce depodan yüklenecek.`
    : seciliC && tur === 'TOPLAMA' && seciliC.kapasite - seciliC.yuk < adet
      ? 'Kamyonette yer yok; önce depoda boşaltılacak.'
      : seciliC && tur === 'ŞARJ' && seciliC.yuk < adet
        ? `Ekipte ${seciliC.yuk} dolu batarya var; önce depoya uğranacak.`
        : null;

  const simYok = !sim;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={kapat} statusBarTranslucent>
      <View style={s.arka}>
        <Pressable style={StyleSheet.absoluteFill} onPress={kapat} accessibilityLabel="Kapat" />
        <View style={[s.sayfa, { paddingBottom: bottom + bosluk.l }]}>
          <View style={s.tutamac} />
          <View style={s.baslik}>
            <Metin agirlik="baslik" boyut={20}>Yeni görev</Metin>
            <Pressable onPress={kapat} style={s.kapat} accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={6}>
              <Ikon ad="kapat" boyut={18} renk={renk.metin} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={s.govde} keyboardShouldPersistTaps="handled">
            {simYok ? (
              <View style={[s.not, s.notHata]}>
                <Metin boyut={13} renk={renk.hataYazi}>
                  {baglanti === 'yok' ? 'Sunucuya bağlanılamıyor.' : 'Simülasyon henüz başlamadı; modeller eğitilince hazır olur.'}
                </Metin>
              </View>
            ) : null}

            <Metin agirlik="yariKalin" boyut={13}>Bölge</Metin>
            <View style={s.bolgeler}>
              {(sim?.bolgeler ?? []).map((x) => {
                const sec = x.bolge === bolge;
                return (
                  <Pressable
                    key={x.bolge}
                    onPress={() => bolgeSec(x.bolge)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sec }}
                    accessibilityLabel={`Bölge ${x.bolge}, ${x.mevcut_arac} / ${x.gerekli_arac} araç`}
                    style={[s.bolgeCip, sec && s.secili]}
                  >
                    <Metin agirlik="kalin" boyut={14}>B{x.bolge}</Metin>
                    <Metin agirlik="yariKalin" boyut={11} renk={x.eksik_arac ? renk.hataYazi : renk.basariYazi}>
                      {x.mevcut_arac}/{x.gerekli_arac}
                    </Metin>
                  </Pressable>
                );
              })}
            </View>
            {altBilgi ? <Metin boyut={12} renk={renk.metinIkincil} style={{ marginTop: -4 }}>{altBilgi}</Metin> : null}

            <Metin agirlik="yariKalin" boyut={13} style={s.etiket}>Görev türü</Metin>
            <View style={s.turler}>
              {TURLER.map((t) => {
                const sec = t === tur;
                return (
                  <Pressable
                    key={t}
                    onPress={() => turSec(t)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sec }}
                    style={[s.turButonu, sec && s.secili]}
                  >
                    <Metin agirlik="yariKalin" boyut={14}>{gorevRenkleri[t].ad}</Metin>
                  </Pressable>
                );
              })}
            </View>

            <View style={[s.adetSatiri, s.etiket]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Metin agirlik="yariKalin" boyut={13}>{tur === 'ŞARJ' ? 'Batarya sayısı' : 'Araç sayısı'}</Metin>
                {oneri.neden ? (
                  <Metin boyut={12} renk={renk.metinIkincil}>Öneri: {oneri.adet} {r.birim} ({oneri.neden})</Metin>
                ) : null}
              </View>
              <View style={s.sayac}>
                <SayacButonu ikon="eksi" onPress={() => setAdet((a) => Math.max(1, a - 1))} devreDisi={adet <= 1} />
                <Metin agirlik="baslik" boyut={20} style={s.sayacDeger} accessibilityLiveRegion="polite">{adet}</Metin>
                <SayacButonu ikon="arti" onPress={() => setAdet((a) => Math.min(UST_SINIR[tur], a + 1))} devreDisi={adet >= UST_SINIR[tur]} />
              </View>
            </View>

            <Metin agirlik="yariKalin" boyut={13} style={s.etiket}>Çalışan</Metin>
            {enYakin === null && adaylar.length ? (
              <View style={[s.not, s.notUyari]}>
                <Metin boyut={13} renk={renk.uyariYazi}>
                  Müsait {ROL[tur] === 'şarj' ? 'şarj ekibi' : 'dağıtım çalışanı'} yok. Görev bekleyecek, ilk boşalan çalışana atanacak.
                </Metin>
              </View>
            ) : null}
            {adaylar.map(({ c, km: uzaklik }) => {
              const musait = c.durum === 'müsait';
              const sec = c.id === secili;
              const durum = calisanDurumRenkleri[c.durum].ad.toLocaleLowerCase('tr');
              const ek = c.durum === 'mola' && c.mola_bitis
                ? `molada (${saatDk(c.mola_bitis)} bitiyor)`
                : c.aktif_gorev ? `${durum} (B${c.aktif_gorev.bolge})` : durum;
              const yuk = c.rol === 'dağıtım' ? `kamyonette ${c.yuk} araç` : `${c.yuk} batarya`;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setSeciliCalisan(c.id)}
                  disabled={!musait}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sec, disabled: !musait }}
                  style={[s.calisan, sec && s.secili, !musait && { opacity: 0.55 }]}
                >
                  <Avatar calisan={c} boyut={40} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Metin agirlik="yariKalin" boyut={15}>{c.ad}</Metin>
                    <Metin boyut={12} renk={renk.metinIkincil}>
                      {c.rol === 'dağıtım' ? 'Dağıtım' : 'Şarj'} · {ek} · {km(uzaklik)}{musait ? ` · ${yuk}` : ''}
                    </Metin>
                  </View>
                  {c.id === enYakin ? <Metin agirlik="kalin" boyut={12} renk={renk.basariYazi}>En yakın</Metin> : null}
                </Pressable>
              );
            })}

            {depoNotu ? <Metin boyut={12} renk={renk.metinIkincil}>{depoNotu}</Metin> : null}
            {hata ? (
              <View style={[s.not, s.notHata]} accessibilityRole="alert">
                <Metin boyut={13} renk={renk.hataYazi}>{hata}</Metin>
              </View>
            ) : null}
          </ScrollView>

          <Buton
            baslik={secili == null ? 'Görevi kuyruğa ekle' : 'Görevi ata ve bildirim gönder'}
            onPress={gonder}
            yukleniyor={gonderiliyor}
            devreDisi={simYok}
            yukseklik={52}
            style={{ borderRadius: kose.kart, marginHorizontal: bosluk.xxl }}
          />
        </View>
      </View>
    </Modal>
  );
}

function SayacButonu({ ikon, onPress, devreDisi }: { ikon: 'arti' | 'eksi'; onPress: () => void; devreDisi?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={devreDisi}
      accessibilityRole="button"
      accessibilityLabel={ikon === 'arti' ? 'Artır' : 'Azalt'}
      style={({ pressed }) => [s.sayacButonu, pressed && { backgroundColor: renk.segmentZemin }, devreDisi && { opacity: 0.4 }]}
    >
      <Ikon ad={ikon} boyut={18} renk={renk.metin} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  arka: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,24,31,0.55)' },
  sayfa: {
    maxHeight: '92%', backgroundColor: renk.yuzey, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: bosluk.m,
  },
  tutamac: { width: 40, height: 4, borderRadius: 2, backgroundColor: renk.kenarGuclu, alignSelf: 'center' },
  baslik: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: bosluk.xxl, paddingTop: bosluk.m },
  kapat: { width: 44, height: 44, borderRadius: kose.kart, backgroundColor: renk.segmentZemin, alignItems: 'center', justifyContent: 'center' },
  govde: { paddingHorizontal: bosluk.xxl, paddingTop: bosluk.m, paddingBottom: bosluk.xl, gap: bosluk.s },
  etiket: { marginTop: bosluk.s },
  bolgeler: { flexDirection: 'row', gap: bosluk.s },
  bolgeCip: {
    flex: 1, alignItems: 'center', paddingVertical: bosluk.s, borderRadius: kose.kart, borderWidth: 2, borderColor: renk.kenar, gap: 1,
  },
  secili: { borderColor: renk.ana, backgroundColor: renk.anaAcik },
  turler: { flexDirection: 'row', gap: bosluk.s },
  turButonu: { flex: 1, height: 44, borderRadius: kose.kart, borderWidth: 2, borderColor: renk.kenar, alignItems: 'center', justifyContent: 'center' },
  adetSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l },
  sayac: { flexDirection: 'row', alignItems: 'center', backgroundColor: renk.segmentZemin, borderRadius: kose.kart, padding: 4, gap: 4 },
  sayacButonu: { width: 44, height: 44, borderRadius: kose.kutu, backgroundColor: renk.yuzey, alignItems: 'center', justifyContent: 'center' },
  sayacDeger: { minWidth: 36, textAlign: 'center' },
  calisan: {
    flexDirection: 'row', alignItems: 'center', gap: bosluk.l, padding: bosluk.l, borderRadius: kose.bolum, borderWidth: 2, borderColor: renk.kenar,
  },
  not: { padding: bosluk.m, borderRadius: kose.kutu },
  notHata: { backgroundColor: renk.hataZemin },
  notUyari: { backgroundColor: renk.uyariZemin },
});
