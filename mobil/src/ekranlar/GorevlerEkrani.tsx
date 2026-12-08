import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import type { SekmeParametreleri } from '../../App';
import { hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Ikon } from '../bilesenler/Ikon';
import { GorevKarti, gorevBasligi } from '../bilesenler/SahaBilesenleri';
import { Anahtar, Bolum, BosDurum, Buton, Metin, Segment, Yukleniyor } from '../bilesenler/Temel';
import { bosluk, kose, renk } from '../tema';
import type { Gorev } from '../tipler';

type Sekme = 'aktif' | 'bekleyen' | 'tamamlanan';

const GRUP: Record<Sekme, Gorev['durum'][]> = {
  aktif: ['atandı', 'yolda', 'uygulanıyor'],
  bekleyen: ['bekliyor'],
  tamamlanan: ['tamamlandı', 'iptal'],
};

const BOS: Record<Sekme, { baslik: string; aciklama: string }> = {
  aktif: { baslik: 'Sahada görev yok', aciklama: 'Haritadan bir bölge seçip ya da + ile yeni görev oluşturabilirsin.' },
  bekleyen: { baslik: 'Bekleyen görev yok', aciklama: 'Müsait çalışan olmadığında açılan görevler burada sırada bekler.' },
  tamamlanan: { baslik: 'Henüz tamamlanan görev yok', aciklama: 'Biten ve iptal edilen görevler burada listelenir.' },
};

export function GorevlerEkrani() {
  const { sim, gorevler, simHatasi, simYenile, gorevIptal, gorevFormunuAc, setSeciliBolge, baglanti } = useBaglam();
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
    const haritada = { text: 'Haritada göster', onPress: () => { setSeciliBolge(g.bolge); gezinti.navigate('Harita'); } };
    const bitti = g.durum === 'tamamlandı' || g.durum === 'iptal';
    Alert.alert(
      `${g.tur} · ${gorevBasligi(g)}`,
      [g.calisan_ad ? `Çalışan: ${g.calisan_ad}` : 'Henüz çalışan atanmadı', `Durum: ${g.asama}`].join('\n'),
      bitti
        ? [haritada, { text: 'Kapat', style: 'cancel' }]
        : [
          haritada,
          {
            text: 'Görevi iptal et',
            style: 'destructive',
            onPress: () => gorevIptal(g.id).catch((e) => Alert.alert('İptal edilemedi', hataMesaji(e))),
          },
          { text: 'Vazgeç', style: 'cancel' },
        ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik="Görevler"
        altBaslik={sim ? `Simülasyon saati ${sim.saat_metni}${sim.duraklatildi ? ' · duraklatıldı' : ''}` : undefined}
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
            <View style={s.otomatik}>
              <View style={{ flex: 1, gap: 2 }}>
                <Metin agirlik="kalin" boyut={14}>Otomatik mod</Metin>
                <Metin boyut={12} renk={renk.metinIkincil}>Kapalı · görevleri sen oluşturuyorsun</Metin>
              </View>
              {/* Aşama 8: otomatik görev üretimi */}
              <Anahtar acik={false} onChange={() => undefined} etiket="Otomatik mod (yakında)" devreDisi />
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
              <BosDurum ikon="baglanti_yok" baslik="Simülasyon alınamadı" aciklama={simHatasi}
                eylem={<Buton baslik="Tekrar dene" tur="cerceve" onPress={yenile} style={{ marginTop: bosluk.s }} />} />
            </Bolum>
          ) : (
            <Yukleniyor metin={baglanti === 'yok' ? 'Sunucu bekleniyor…' : 'Simülasyon başlatılıyor…'} />
          )
        ) : liste.length ? (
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
      </EkranGovdesi>
    </View>
  );
}

const s = StyleSheet.create({
  yeniButon: { width: 44, height: 44, borderRadius: kose.kart, backgroundColor: renk.ana, alignItems: 'center', justifyContent: 'center' },
  otomatik: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l, padding: bosluk.l, borderRadius: kose.kart, backgroundColor: renk.yuzeyIkincil },
});
