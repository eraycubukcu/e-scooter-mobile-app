import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import type { SekmeParametreleri } from '../../App';
import { hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Ikon } from '../bilesenler/Ikon';
import { olayGorunumu } from '../bilesenler/OlayBandi';
import { GorevKarti, gorevBasligi } from '../bilesenler/SahaBilesenleri';
import { Anahtar, Bolum, BosDurum, Buton, KucukKutu, Metin, Segment, Yukleniyor } from '../bilesenler/Temel';
import { saatDk, sahaSaati } from '../bicim';
import { bosluk, kose, renk } from '../tema';
import { uyari } from '../uyari';
import type { Gorev } from '../tipler';

type Sekme = 'aktif' | 'bekleyen' | 'tamamlanan';

const GRUP: Record<Sekme, Gorev['durum'][]> = {
  aktif: ['atandı', 'yolda', 'uygulanıyor'],
  bekleyen: ['bekliyor'],
  tamamlanan: ['tamamlandı', 'iptal'],
};

const BOS: Record<Sekme, { baslik: string; aciklama: string }> = {
  aktif: { baslik: 'Sahada görev yok', aciklama: 'Haritadan bir istasyon seçip ya da + ile yeni görev oluşturabilirsin.' },
  bekleyen: { baslik: 'Bekleyen görev yok', aciklama: 'Müsait çalışan olmadığında açılan görevler burada sırada bekler.' },
  tamamlanan: { baslik: 'Henüz tamamlanan görev yok', aciklama: 'Biten ve iptal edilen görevler burada listelenir.' },
};

export function GorevlerEkrani() {
  const {
    sim, gorevler, simHatasi, simYenile, gorevIptal, gorevFormunuAc, setSeciliIstasyon, baglanti, sonOlaylar, otomatikAyarla,
  } = useBaglam();
  const [otomatikBekliyor, setOtomatikBekliyor] = useState(false);
  const otomatik = !!sim?.otomatik;

  const otomatikDegistir = async (acik: boolean) => {
    setOtomatikBekliyor(true);
    try {
      await otomatikAyarla(acik);
    } catch (e) {
      uyari('Otomatik mod değiştirilemedi', hataMesaji(e));
    } finally {
      setOtomatikBekliyor(false);
    }
  };
  const gezinti = useNavigation<BottomTabNavigationProp<SekmeParametreleri>>();
  const [sekme, setSekme] = useState<Sekme>('aktif');
  const [yenileniyor, setYenileniyor] = useState(false);

  const sayi = (k: Sekme) => gorevler.filter((g) => GRUP[k].includes(g.durum)).length;
  const liste = gorevler.filter((g) => GRUP[sekme].includes(g.durum));

  const yenile = async () => {
    setYenileniyor(true);
    await simYenile();
    setYenileniyor(false);
  };

  const gorevSecenekleri = (g: Gorev) => {
    const haritada = { text: 'Haritada göster', onPress: () => { setSeciliIstasyon(g.istasyon); gezinti.navigate('Harita'); } };
    const bitti = g.durum === 'tamamlandı' || g.durum === 'iptal';
    uyari(
      `${g.tur} · ${gorevBasligi(g)}`,
      [`İstasyon: ${g.istasyon}`, g.calisan_ad ? `Çalışan: ${g.calisan_ad}` : 'Henüz çalışan atanmadı', `Durum: ${g.asama}`].join('\n'),
      bitti
        ? [haritada, { text: 'Kapat', style: 'cancel' }]
        : [
          haritada,
          {
            text: 'Görevi iptal et',
            style: 'destructive',
            onPress: () => gorevIptal(g.id).catch((e) => uyari('İptal edilemedi', hataMesaji(e))),
          },
          { text: 'Vazgeç', style: 'cancel' },
        ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik="Görevler"
        altBaslik={sim ? sahaSaati(sim) : undefined}
        sag={
          <Pressable
            onPress={() => gorevFormunuAc()}
            disabled={!sim}
            accessibilityRole="button"
            accessibilityLabel="Yeni görev"
            style={({ pressed }) => [s.yeniButon, pressed && { backgroundColor: renk.anaKoyu }, !sim && { opacity: 0.45 }]}
          >
            <Ikon ad="arti" boyut={22} renk={renk.yuzey} />
          </Pressable>
        }
        alt={
          <View style={{ gap: bosluk.m }}>
            <View style={[s.otomatik, otomatik && { backgroundColor: renk.basariZemin }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Metin agirlik="kalin" boyut={14}>Otomatik mod</Metin>
                <Metin boyut={12} renk={renk.metinUcuncul}>
                  {otomatik
                    ? 'Açık · sistem görevleri kendisi oluşturup en yakın çalışana atıyor'
                    : 'Kapalı · görevleri sen oluşturuyorsun'}
                </Metin>
              </View>
              <Anahtar acik={otomatik} onChange={otomatikDegistir} etiket="Otomatik mod" devreDisi={!sim || otomatikBekliyor} />
            </View>
            <Segment<Sekme>
              secenekler={[
                { deger: 'aktif', ad: `Aktif (${sayi('aktif')})` },
                { deger: 'bekleyen', ad: `Bekleyen (${sayi('bekleyen')})` },
                { deger: 'tamamlanan', ad: `Tamamlanan (${sayi('tamamlanan')})` },
              ]}
              deger={sekme}
              onChange={setSekme}
            />
          </View>
        }
      />
      <BaglantiBandi />
      <EkranGovdesi yenileme={<RefreshControl refreshing={yenileniyor} onRefresh={yenile} tintColor={renk.ana} colors={[renk.ana]} />}>
        {!sim ? (
          simHatasi && baglanti === 'bagli' ? (
            <Bolum>
              <BosDurum ikon="baglanti_yok" baslik="Saha verisi alınamadı" aciklama={simHatasi}
                eylem={<Buton baslik="Tekrar dene" tur="cerceve" onPress={yenile} style={{ marginTop: bosluk.s }} />} />
            </Bolum>
          ) : (
            <Yukleniyor metin={baglanti === 'yok' ? 'Sunucu bekleniyor…' : 'Saha verisi hazırlanıyor…'} />
          )
        ) : null}

        {sim ? (
          <Bolum baslik="Filo şu an" ek={`${sim.filo.toplam} bisiklet`} style={{ gap: bosluk.s }}>
            <View style={s.filo}>
              <KucukKutu etiket="İstasyonda" deger={String(sim.filo.istasyonda)} />
              <KucukKutu etiket="Yolculukta" deger={String(sim.filo.yolculukta)} />
              <KucukKutu etiket="Arızalı" deger={String(sim.filo.arizali)} />
              <KucukKutu etiket="Yedek" deger={String(sim.filo.depoda + sim.filo.kamyonette)} />
            </View>
            <Metin boyut={12} renk={renk.metinIkincil}>
              Bugün {sim.bugun.kiralama} kiralama
              {sim.bugun.karsilanamayan ? ` · ${sim.bugun.karsilanamayan} talep bisiklet bulamadı` : ''}
              {sim.bugun.bos_istasyon ? ` · ${sim.bugun.bos_istasyon} istasyon boş` : ''}
              {sim.bugun.dolu_istasyon ? ` · ${sim.bugun.dolu_istasyon} istasyon dolu` : ''}
            </Metin>
          </Bolum>
        ) : null}

        {!sim ? null : liste.length ? (
          liste.map((g) => <GorevKarti key={g.id} gorev={g} sim={sim} onPress={() => gorevSecenekleri(g)} />)
        ) : (
          <Bolum>
            <BosDurum
              ikon="gorevler"
              baslik={BOS[sekme].baslik}
              aciklama={BOS[sekme].aciklama}
              eylem={sekme === 'aktif' ? <Buton baslik="Yeni görev" ikon="arti" tur="cerceve" onPress={() => gorevFormunuAc()} style={{ marginTop: bosluk.s }} /> : undefined}
            />
          </Bolum>
        )}

        {sim && sonOlaylar.length ? (
          <Bolum baslik="Son olaylar" ek="(telefona giden bildirimler)" style={{ gap: bosluk.s }}>
            {sonOlaylar.slice(0, 8).map((o) => {
              const g = olayGorunumu(o);
              return (
                <View key={o.id} style={s.olay}>
                  <View style={[s.olayIkon, { backgroundColor: g.renk }]}>
                    <Ikon ad={g.ikon} boyut={13} renk={renk.yuzey} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Metin agirlik="yariKalin" boyut={13} numberOfLines={1}>{o.baslik}</Metin>
                    <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={2}>{o.mesaj}</Metin>
                  </View>
                  <Metin boyut={11} renk={renk.metinSoluk}>{saatDk(o.zaman)}</Metin>
                </View>
              );
            })}
          </Bolum>
        ) : null}
      </EkranGovdesi>
    </View>
  );
}

const s = StyleSheet.create({
  yeniButon: { width: 44, height: 44, borderRadius: kose.kart, backgroundColor: renk.ana, alignItems: 'center', justifyContent: 'center' },
  olay: { flexDirection: 'row', gap: bosluk.m, alignItems: 'flex-start', paddingTop: bosluk.s, borderTopWidth: 1, borderTopColor: renk.ayirici },
  olayIkon: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  filo: { flexDirection: 'row', gap: bosluk.s },
  otomatik: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l, padding: bosluk.l, borderRadius: kose.kart, backgroundColor: renk.yuzeyIkincil },
});
