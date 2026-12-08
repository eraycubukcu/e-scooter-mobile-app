import { Pressable, StyleSheet, View } from 'react-native';

import { bosluk, kose, renk, uyariRenkleri } from '../tema';
import type { Uyari } from '../tipler';
import { Metin, TurEtiketi } from './Temel';

/** Tür etiketli uyarı kartı; bölgeye bağlıysa "Haritada göster →" bağlantısı. */
export function UyariKarti({ uyari, onBolgeGoster }: { uyari: Uyari; onBolgeGoster?: (bolge: number) => void }) {
  const r = uyariRenkleri[uyari.tur] ?? uyariRenkleri.BİLGİ;
  return (
    <View style={[s.kart, { borderColor: r.kenar }]}>
      <TurEtiketi metin={uyari.tur} zemin={r.zemin} yazi={r.yazi} />
      <View style={{ flex: 1, gap: 6 }}>
        <Metin boyut={13} style={{ lineHeight: 18 }}>{uyari.mesaj}</Metin>
        {uyari.bolge != null && onBolgeGoster ? (
          <Pressable onPress={() => onBolgeGoster(uyari.bolge!)} hitSlop={8} accessibilityRole="link">
            <Metin agirlik="yariKalin" boyut={13} renk={renk.ana}>Haritada göster →</Metin>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  kart: { flexDirection: 'row', gap: bosluk.m, padding: bosluk.l, borderRadius: kose.kart, backgroundColor: renk.yuzey, borderWidth: 1 },
});
