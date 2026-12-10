// "Yeni görev" alt sayfası (tasarım ekran 4). Haritadaki istasyon/bölge panelinden, plan
// uyarılarından ve Görevler ekranındaki + butonundan açılır. Görev bir istasyona verilir.

import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { km, mesafeKm, saat, saatDk } from '../bicim';
import { bosluk, calisanDurumRenkleri, gorevRenkleri, istasyonRenkleri, kose, renk } from '../tema';
import type { Calisan, GorevFormuBaslangici, GorevTuru, SahaIstasyonu } from '../tipler';
import { Ikon } from './Ikon';
import { Avatar } from './SahaBilesenleri';
import { Buton, Metin } from './Temel';

const TURLER: GorevTuru[] = ['TAKVİYE', 'TOPLAMA', 'BAKIM'];
const ROL: Record<GorevTuru, Calisan['rol']> = { TAKVİYE: 'dağıtım', TOPLAMA: 'dağıtım', BAKIM: 'bakım' };
const KAMYONET = 10; // backend: KAMYONET_KAPASITE
const DOLU_BOS_YUVA = 1; // backend: DOLU_BOS_YUVA

const fazla = (i: SahaIstasyonu) => i.bisiklet + i.arizali - Math.max(i.hedef, Math.floor(i.yuva / 2));
const ustSinir = (tur: GorevTuru, i: SahaIstasyonu | undefined) => (tur === 'BAKIM' ? Math.max(1, i?.yuva ?? 1) : KAMYONET);

/** İstasyonun durumuna göre en uygun görev türü */
function oneriTur(i: SahaIstasyonu | undefined): GorevTuru {
  if (!i) return 'TAKVİYE';
  if (i.hedef > i.bisiklet) return 'TAKVİYE';
  if (i.arizali > 0) return 'BAKIM';
  if (i.yuva - i.bisiklet - i.arizali <= DOLU_BOS_YUVA && fazla(i) >= 2) return 'TOPLAMA';
  return 'TAKVİYE';
}

function oneriAdet(tur: GorevTuru, i: SahaIstasyonu | undefined): { adet: number; neden: string } {
  if (!i) return { adet: 1, neden: '' };
  if (tur === 'TAKVİYE') {
    const eksik = i.hedef - i.bisiklet;
    return eksik > 0 ? { adet: Math.min(KAMYONET, eksik), neden: `hedef ${i.hedef}, yuvada ${i.bisiklet}` } : { adet: 1, neden: 'istasyon hedefte' };
  }
  if (tur === 'BAKIM') return i.arizali ? { adet: i.arizali, neden: 'arızalı bisiklet' } : { adet: 1, neden: 'arıza bildirimi yok' };
  const f = fazla(i);
  return f > 0 ? { adet: Math.min(KAMYONET, f), neden: 'yuvalar dolmak üzere' } : { adet: 1, neden: 'fazla bisiklet yok' };
}

/** İhtiyaç sırası: boş/az (hedef farkı), arızalı, dolu */
function ihtiyac(i: SahaIstasyonu): number {
  return Math.max(0, i.hedef - i.bisiklet) * 3 + i.arizali * 2 + (i.durum === 'dolu' ? 2 : 0);
}

export function GorevFormu() {
  const { gorevFormu, gorevFormunuKapat } = useBaglam();
  if (!gorevFormu) return null;
  return <Form baslangic={gorevFormu} kapat={gorevFormunuKapat} />;
}

function Form({ baslangic, kapat }: { baslangic: GorevFormuBaslangici; kapat: () => void }) {
  const { sim, calisanlar, gorevler, gorevOlustur, baglanti } = useBaglam();
  const { bottom } = useSafeAreaInsets();
  const istasyonlar = useMemo(() => sim?.istasyonlar ?? [], [sim]);
  const bul = (kod: string | undefined) => istasyonlar.find((i) => i.kod === kod);

  // İhtiyacı olan istasyonlar (seçim çipleri); bölge verildiyse önce o bölgedekiler
  const ihtiyacli = useMemo(
    () => istasyonlar
      .filter((i) => ihtiyac(i) > 0)
      .sort((a, b) => Number(b.bolge === baslangic.bolge) - Number(a.bolge === baslangic.bolge) || ihtiyac(b) - ihtiyac(a))
      .slice(0, 12),
    [istasyonlar, baslangic.bolge],
  );

  // Bölge verildiyse (plan uyarısı): o bölgede hedefe en uzak, yoksa en işlek istasyon
  const bolgedeEnIyi = baslangic.bolge == null ? undefined : istasyonlar
    .filter((i) => i.bolge === baslangic.bolge)
    .sort((a, b) => ihtiyac(b) - ihtiyac(a) || b.beklenen_kiralama - a.beklenen_kiralama)[0]?.kod;
  const [kod, setKod] = useState<string | undefined>(() => baslangic.istasyon ?? bolgedeEnIyi ?? ihtiyacli[0]?.kod ?? istasyonlar[0]?.kod);
  const ist = bul(kod);
  const [tur, setTur] = useState<GorevTuru>(() => baslangic.tur ?? oneriTur(ist));
  const [adet, setAdet] = useState(() => baslangic.adet ?? oneriAdet(baslangic.tur ?? oneriTur(ist), ist).adet);
  const [seciliCalisan, setSeciliCalisan] = useState<number | null | undefined>(undefined); // undefined: en yakını kullan
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const oneri = oneriAdet(tur, ist);
  const r = gorevRenkleri[tur];
  const sinir = ustSinir(tur, ist);

  const istasyonSec = (yeni: string) => {
    const i = bul(yeni);
    const t = oneriTur(i);
    setKod(yeni);
    setTur(t);
    setAdet(oneriAdet(t, i).adet);
    setSeciliCalisan(undefined);
  };
  const turSec = (yeni: GorevTuru) => {
    setTur(yeni);
    setAdet(oneriAdet(yeni, ist).adet);
    setSeciliCalisan(undefined);
  };

  // Rolü uyan çalışanlar: müsaitler yakından uzağa, sonra meşguller
  const adaylar = useMemo(() => {
    const hedef = ist?.konum;
    return calisanlar
      .filter((c) => c.rol === ROL[tur])
      .map((c) => ({ c, km: hedef ? mesafeKm(c.konum, hedef) : 0 }))
      .sort((x, y) => Number(x.c.durum !== 'müsait') - Number(y.c.durum !== 'müsait') || x.km - y.km);
  }, [calisanlar, tur, ist]);
  const enYakin = adaylar.find((a) => a.c.durum === 'müsait')?.c.id ?? null;
  const secili = seciliCalisan === undefined ? enYakin : seciliCalisan;
  const seciliC = adaylar.find((a) => a.c.id === secili)?.c;

  const gonder = async () => {
    if (!kod) return;
    setGonderiliyor(true);
    setHata(null);
    try {
      await gorevOlustur({ istasyon: kod, tur, adet: Math.min(adet, sinir), calisan_id: secili });
      kapat();
    } catch (e) {
      setHata(hataMesaji(e));
    } finally {
      setGonderiliyor(false);
    }
  };

  const durum = ist ? istasyonRenkleri[ist.durum] : null;
  const bolgePlani = sim?.bolgeler.find((b) => b.bolge === ist?.bolge);
  const altBilgi = ist
    ? [
      `${ist.kod} · Bölge ${ist.bolge}`,
      `${ist.bisiklet}/${ist.yuva} bisiklet, hedef ${ist.hedef}`,
      ist.arizali ? `${ist.arizali} arızalı` : null,
      bolgePlani ? `hazır ${saat(bolgePlani.hazir_olma_saati)}` : null,
    ].filter(Boolean).join(' · ')
    : '';

  const acikAyni = gorevler.find((g) => g.istasyon === kod && g.tur === tur && !['tamamlandı', 'iptal'].includes(g.durum));
  const isYok = !ist ? null
    : tur === 'BAKIM' && !ist.arizali ? 'Bu istasyonda arızalı bisiklet yok.'
      : tur === 'TOPLAMA' && !(ist.bisiklet + ist.arizali) ? 'Bu istasyonda toplanacak bisiklet yok.'
        : tur === 'TAKVİYE' && ist.yuva - ist.bisiklet - ist.arizali <= 0 ? 'Boş yuva yok; önce toplama gerekli.'
          : null;

  const depoNotu = seciliC && tur === 'TAKVİYE' && seciliC.yuk < adet
    ? `Kamyonette ${seciliC.yuk} bisiklet var; önce depodan yüklenecek.`
    : seciliC && tur === 'TOPLAMA' && seciliC.kapasite - seciliC.yuk < adet
      ? 'Kamyonette yer yok; önce depoda boşaltılacak.'
      : null;

  const simYok = !sim;
  const cipler = ist && !ihtiyacli.some((i) => i.kod === ist.kod) ? [ist, ...ihtiyacli] : ihtiyacli;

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
                  {baglanti === 'yok' ? 'Sunucuya bağlanılamıyor.' : 'Filo verisi henüz hazır değil; modeller eğitilince açılır.'}
                </Metin>
              </View>
            ) : null}

            <Metin agirlik="yariKalin" boyut={13}>İstasyon</Metin>
            {ist ? (
              <View style={s.istasyon}>
                <View style={[s.istasyonNokta, { backgroundColor: durum?.nokta }]} />
                <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                  <Metin agirlik="kalin" boyut={15} numberOfLines={1}>{ist.ad}</Metin>
                  <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={2}>{altBilgi}</Metin>
                </View>
              </View>
            ) : null}
            {cipler.length > 1 ? (
              <>
                <Metin boyut={12} renk={renk.metinIkincil}>İhtiyacı olan istasyonlar</Metin>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.cipler}>
                  {cipler.map((x) => {
                    const sec = x.kod === kod;
                    const d = istasyonRenkleri[x.durum];
                    return (
                      <Pressable
                        key={x.kod}
                        onPress={() => istasyonSec(x.kod)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sec }}
                        accessibilityLabel={`${x.ad}, ${x.bisiklet} / ${x.yuva} bisiklet, ${d.ad}`}
                        style={[s.cip, sec && s.secili]}
                      >
                        <View style={[s.cipNokta, { backgroundColor: d.nokta }]} />
                        <Metin agirlik="yariKalin" boyut={12} numberOfLines={1} style={{ maxWidth: 130 }}>{x.ad}</Metin>
                        <Metin boyut={12} renk={renk.metinIkincil}>{x.bisiklet}/{x.hedef}{x.arizali ? ` · ${x.arizali}⚠` : ''}</Metin>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}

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
                <Metin agirlik="yariKalin" boyut={13}>{tur === 'BAKIM' ? 'Onarılacak bisiklet' : 'Bisiklet sayısı'}</Metin>
                {oneri.neden ? (
                  <Metin boyut={12} renk={renk.metinIkincil}>Öneri: {oneri.adet} {r.birim} ({oneri.neden})</Metin>
                ) : null}
              </View>
              <View style={s.sayac}>
                <SayacButonu ikon="eksi" onPress={() => setAdet((a) => Math.max(1, a - 1))} devreDisi={adet <= 1} />
                <Metin agirlik="baslik" boyut={20} style={s.sayacDeger} accessibilityLiveRegion="polite">{adet}</Metin>
                <SayacButonu ikon="arti" onPress={() => setAdet((a) => Math.min(sinir, a + 1))} devreDisi={adet >= sinir} />
              </View>
            </View>

            <Metin agirlik="yariKalin" boyut={13} style={s.etiket}>Çalışan</Metin>
            {enYakin === null && adaylar.length ? (
              <View style={[s.not, s.notUyari]}>
                <Metin boyut={13} renk={renk.uyariYazi}>
                  Müsait {ROL[tur] === 'bakım' ? 'bakım teknisyeni' : 'dağıtım çalışanı'} yok. Görev bekleyecek, ilk boşalan çalışana atanacak.
                </Metin>
              </View>
            ) : null}
            {adaylar.map(({ c, km: uzaklik }) => {
              const musait = c.durum === 'müsait';
              const sec = c.id === secili;
              const durumAdi = calisanDurumRenkleri[c.durum].ad.toLocaleLowerCase('tr');
              const ek = c.durum === 'mola' && c.mola_bitis
                ? `molada (${saatDk(c.mola_bitis)} bitiyor)`
                : c.aktif_gorev ? `${durumAdi} (${c.aktif_gorev.istasyon})` : durumAdi;
              const yuk = c.rol === 'dağıtım' ? ` · kamyonette ${c.yuk}` : '';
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
                      {c.rol === 'dağıtım' ? 'Dağıtım' : 'Bakım'} · {ek} · {km(uzaklik)}{musait ? yuk : ''}
                    </Metin>
                  </View>
                  {c.id === enYakin ? <Metin agirlik="kalin" boyut={12} renk={renk.basariYazi}>En yakın</Metin> : null}
                </Pressable>
              );
            })}

            {depoNotu ? <Metin boyut={12} renk={renk.metinIkincil}>{depoNotu}</Metin> : null}
            {isYok || acikAyni ? (
              <View style={[s.not, s.notUyari]}>
                <Metin boyut={13} renk={renk.uyariYazi}>
                  {isYok ?? `Bu istasyonda açık bir ${gorevRenkleri[tur].ad.toLocaleLowerCase('tr')} görevi var (${acikAyni?.calisan_ad ?? 'atanmayı bekliyor'}).`}
                </Metin>
              </View>
            ) : null}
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
            devreDisi={simYok || !kod || !!isYok}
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
  istasyon: {
    flexDirection: 'row', alignItems: 'center', gap: bosluk.m, padding: bosluk.l, borderRadius: kose.bolum, backgroundColor: renk.segmentZemin,
  },
  istasyonNokta: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: renk.yuzey },
  cipler: { gap: bosluk.s, paddingRight: bosluk.s },
  cip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: bosluk.m, height: 40, borderRadius: kose.kart,
    borderWidth: 2, borderColor: renk.kenar,
  },
  cipNokta: { width: 10, height: 10, borderRadius: 5 },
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
