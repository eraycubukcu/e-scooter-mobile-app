import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';

import type { SekmeParametreleri } from '../../App';
import { useBaglam } from '../baglam';
import { CalisanTelefonu } from '../bilesenler/CalisanTelefonu';
import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { CalisanKarti, calisanKonumu } from '../bilesenler/SahaBilesenleri';
import { Bolum, BosDurum, Buton, Metin, Yukleniyor } from '../bilesenler/Temel';
import { bosluk, calisanDurumRenkleri, font, kose, renk } from '../tema';
import type { CalisanDurumu } from '../tipler';

const DURUMLAR: CalisanDurumu[] = ['müsait', 'yolda', 'görevde', 'mola'];
// Önce sahada olanlar, sonra müsaitler, en son moladakiler
const SIRA: Record<CalisanDurumu, number> = { yolda: 0, görevde: 1, müsait: 2, mola: 3 };

export function CalisanlarEkrani() {
  const { sim, calisanlar, bolgeler, simHatasi, simYenile, baglanti, setSeciliBolge } = useBaglam();
  const gezinti = useNavigation<BottomTabNavigationProp<SekmeParametreleri>>();
  const [acikId, setAcikId] = useState<number | null>(null);
  const [yenileniyor, setYenileniyor] = useState(false);

  const acik = calisanlar.find((c) => c.id === acikId) ?? null;
  const sirali = [...calisanlar].sort((a, b) => SIRA[a.durum] - SIRA[b.durum] || a.id - b.id);

  const yenile = async () => {
    setYenileniyor(true);
    await simYenile();
    setYenileniyor(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik="Çalışanlar"
        alt={
          <View style={s.sayaclar}>
            {DURUMLAR.map((d) => {
              const r = calisanDurumRenkleri[d];
              const n = sim ? calisanlar.filter((c) => c.durum === d).length : null;
              return (
                <View key={d} style={[s.sayac, { backgroundColor: r.zemin }]} accessibilityLabel={`${r.ad}: ${n ?? 'bilinmiyor'}`}>
                  <Metin style={[s.sayi, { color: r.yazi }]}>{n ?? '–'}</Metin>
                  <Metin boyut={12} renk={r.yazi}>{r.ad}</Metin>
                </View>
              );
            })}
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
            <Yukleniyor metin={baglanti === 'yok' ? 'Sunucu bekleniyor…' : 'Saha ekibi hazırlanıyor…'} />
          )
        ) : (
          <>
            {sirali.map((c) => (
              <CalisanKarti key={c.id} calisan={c} alt={calisanKonumu(c, bolgeler, sim)} onPress={() => setAcikId(c.id)} />
            ))}
            <Metin boyut={12} renk={renk.metinSoluk} style={{ textAlign: 'center' }}>
              Karta dokun: çalışanın telefonuna giden bildirimler
            </Metin>
          </>
        )}
      </EkranGovdesi>

      {acik ? (
        <CalisanTelefonu
          calisan={acik}
          kapat={() => setAcikId(null)}
          onYolTarifi={(b) => {
            setAcikId(null);
            setSeciliBolge(b);
            gezinti.navigate('Harita');
          }}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  sayaclar: { flexDirection: 'row', gap: bosluk.s },
  sayac: { flex: 1, alignItems: 'center', paddingVertical: bosluk.s, borderRadius: kose.kart },
  sayi: { fontFamily: font.baslik, fontSize: 20 },
});
