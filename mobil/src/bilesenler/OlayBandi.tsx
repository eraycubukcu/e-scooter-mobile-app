// Uygulama içi olay bandı: telefon bildirimi kapalıysa ya da izin verilmediyse yeni olay
// ekranın üstünde 5 sn görünür. Dokununca ilgili bölge haritada açılır.

import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBaglam } from '../baglam';
import { saatDk } from '../bicim';
import { bosluk, golge, kose, renk } from '../tema';
import type { Olay } from '../tipler';
import { Ikon, IkonAdi } from './Ikon';
import { Metin } from './Temel';

const SURE_MS = 5000;

export function olayGorunumu(o: Pick<Olay, 'tur'>): { ikon: IkonAdi; renk: string } {
  switch (o.tur) {
    case 'GÖREV_ATANDI': return { ikon: 'kamyonet', renk: renk.ana };
    case 'GÖREV_TAMAMLANDI': return { ikon: 'onay', renk: renk.basari };
    case 'GÖREV_İPTAL': return { ikon: 'kapat', renk: renk.notr };
    case 'UYARI': return { ikon: 'uyari', renk: renk.hata };
    case 'SİSTEM': return { ikon: 'bisiklet', renk: renk.bilgi };
    case 'ÇALIŞAN_MÜSAİT': return { ikon: 'calisanlar', renk: renk.bilgi };
    default: return { ikon: 'plan_gunu', renk: renk.bilgi };
  }
}

export function OlayBandi({ onAc }: { onAc: (o: Olay) => void }) {
  const { anlikOlay, anlikEk, anlikOlayiKapat } = useBaglam();
  const { top } = useSafeAreaInsets();

  useEffect(() => {
    if (!anlikOlay) return;
    const t = setTimeout(anlikOlayiKapat, SURE_MS);
    return () => clearTimeout(t);
  }, [anlikOlay, anlikOlayiKapat]);

  if (!anlikOlay) return null;
  const g = olayGorunumu(anlikOlay);
  return (
    <View style={[s.kap, { top: top + bosluk.s }]} pointerEvents="box-none">
      <Pressable
        onPress={() => {
          anlikOlayiKapat();
          onAc(anlikOlay);
        }}
        accessibilityRole="alert"
        accessibilityLabel={`${anlikOlay.baslik}. ${anlikOlay.mesaj}`}
        style={({ pressed }) => [s.bant, pressed && { opacity: 0.9 }]}
      >
        <View style={[s.ikon, { backgroundColor: g.renk }]}>
          <Ikon ad={g.ikon} boyut={15} renk={renk.yuzey} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', gap: bosluk.s }}>
            <Metin agirlik="kalin" boyut={14} style={{ flex: 1 }} numberOfLines={1}>{anlikOlay.baslik}</Metin>
            <Metin boyut={12} renk={renk.metinIkincil}>{saatDk(anlikOlay.zaman)}</Metin>
          </View>
          <Metin boyut={13} renk={renk.metinUcuncul} numberOfLines={2}>{anlikOlay.mesaj}</Metin>
          {anlikEk > 0 ? (
            <Metin agirlik="yariKalin" boyut={12} renk={renk.ana}>+{anlikEk} olay daha · Görevler → Son olaylar</Metin>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  kap: { position: 'absolute', left: bosluk.l, right: bosluk.l, zIndex: 100 },
  bant: {
    flexDirection: 'row', gap: bosluk.l, alignItems: 'center', padding: bosluk.l, borderRadius: kose.bolum,
    backgroundColor: renk.yuzey, borderWidth: 1, borderColor: renk.kenar, ...golge.kart,
  },
  ikon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
