import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Circle, LatLng, MapStyleElement, Marker, Polygon, Polyline } from '../harita';

import { useBaglam } from '../baglam';
import { hataMesaji } from '../api';
import { tarihKisa } from '../bicim';
import { BaglantiBandi, BaglantiRozeti, EkranBasligi } from '../bilesenler/EkranKabi';
import { BolgePaneli } from '../bilesenler/BolgePaneli';
import { IstasyonPaneli } from '../bilesenler/IstasyonPaneli';
import { HavaKarti } from '../bilesenler/HavaKarti';
import { CalisanTelefonu } from '../bilesenler/CalisanTelefonu';
import { Ikon } from '../bilesenler/Ikon';
import { CalisanKarti, calisanKonumu } from '../bilesenler/SahaBilesenleri';
import { Metin } from '../bilesenler/Temel';
import { bosluk, calisanDurumRenkleri, eksikBolge, golge, istasyonRenkleri, kose, renk, tipRenkleri } from '../tema';
import { uyari } from '../uyari';
import type { Bolge, BolgePlani, Calisan, Koordinat, SahaIstasyonu } from '../tipler';

const KONYA = { latitude: 37.93, longitude: 32.49, latitudeDelta: 0.22, longitudeDelta: 0.22 };
// Hava kartı üstte, butonlar sağda: bölgeler bunların altında kalmasın
const KENAR = { top: 120, right: 72, bottom: 48, left: 32 };
const YAKIN_DELTA = 0.05; // bu enlem aralığından yakında bölge rozetleri gizlenir

const nokta = ([latitude, longitude]: [number, number]): LatLng => ({ latitude, longitude });

export function HaritaEkrani() {
  const {
    bolgeler, plan, hava, baglanti, seciliBolge, setSeciliBolge, istasyonlar, istasyonlariYukle,
    sim, simBolgeleri, calisanlar, gorevler, gorevFormunuAc, seciliIstasyon, setSeciliIstasyon,
  } = useBaglam();
  const harita = useRef<MapView>(null);
  const [haritaHazir, setHaritaHazir] = useState(false);
  const [istasyonKatmani, setIstasyonKatmani] = useState(true);
  // Yakınlaşınca bölge rozetleri gizlenir: istasyonlar okunur ve dokunulabilir kalır
  const [yakin, setYakin] = useState(false);
  const [seciliCalisanId, setSeciliCalisanId] = useState<number | null>(null);
  const [telefonId, setTelefonId] = useState<number | null>(null);
  const seciliCalisan = calisanlar.find((c) => c.id === seciliCalisanId) ?? null;
  const telefonCalisan = calisanlar.find((c) => c.id === telefonId) ?? null;
  const bolgeSec = useCallback((b: number) => {
    setSeciliCalisanId(null);
    setSeciliIstasyon(null);
    setSeciliBolge(b);
  }, [setSeciliBolge, setSeciliIstasyon]);
  const istasyonSec = useCallback((kod: string) => {
    setSeciliCalisanId(null);
    setSeciliIstasyon(kod);
  }, [setSeciliIstasyon]);
  const canliIstasyon = sim?.istasyonlar.find((i) => i.kod === seciliIstasyon) ?? null;
  // Bölgede bugün gerçekleşen kiralama (plan günü filonun günüyse)
  const bugunBolge = useMemo(() => {
    const m = new Map<number, number>();
    if (!simBolgeleri.size) return m;
    for (const i of sim?.istasyonlar ?? []) m.set(i.bolge, (m.get(i.bolge) ?? 0) + i.bugun_kiralama);
    return m;
  }, [sim, simBolgeleri]);

  const planBolge = useMemo(() => new Map(plan?.bolgeler.map((b) => [b.bolge, b]) ?? []), [plan]);

  // Seçili bölge yoksa: en çok eksiği olan, yoksa en yüksek tahminli
  const varsayilan = useMemo(() => {
    if (!plan?.bolgeler.length) return bolgeler[0]?.bolge ?? null;
    return [...plan.bolgeler].sort((a, b) => (b.eksik_arac ?? 0) - (a.eksik_arac ?? 0) || b.tahmin_kiralama - a.tahmin_kiralama)[0].bolge;
  }, [plan, bolgeler]);
  const secili = bolgeler.find((b) => b.bolge === (seciliBolge ?? varsayilan)) ?? null;

  const tumunuGoster = useCallback(() => {
    const noktalar = bolgeler.flatMap((b) => b.poligon.map(nokta));
    if (noktalar.length) harita.current?.fitToCoordinates(noktalar, { edgePadding: KENAR, animated: true });
  }, [bolgeler]);

  // İlk açılışta tüm bölgeleri sığdır
  const sigdirildi = useRef(false);
  useEffect(() => {
    if (haritaHazir && bolgeler.length && !sigdirildi.current) {
      sigdirildi.current = true;
      tumunuGoster();
    }
  }, [haritaHazir, bolgeler, tumunuGoster]);

  // Başka ekrandan (bildirim, çalışan telefonu) istasyon seçilince ona yakınlaş
  const istasyonKonumu = canliIstasyon?.konum;
  useEffect(() => {
    if (!haritaHazir || !istasyonKonumu) return;
    harita.current?.animateToRegion(
      { latitude: istasyonKonumu[0] - 0.004, longitude: istasyonKonumu[1], latitudeDelta: 0.03, longitudeDelta: 0.03 }, 400,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca seçim değişince
  }, [seciliIstasyon, haritaHazir]);

  // Başka ekrandan (Plan → "Haritada göster") bölge seçilince ona odaklan
  useEffect(() => {
    if (!haritaHazir || seciliBolge == null) return;
    const b = bolgeler.find((x) => x.bolge === seciliBolge);
    if (b) harita.current?.fitToCoordinates(b.poligon.map(nokta), { edgePadding: { ...KENAR, top: 160, bottom: 80 }, animated: true });
  }, [seciliBolge, haritaHazir, bolgeler]);

  const katmanDegistir = async () => {
    const yeni = !istasyonKatmani;
    setIstasyonKatmani(yeni);
    if (yeni && !sim) {
      try {
        await istasyonlariYukle();
      } catch (e) {
        setIstasyonKatmani(false);
        uyari('İstasyonlar yüklenemedi', hataMesaji(e));
      }
    }
  };

  const altBaslik = plan
    ? `${tarihKisa(plan.tarih)} planı · ${plan.gun_tipi}${plan.hava_kaynagi === 'Senaryo' ? ' · senaryo' : ''}`
    : baglanti === 'yok' ? 'Sunucu bekleniyor' : 'Plan yükleniyor…';

  return (
    <View style={s.kap}>
      <EkranBasligi baslik="Konya Bisiklet" altBaslik={altBaslik} sag={<BaglantiRozeti />} />
      <BaglantiBandi />
      <View style={s.haritaAlani}>
        <MapView
          ref={harita}
          style={StyleSheet.absoluteFill}
          initialRegion={KONYA}
          onMapReady={() => setHaritaHazir(true)}
          onRegionChangeComplete={(b) => setYakin(b.latitudeDelta < YAKIN_DELTA)}
          mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
          customMapStyle={Platform.OS === 'android' ? SOLUK_HARITA : undefined}
          showsPointsOfInterests={false}
          showsCompass={false}
          toolbarEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
        >
          {bolgeler.map((b) => (
            <BolgeKatmani
              key={b.bolge}
              bolge={b}
              plan={planBolge.get(b.bolge)}
              secili={!seciliCalisan && !canliIstasyon && secili?.bolge === b.bolge}
              rozet={!yakin || !istasyonKatmani}
              onSec={bolgeSec}
            />
          ))}
          {sim ? <DepoIsaretcisi konum={sim.depo} /> : null}
          {calisanlar.map((c) =>
            c.hedef ? (
              <Polyline
                key={`rota-${c.id}`}
                coordinates={[nokta(c.konum), nokta(c.hedef)]}
                strokeColor={calisanDurumRenkleri[c.durum].nokta}
                strokeWidth={seciliCalisanId === c.id ? 3 : 2}
                lineDashPattern={[6, 5]}
                zIndex={8}
              />
            ) : null,
          )}
          {calisanlar.map((c) => (
            <CalisanIsaretcisi key={c.id} calisan={c} secili={seciliCalisanId === c.id} onSec={() => setSeciliCalisanId(c.id)} />
          ))}
          {istasyonKatmani && sim?.istasyonlar.map((i) => (
            <IstasyonIsaretcisi key={i.kod} istasyon={i} secili={!seciliCalisan && seciliIstasyon === i.kod} onSec={istasyonSec} />
          ))}
          {istasyonKatmani && !sim && istasyonlar?.map((i) => {
            const b = bolgeler.find((x) => x.bolge === i.bolge);
            const r = tipRenkleri(b?.kullanim_tipi ?? '', b?.renk).cizgi;
            return (
              <Circle
                key={i.kod}
                center={{ latitude: i.enlem, longitude: i.boylam }}
                radius={70}
                fillColor={`${r}CC`}
                strokeColor={renk.yuzey}
                strokeWidth={1.5}
                zIndex={5}
              />
            );
          })}
        </MapView>

        {baglanti !== 'yok' ? (
          <View style={s.havaKap} pointerEvents="box-none">
            <HavaKarti hava={hava} kiralama={plan?.sehir.toplam_tahmin ?? null} />
          </View>
        ) : null}

        <View style={s.butonlar}>
          <HaritaButonu ikon="hedef" etiket="Tüm bölgeleri göster" onPress={tumunuGoster} />
          <HaritaButonu ikon="katmanlar" etiket={istasyonKatmani ? 'İstasyonları gizle' : 'İstasyonları göster'} onPress={katmanDegistir} aktif={istasyonKatmani} />
        </View>
      </View>

      {seciliCalisan ? (
        <View style={s.calisanPaneli}>
          <View style={s.tutamac} />
          <CalisanKarti calisan={seciliCalisan} alt={calisanKonumu(seciliCalisan, sim)} onPress={() => setTelefonId(seciliCalisan.id)} />
          <Metin boyut={12} renk={renk.metinSoluk} style={{ textAlign: 'center' }}>Bildirimlerini görmek için karta dokun</Metin>
        </View>
      ) : canliIstasyon ? (
        <IstasyonPaneli
          istasyon={canliIstasyon}
          gorevler={gorevler.filter((g) => g.istasyon === canliIstasyon.kod && !['tamamlandı', 'iptal'].includes(g.durum))}
          onGorevOlustur={() => gorevFormunuAc({ istasyon: canliIstasyon.kod })}
          onKapat={() => setSeciliIstasyon(null)}
        />
      ) : secili ? (
        <BolgePaneli
          bolge={secili}
          plan={planBolge.get(secili.bolge)}
          canli={simBolgeleri.get(secili.bolge) ?? sim?.bolgeler.find((b) => b.bolge === secili.bolge)}
          bugunKiralama={bugunBolge.get(secili.bolge)}
          gorevler={gorevler.filter((g) => g.bolge === secili.bolge && !['tamamlandı', 'iptal'].includes(g.durum))}
          onGorevOlustur={() =>
            sim
              ? gorevFormunuAc({ bolge: secili.bolge })
              : uyari('Saha verisi hazır değil', 'Sunucu bağlanıp modeller eğitilince görev oluşturulabilir.')
          }
        />
      ) : null}

      {telefonCalisan ? (
        <CalisanTelefonu
          calisan={telefonCalisan}
          kapat={() => setTelefonId(null)}
          onYolTarifi={(kod) => {
            setTelefonId(null);
            istasyonSec(kod);
          }}
        />
      ) : null}
    </View>
  );
}

function BolgeKatmani({
  bolge, plan, secili, rozet, onSec,
}: { bolge: Bolge; plan: BolgePlani | undefined; secili: boolean; rozet: boolean; onSec: (b: number) => void }) {
  const tip = tipRenkleri(bolge.kullanim_tipi, bolge.renk);
  const eksik = (plan?.eksik_arac ?? 0) > 0;
  const etiket = plan
    ? eksik ? `B${bolge.bolge} · −${plan.eksik_arac}` : `B${bolge.bolge} · ${plan.gerekli_arac}`
    : `B${bolge.bolge}`;

  const izle = useYenidenCiz(`${etiket}|${eksik}|${secili}`);

  return (
    <>
      <Polygon
        coordinates={bolge.poligon.map(nokta)}
        fillColor={tip.dolgu}
        strokeColor={eksik ? eksikBolge.cizgi : tip.cizgi}
        strokeWidth={secili ? 3.5 : eksik ? 2.5 : 2}
        lineDashPattern={eksik ? eksikBolge.kesik : undefined}
        tappable
        onPress={() => onSec(bolge.bolge)}
        zIndex={secili ? 2 : 1}
      />
      {/* Rozet bölge merkezinde, istasyonların üstünde; yakınlaşınca gizlenir */}
      {rozet ? <Marker
        coordinate={nokta(bolge.merkez as [number, number])}
        anchor={{ x: 0.5, y: 0.5 }}
        onPress={() => onSec(bolge.bolge)}
        tracksViewChanges={izle}
        zIndex={22}
        accessibilityLabel={`Bölge ${bolge.bolge}, ${plan ? `${plan.gerekli_arac} bisiklet hedefi${eksik ? `, ${plan.eksik_arac} eksik` : ''}` : ''}`}
      >
        <View
          style={[
            s.rozet,
            { borderColor: eksik ? eksikBolge.cizgi : tip.cizgi, backgroundColor: eksik ? eksikBolge.rozetZemin : renk.yuzey },
            secili && s.rozetSecili,
          ]}
        >
          <Metin agirlik="kalin" boyut={12} renk={eksik ? eksikBolge.rozetYazi : renk.metin}>{etiket}</Metin>
        </View>
      </Marker> : null}
    </>
  );
}

/** İstasyon: doluluğa göre renkli nokta; seçiliyken kiralanabilir bisiklet sayısı */
function IstasyonIsaretcisi({ istasyon: i, secili, onSec }: { istasyon: SahaIstasyonu; secili: boolean; onSec: (kod: string) => void }) {
  const r = istasyonRenkleri[i.durum];
  const izle = useYenidenCiz(`${i.durum}|${secili}|${secili ? i.bisiklet : ''}|${i.arizali > 0}`);
  return (
    <Marker
      coordinate={nokta(i.konum)}
      anchor={{ x: 0.5, y: 0.5 }}
      onPress={() => onSec(i.kod)}
      tracksViewChanges={izle}
      zIndex={secili ? 25 : 15}
      accessibilityLabel={`${i.ad}, ${i.bisiklet} bisiklet, ${i.yuva} yuva, ${r.ad}`}
    >
      <View style={[secili ? s.istasyonSecili : s.istasyon, { backgroundColor: r.nokta }, i.arizali > 0 && !secili && s.istasyonAriza]}>
        {secili ? <Metin agirlik="kalin" boyut={12} renk={renk.yuzey}>{i.bisiklet}</Metin> : null}
      </View>
    </Marker>
  );
}

/** Çalışan: rolüne göre ikon (kamyonet / anahtar), durumuna göre renk */
function CalisanIsaretcisi({ calisan: c, secili, onSec }: { calisan: Calisan; secili: boolean; onSec: () => void }) {
  const r = calisanDurumRenkleri[c.durum];
  const izle = useYenidenCiz(`${c.durum}|${secili}`);
  return (
    <Marker
      coordinate={nokta(c.konum)}
      anchor={{ x: 0.5, y: 0.5 }}
      onPress={onSec}
      tracksViewChanges={izle}
      zIndex={secili ? 30 : 20}
      accessibilityLabel={`${c.ad}, ${r.ad}`}
    >
      <View style={[s.calisan, { backgroundColor: r.nokta }, secili && s.calisanSecili]}>
        <Ikon ad={c.rol === 'dağıtım' ? 'kamyonet' : 'anahtar'} boyut={secili ? 16 : 12} renk={renk.yuzey} />
      </View>
    </Marker>
  );
}

function DepoIsaretcisi({ konum }: { konum: Koordinat }) {
  const izle = useYenidenCiz('depo');
  return (
    <Marker coordinate={nokta(konum)} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={izle} zIndex={9} accessibilityLabel="Depo">
      <View style={s.depo}>
        <Ikon ad="depo" boyut={14} renk={renk.yuzey} />
      </View>
    </Marker>
  );
}

/** Android: özel işaretçi görünümü yalnızca `anahtar` değişince kısa süre yeniden çizilir */
function useYenidenCiz(anahtar: string): boolean {
  const [izle, setIzle] = useState(true);
  const [onceki, setOnceki] = useState(anahtar);
  if (anahtar !== onceki) {
    setOnceki(anahtar);
    setIzle(true);
  }
  useEffect(() => {
    if (!izle) return;
    const t = setTimeout(() => setIzle(false), 600);
    return () => clearTimeout(t);
  }, [izle]);
  return izle;
}

function HaritaButonu({ ikon, etiket, onPress, aktif }: { ikon: 'hedef' | 'katmanlar'; etiket: string; onPress: () => void; aktif?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etiket}
      accessibilityState={{ selected: !!aktif }}
      style={({ pressed }) => [s.haritaButonu, aktif && { backgroundColor: renk.anaAcik }, pressed && { opacity: 0.7 }]}
    >
      <Ikon ad={ikon} boyut={20} renk={aktif ? renk.ana : renk.metin} />
    </Pressable>
  );
}

// Google Maps (Android) için tasarımdaki soluk zemin: gri arazi, beyaz yollar, sade etiketler
const SOLUK_HARITA: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#E9EBE5' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5B6270' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F3F4F1' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#D6E7CF' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9097A0' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#D3D6CF' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit.line', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#B9A6E8' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#CFE2DE' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#D3D6CF' }] },
];

const s = StyleSheet.create({
  kap: { flex: 1, backgroundColor: renk.arkaplan },
  haritaAlani: { flex: 1, backgroundColor: renk.haritaZemin },
  havaKap: { position: 'absolute', top: bosluk.l, left: bosluk.l, right: bosluk.l },
  butonlar: { position: 'absolute', right: bosluk.l, top: 104, gap: bosluk.s },
  haritaButonu: {
    width: 44, height: 44, borderRadius: kose.kart, backgroundColor: renk.yuzey, alignItems: 'center', justifyContent: 'center', ...golge.buton,
  },
  rozet: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: kose.tam, borderWidth: 2 },
  istasyon: { width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: renk.yuzey },
  istasyonAriza: { borderColor: renk.uyari },
  istasyonSecili: {
    minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 6, borderWidth: 3, borderColor: renk.yuzey,
    alignItems: 'center', justifyContent: 'center', ...golge.buton,
  },
  rozetSecili: { transform: [{ scale: 1.08 }] },
  calisan: {
    width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: renk.yuzey, alignItems: 'center', justifyContent: 'center', ...golge.buton,
  },
  calisanSecili: { width: 32, height: 32, borderRadius: 16, borderWidth: 3 },
  depo: { width: 26, height: 26, borderRadius: 7, backgroundColor: renk.metin, borderWidth: 2, borderColor: renk.yuzey, alignItems: 'center', justifyContent: 'center' },
  calisanPaneli: {
    backgroundColor: renk.yuzey, borderTopLeftRadius: kose.sayfa, borderTopRightRadius: kose.sayfa, marginTop: -18,
    paddingTop: bosluk.m, paddingHorizontal: bosluk.xxl, paddingBottom: bosluk.xl, gap: bosluk.m, ...golge.panel,
  },
  tutamac: { width: 40, height: 4, borderRadius: 2, backgroundColor: renk.kenarGuclu, alignSelf: 'center' },
});
