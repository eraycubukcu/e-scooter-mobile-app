import { StyleSheet, View } from 'react-native';

import { iki, sayi } from '../bicim';
import { bosluk, grafik, renk } from '../tema';
import { Metin } from './Temel';

/** 24 saatlik çubuk grafik; yoğun saatler kırmızı. `gerceklesen` verilirse (bugün) sahadaki
 * gerçekleşen kiralamalar tahmin çubuğunun önünde koyu ince çubuk olarak çizilir. */
export function SaatGrafigi({
  degerler, yogunSaatler, gerceklesen, simdikiSaat, yukseklik = 96, eksen = ['00', '06', '12', '18', '23'], lejant = true, etiket,
}: {
  degerler: number[];
  yogunSaatler: number[];
  gerceklesen?: number[];
  simdikiSaat?: number;
  yukseklik?: number;
  /** Eksen yazıları (varsayılan: saatler) */
  eksen?: string[];
  /** false: yalnızca "Tahmin / Gerçekleşen" lejantı */
  lejant?: boolean;
  etiket?: string;
}) {
  const enBuyuk = Math.max(...degerler, ...(gerceklesen ?? []), 0.0001);
  const yogun = new Set(yogunSaatler);
  const tepe = degerler.indexOf(Math.max(...degerler));
  return (
    <View style={{ gap: bosluk.s }}>
      <View
        style={[s.cubuklar, { height: yukseklik }]}
        accessible
        accessibilityLabel={etiket ?? `Saatlik tahmin; en yoğun saat ${iki(tepe)}:00, ${sayi(degerler[tepe] ?? 0)} kiralama`}
      >
        {degerler.map((d, h) => (
          <View key={h} style={s.sutun}>
            <View
              style={[
                s.cubuk,
                { height: Math.max(2, (d / enBuyuk) * yukseklik), backgroundColor: yogun.has(h) ? grafik.yogun : grafik.normal },
                gerceklesen && { opacity: 0.35 },
              ]}
            />
            {gerceklesen && (simdikiSaat == null || h <= simdikiSaat) ? (
              <View style={[s.gercek, { height: Math.max(gerceklesen[h] ? 2 : 0, (gerceklesen[h] / enBuyuk) * yukseklik) }]} />
            ) : null}
          </View>
        ))}
      </View>
      <View style={s.eksen}>
        {eksen.map((e) => <Metin key={e} boyut={10} renk={renk.metinIkincil}>{e}</Metin>)}
      </View>
      <View style={s.lejant}>
        <Lejant renk={grafik.normal} metin={lejant ? 'Normal' : 'Tahmin'} />
        {lejant ? <Lejant renk={grafik.yogun} metin="Yoğun (eşik > 7)" /> : null}
        {gerceklesen ? <Lejant renk={renk.metin} metin="Gerçekleşen" /> : null}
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
  sutun: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  cubuk: { width: '100%', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  gercek: { position: 'absolute', bottom: 0, width: '45%', borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: renk.metin },
  eksen: { flexDirection: 'row', justifyContent: 'space-between' },
  lejant: { flexDirection: 'row', gap: bosluk.xl },
  lejantOge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  kare: { width: 10, height: 10, borderRadius: 2 },
});
