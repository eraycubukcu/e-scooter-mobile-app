import { StyleSheet, View } from 'react-native';

import { araliklar, sayiKisa, sicaklik, sicaklikSade, tarihKisa, trSaat } from '../bicim';
import { bosluk, font, golge, kose, renk } from '../tema';
import type { Hava } from '../tipler';
import { havaDurumu, Ikon } from './Ikon';
import { Metin } from './Temel';

/** Haritanın üstündeki yüzen hava kartı: anlık sıcaklık, min/maks, durum, kaynak ve toplam kiralama. */
export function HavaKarti({ hava, kiralama }: { hava: Hava | null; kiralama: number | null }) {
  if (!hava) {
    return (
      <View style={[s.kart, { minHeight: 74 }]}>
        <Metin boyut={13} renk={renk.metinIkincil}>Hava durumu yükleniyor…</Metin>
      </View>
    );
  }
  const saat = hava.saatlik[trSaat()] ?? hava.saatlik[12];
  // Gündüzün en "kötü" hava kodu günü özetler (kar > yağmur > bulut > açık)
  const gunduz = hava.saatlik.filter((h) => h.saat >= 8 && h.saat <= 20);
  const kod = Math.max(...gunduz.map((h) => h.hava_kodu));
  const durum = havaDurumu(kod);
  const yagis = hava.ozet.yagisli_saatler.length
    ? `${hava.ozet.kar_toplam > 0 ? 'kar' : 'yağış'} ${araliklar(hava.ozet.yagisli_saatler)}`
    : 'yağış yok';
  const kaynak = hava.kaynak === 'Open-Meteo' ? 'Open-Meteo' : hava.kaynak === 'Senaryo' ? 'Senaryo' : 'İklim ort.';

  return (
    <View style={s.kart} accessibilityLabel={`Hava: ${sicaklik(saat.sicaklik)}, ${durum.metin}`}>
      <Ikon ad={durum.ikon} boyut={34} renk={hava.kaynak === 'Senaryo' ? renk.ana : renk.bilgi} />
      <View style={{ flex: 1, gap: 1 }}>
        <View style={s.ustSatir}>
          <Metin style={s.derece}>{sicaklik(saat.sicaklik)}</Metin>
          <Metin boyut={12} renk={renk.metinIkincil}>
            min {sicaklikSade(hava.ozet.sicaklik_min)} · maks {sicaklikSade(hava.ozet.sicaklik_max)}
          </Metin>
        </View>
        <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={2}>
          {tarihKisa(hava.tarih)} · {durum.metin}, {yagis} · {kaynak}
        </Metin>
      </View>
      {kiralama != null ? (
        <View style={s.sag}>
          <Metin style={s.sayi}>{sayiKisa(kiralama, 0)}</Metin>
          <Metin boyut={11} renk={renk.metinIkincil}>kiralama</Metin>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  kart: {
    flexDirection: 'row', alignItems: 'center', gap: bosluk.l, paddingVertical: bosluk.l, paddingHorizontal: bosluk.xl,
    backgroundColor: renk.yuzey, borderRadius: kose.bolum, ...golge.kart,
  },
  ustSatir: { flexDirection: 'row', alignItems: 'baseline', gap: bosluk.s, flexWrap: 'wrap' },
  derece: { fontFamily: font.baslik, fontSize: 24, color: renk.metin },
  sag: { alignItems: 'flex-end', gap: 1 },
  sayi: { fontFamily: font.baslik, fontSize: 18, color: renk.metin },
});
