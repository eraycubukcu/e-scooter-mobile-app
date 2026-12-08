import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { bosluk, kose, renk, yaziBoyutu } from '../tema';

export function Kart({ baslik, children }: { baslik?: string; children: ReactNode }) {
  return (
    <View style={stiller.kart}>
      {baslik ? <Text style={stiller.baslik}>{baslik}</Text> : null}
      {children}
    </View>
  );
}

/** "Etiket ........ değer" satırı */
export function Satir({ etiket, deger }: { etiket: string; deger: ReactNode }) {
  return (
    <View style={stiller.satir}>
      <Text style={stiller.etiket}>{etiket}</Text>
      <Text style={stiller.deger}>{deger}</Text>
    </View>
  );
}

const stiller = StyleSheet.create({
  kart: {
    backgroundColor: renk.yuzey,
    borderRadius: kose,
    borderWidth: 1,
    borderColor: renk.kenar,
    padding: bosluk.l,
    gap: bosluk.s,
  },
  baslik: { fontSize: yaziBoyutu.buyuk, fontWeight: '600', color: renk.metin },
  satir: { flexDirection: 'row', justifyContent: 'space-between', gap: bosluk.m },
  etiket: { fontSize: yaziBoyutu.normal, color: renk.ikincilMetin },
  deger: { fontSize: yaziBoyutu.normal, color: renk.metin, flexShrink: 1, textAlign: 'right' },
});
