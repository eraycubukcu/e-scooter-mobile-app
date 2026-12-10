import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import type { SekmeParametreleri } from '../../App';
import { useBaglam } from '../baglam';
import { araliklar, saat, sayi, sayiKisa, tarihUzun } from '../bicim';
import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Ikon } from '../bilesenler/Ikon';
import { ModelBasarimKarti } from '../bilesenler/ModelBasarimKarti';
import { SaatGrafigi } from '../bilesenler/SaatGrafigi';
import { Bolum, BosDurum, Buton, KucukKutu, Metin, Yukleniyor } from '../bilesenler/Temel';
import { UyariKarti } from '../bilesenler/UyariKarti';
import { bosluk, kose, renk, tipRenkleri } from '../tema';
import type { Hava, Senaryo, Uyari } from '../tipler';

type SenaryoTuru = 'gunesli' | 'yagmurlu';

export function PlanEkrani() {
  const {
    plan, hava, planGunu, planGunuDegistir, planTarihi, planYukleniyor, planHatasi, planYenile,
    senaryoAyarla, senaryoIsleniyor, setSeciliBolge, bolgeler, baglanti, sim, gorevFormunuAc,
  } = useBaglam();
  const gezinti = useNavigation<BottomTabNavigationProp<SekmeParametreleri>>();

  // Yağmur senaryosu gerçek tahminin sıcaklıklarını kullanır; senaryo etkinken son gerçek hava saklanır
  const [gercekHava, setGercekHava] = useState<Hava | null>(null);
  if (hava && hava.kaynak !== 'Senaryo' && hava !== gercekHava) setGercekHava(hava);

  const etkinSenaryo: SenaryoTuru | null =
    hava?.kaynak === 'Senaryo' && hava.senaryo ? (hava.senaryo.yagis_baslangic != null ? 'yagmurlu' : 'gunesli') : null;

  const senaryoSec = (tur: SenaryoTuru) => {
    if (etkinSenaryo === tur) return senaryoAyarla(null);
    const taban = gercekHava?.ozet ?? { sicaklik_max: 12, sicaklik_min: 3 };
    const senaryo: Senaryo =
      tur === 'gunesli'
        ? { tarih: planTarihi, sicaklik_max: 24, sicaklik_min: 12 }
        : {
          tarih: planTarihi,
          sicaklik_max: Math.round(taban.sicaklik_max),
          sicaklik_min: Math.round(taban.sicaklik_min),
          yagis_baslangic: 12,
          yagis_bitis: 18,
          yagis_mm_saat: 2,
          kar: taban.sicaklik_max <= 1,
        };
    return senaryoAyarla(senaryo);
  };

  // Uyarıdan görev: türü ve adedi uyarı metninden çıkar
  const gorevAc = (u: Uyari) => {
    // Bölge düzeyindeki uyarıdan açılır; form o bölgenin en ihtiyaçlı istasyonunu seçer
    const tur = u.id.endsWith('-birikim') ? 'TOPLAMA' : 'TAKVİYE';
    gorevFormunuAc({ bolge: u.bolge ?? undefined, tur });
  };

  const haritadaGoster = (b: number) => {
    setSeciliBolge(b);
    gezinti.navigate('Harita');
  };

  // Plan günü filonun günüyse (bugün) gerçekleşen kiralamalar tahminle yan yana
  const bugun = sim && plan && sim.tarih === plan.tarih ? sim.bugun : null;
  const kaynak = plan?.hava_kaynagi === 'Senaryo' ? 'senaryo' : plan?.hava_kaynagi === 'Open-Meteo' ? 'Open-Meteo' : 'iklim ortalaması';
  const uyarilar = plan?.uyarilar.filter((u) => u.tur !== 'BİLGİ') ?? [];
  const soguk = (gercekHava?.ozet.sicaklik_max ?? 10) <= 1;

  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik={planGunu === 'yarin' ? 'Yarının planı' : 'Bugünün planı'}
        altBaslik={plan ? `${tarihUzun(plan.tarih)} · ${plan.gun_tipi} · ${kaynak}` : tarihUzun(planTarihi)}
        sag={
          <Pressable
            onPress={() => planGunuDegistir(planGunu === 'yarin' ? 'bugun' : 'yarin')}
            accessibilityRole="button"
            accessibilityLabel={`Plan tarihi: ${planGunu === 'yarin' ? 'yarın' : 'bugün'}. Değiştirmek için dokunun`}
            style={({ pressed }) => [s.tarihButonu, pressed && { backgroundColor: renk.segmentZemin }]}
          >
            <Metin agirlik="yariKalin" boyut={13}>{planGunu === 'yarin' ? 'Yarın' : 'Bugün'} ⇄</Metin>
          </Pressable>
        }
        alt={
          <View style={s.senaryolar}>
            <SenaryoButonu
              metin="Senaryo: 24 °C güneşli" etkin={etkinSenaryo === 'gunesli'} isleniyor={senaryoIsleniyor}
              renkler={{ kenar: renk.ana, zemin: renk.anaAcik, yazi: renk.ana }} onPress={() => senaryoSec('gunesli')}
              devreDisi={baglanti !== 'bagli'}
            />
            <SenaryoButonu
              metin={soguk ? 'Senaryo: karlı' : 'Senaryo: yağmurlu'} etkin={etkinSenaryo === 'yagmurlu'} isleniyor={senaryoIsleniyor}
              renkler={{ kenar: renk.bilgi, zemin: renk.bilgiZemin, yazi: renk.bilgiYazi }} onPress={() => senaryoSec('yagmurlu')}
              devreDisi={baglanti !== 'bagli'}
            />
          </View>
        }
      />
      <BaglantiBandi />
      <EkranGovdesi yenileme={<RefreshControl refreshing={planYukleniyor && !!plan} onRefresh={planYenile} tintColor={renk.ana} colors={[renk.ana]} />}>
        {!plan ? (
          planHatasi ? (
            <Bolum>
              <BosDurum ikon="baglanti_yok" baslik="Plan alınamadı" aciklama={planHatasi} eylem={<Buton baslik="Tekrar dene" tur="cerceve" onPress={planYenile} style={{ marginTop: bosluk.s }} />} />
            </Bolum>
          ) : (
            <Yukleniyor metin={baglanti === 'yok' ? 'Sunucu bekleniyor…' : 'Plan hazırlanıyor…'} />
          )
        ) : (
          <>
            {etkinSenaryo ? (
              <View style={s.senaryoBandi}>
                <Metin boyut={12} renk={renk.ana} style={{ flex: 1 }}>
                  Senaryo etkin: sayılar gerçek tahmin değil, “{etkinSenaryo === 'gunesli' ? '24 °C güneşli' : soguk ? 'karlı' : 'yağmurlu'}” varsayımıyla hesaplandı.
                </Metin>
                <Pressable onPress={() => senaryoAyarla(null)} hitSlop={8} accessibilityRole="button">
                  <Metin agirlik="yariKalin" boyut={12} renk={renk.ana}>Kaldır</Metin>
                </Pressable>
              </View>
            ) : null}

            <View style={s.ozet}>
              <KucukKutu buyuk zemin={renk.yuzey} etiket="Tahmin" deger={sayiKisa(plan.sehir.toplam_tahmin, 0)} />
              {bugun ? (
                <KucukKutu buyuk zemin={renk.yuzey} etiket="Gerçekleşen" deger={String(bugun.kiralama)} />
              ) : (
                <KucukKutu buyuk zemin={renk.yuzey} etiket="Bisiklet" deger={String(plan.sehir.toplam_arac)} />
              )}
              <KucukKutu buyuk zemin={renk.yuzey} etiket="Yoğun saat" deger={plan.sehir.yogun_saatler.length ? araliklar(plan.sehir.yogun_saatler) : 'Yok'} />
            </View>

            <Bolum style={s.kart12}>
              <View style={s.grafikBaslik}>
                <Metin agirlik="kalin" boyut={14}>Şehir geneli saatlik tahmin</Metin>
                <Metin boyut={11} renk={renk.metinIkincil}>kiralama / saat</Metin>
              </View>
              <SaatGrafigi
                degerler={plan.sehir.saatlik.map((x) => x.profil_tahmin)}
                yogunSaatler={plan.sehir.yogun_saatler}
                gerceklesen={bugun?.saatlik}
                simdikiSaat={bugun ? Number(sim?.saat_metni.slice(0, 2)) : undefined}
              />
              {bugun ? (
                <Metin boyut={12} renk={renk.metinIkincil}>
                  Sahada bugün {bugun.kiralama} kiralama{bugun.karsilanamayan ? `, ${bugun.karsilanamayan} talep bisiklet bulamadı` : ''} · model günün tamamı için ≈{sayiKisa(plan.sehir.toplam_tahmin, 0)} bekliyor.
                </Metin>
              ) : null}
            </Bolum>

            <View style={{ gap: bosluk.s }}>
              <Metin agirlik="kalin" boyut={14}>Uyarılar</Metin>
              {uyarilar.length ? (
                uyarilar.map((u) => (
                  <UyariKarti
                    key={u.id}
                    uyari={u}
                    onBolgeGoster={haritadaGoster}
                    onGorevOlustur={sim && u.tur === 'DAĞITIM' ? gorevAc : undefined}
                  />
                ))
              ) : (
                <View style={s.uyariYok}>
                  <Ikon ad="onay" boyut={18} renk={renk.basari} />
                  <Metin boyut={13} renk={renk.metinUcuncul} style={{ flex: 1 }}>Uyarı yok; plan sorunsuz görünüyor.</Metin>
                </View>
              )}
            </View>

            <Bolum baslik="Bölge planı" style={[s.kart12, { gap: 6 }]}>
              <View style={s.tabloSatiri}>
                {['Bölge', 'Tip', 'Tahmin', 'Hedef', 'Hazır'].map((b, i) => (
                  <Metin key={b} agirlik="yariKalin" boyut={11} renk={renk.metinIkincil} style={SUTUN[i]}>{b}</Metin>
                ))}
              </View>
              {plan.bolgeler.map((b) => {
                const tip = tipRenkleri(b.kullanim_tipi, bolgeler.find((x) => x.bolge === b.bolge)?.renk);
                return (
                  <Pressable
                    key={b.bolge}
                    onPress={() => haritadaGoster(b.bolge)}
                    accessibilityRole="button"
                    accessibilityLabel={`Bölge ${b.bolge}, ${tip.kisa}, tahmin ${sayi(b.tahmin_kiralama)}, ${b.gerekli_arac} bisiklet, hazır ${saat(b.hazir_olma_saati)}. Haritada göster`}
                    style={({ pressed }) => [s.tabloSatiri, s.tabloVeri, pressed && { backgroundColor: renk.yuzeyIkincil }]}
                  >
                    <Metin agirlik="kalin" boyut={13} style={SUTUN[0]}>B{b.bolge}</Metin>
                    <View style={[SUTUN[1], s.tipHucre]}>
                      <View style={[s.tipNokta, { backgroundColor: tip.cizgi }]} />
                      <Metin boyut={13} numberOfLines={1}>{tip.kisa}</Metin>
                    </View>
                    <Metin boyut={13} style={SUTUN[2]}>{sayi(b.tahmin_kiralama)}</Metin>
                    <Metin boyut={13} style={SUTUN[3]} agirlik={b.eksik_arac ? 'yariKalin' : 'normal'} renk={b.eksik_arac ? renk.hataYazi : renk.metin}>
                      {b.eksik_arac ? `${b.gerekli_arac} · −${b.eksik_arac}` : b.gerekli_arac}
                    </Metin>
                    <Metin boyut={13} style={SUTUN[4]}>{saat(b.hazir_olma_saati)}</Metin>
                  </Pressable>
                );
              })}
            </Bolum>

            <ModelBasarimKarti />
          </>
        )}
      </EkranGovdesi>
    </View>
  );
}

function SenaryoButonu({
  metin, etkin, isleniyor, renkler, onPress, devreDisi,
}: {
  metin: string; etkin: boolean; isleniyor: boolean; renkler: { kenar: string; zemin: string; yazi: string };
  onPress: () => void; devreDisi?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={isleniyor || devreDisi}
      accessibilityRole="button"
      accessibilityState={{ selected: etkin, busy: isleniyor, disabled: !!devreDisi }}
      accessibilityHint={etkin ? 'Senaryoyu kaldırır' : 'Bu hava varsayımıyla planı yeniden hesaplar'}
      style={({ pressed }) => [
        s.senaryo,
        { borderColor: renkler.kenar, backgroundColor: etkin ? renkler.kenar : renkler.zemin, borderStyle: etkin ? 'solid' : 'dashed' },
        (pressed || devreDisi) && { opacity: 0.6 },
      ]}
    >
      {isleniyor && !etkin ? <ActivityIndicator size="small" color={renkler.yazi} /> : etkin ? <Ikon ad="onay" boyut={15} renk={renk.yuzey} /> : null}
      <Metin agirlik="yariKalin" boyut={13} renk={etkin ? renk.yuzey : renkler.yazi} numberOfLines={1}>{metin}</Metin>
    </Pressable>
  );
}

const SUTUN = [{ width: 52 }, { flex: 1, minWidth: 0 }, { width: 50 }, { width: 46 }, { width: 46 }] as const;

const s = StyleSheet.create({
  tarihButonu: {
    height: 36, paddingHorizontal: bosluk.l, borderRadius: kose.kutu, borderWidth: 1, borderColor: renk.kenarGuclu,
    backgroundColor: renk.yuzey, justifyContent: 'center',
  },
  senaryolar: { flexDirection: 'row', gap: bosluk.s },
  senaryo: {
    flex: 1, height: 38, borderRadius: kose.kutu, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingHorizontal: bosluk.s,
  },
  senaryoBandi: {
    flexDirection: 'row', alignItems: 'center', gap: bosluk.m, padding: bosluk.m, borderRadius: kose.kutu,
    backgroundColor: renk.anaAcik, borderWidth: 1, borderColor: renk.anaKenar,
  },
  ozet: { flexDirection: 'row', gap: bosluk.s },
  kart12: { borderRadius: kose.kart, padding: bosluk.l },
  grafikBaslik: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  uyariYok: { flexDirection: 'row', alignItems: 'center', gap: bosluk.m, padding: bosluk.l, borderRadius: kose.kart, backgroundColor: renk.yuzey },
  tabloSatiri: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabloVeri: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: renk.ayirici },
  tipHucre: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tipNokta: { width: 8, height: 8, borderRadius: 4 },
});
