import { StyleSheet, View } from 'react-native';

import { iki, sayi } from '../bicim';
import { bosluk, grafik, renk } from '../tema';
import { Metin } from './Temel';

/** 24 saatlik çubuk grafik; yoğun saatler kırmızı. */
export function SaatGrafigi({ degerler, yogunSaatler, yukseklik = 96 }: { degerler: number[]; yogunSaatler: number[]; yukseklik?: number }) {
  const enBuyuk = Math.max(...degerler, 0.0001);
  const yogun = new Set(yogunSaatler);
  const tepe = degerler.indexOf(Math.max(...degerler));
  return (
    <View style={{ gap: bosluk.s }}>
      <View
        style={[s.cubuklar, { height: yukseklik }]}
        accessible
        accessibilityLabel={`Saatlik tahmin; en yoğun saat ${iki(tepe)}:00, ${sayi(degerler[tepe] ?? 0)} kiralama`}
      >
        {degerler.map((d, h) => (
          <View
            key={h}
            style={[s.cubuk, { height: Math.max(2, (d / enBuyuk) * yukseklik), backgroundColor: yogun.has(h) ? grafik.yogun : grafik.normal }]}
          />
        ))}
      </View>
      <View style={s.eksen}>
        {['00', '06', '12', '18', '23'].map((e) => <Metin key={e} boyut={10} renk={renk.metinIkincil}>{e}</Metin>)}
      </View>
      <View style={s.lejant}>
        <Lejant renk={grafik.normal} metin="Normal" />
        <Lejant renk={grafik.yogun} metin="Yoğun (eşik > 7)" />
      </View>
    </View>
  );
}

function Lejant({ renk: r, metin }: { renk: string; metin: string }) {
  return (
    <View style={s.lejantOge}>
      <View style={[s.kare, { backgroundColor: r }]} />
      <Metin boyut={11} renk={renk.metinIkincil}>{metin}</Metin>
    </View>
  );
}

const s = StyleSheet.create({
  cubuklar: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, borderBottomWidth: 1, borderBottomColor: renk.kenarGuclu },
  cubuk: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  eksen: { flexDirection: 'row', justifyContent: 'space-between' },
  lejant: { flexDirection: 'row', gap: bosluk.xl },
  lejantOge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  kare: { width: 10, height: 10, borderRadius: 2 },
});
