import { ReactNode } from 'react';
import { Pressable, RefreshControlProps, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBaglam } from '../baglam';
import { bosluk, font, kose, renk } from '../tema';
import { Ikon } from './Ikon';
import { Metin } from './Temel';

/** Beyaz başlık çubuğu: Space Grotesk başlık + gri alt başlık, sağda isteğe bağlı öğe */
export function EkranBasligi({ baslik, altBaslik, sag, alt }: { baslik: string; altBaslik?: string; sag?: ReactNode; alt?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[s.baslik, { paddingTop: top + 14 }]}>
      <View style={s.baslikSatiri}>
        <View style={{ flex: 1, gap: 2 }}>
          <Metin style={s.baslikYazi} numberOfLines={1}>{baslik}</Metin>
          {altBaslik ? <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={1}>{altBaslik}</Metin> : null}
        </View>
        {sag}
      </View>
      {alt}
    </View>
  );
}

/** "● Bağlı" hap rozeti */
export function BaglantiRozeti() {
  const { baglanti, saglik } = useBaglam();
  const durum =
    baglanti === 'yok' ? { metin: 'Bağlantı yok', zemin: renk.hataZemin, yazi: renk.hataYazi, nokta: renk.hata }
      : baglanti === 'bilinmiyor' ? { metin: 'Bağlanıyor', zemin: renk.notrZemin, yazi: renk.notr, nokta: renk.metinSoluk }
        : saglik && !saglik.model_yuklendi ? { metin: 'Hazırlanıyor', zemin: renk.uyariZemin, yazi: renk.uyariYazi, nokta: renk.uyari }
          : { metin: 'Bağlı', zemin: renk.basariZemin, yazi: renk.basariYazi, nokta: renk.basari };
  return (
    <View style={[s.rozet, { backgroundColor: durum.zemin }]} accessibilityLabel={`Sunucu: ${durum.metin}`}>
      <View style={[s.nokta, { backgroundColor: durum.nokta }]} />
      <Metin agirlik="yariKalin" boyut={12} renk={durum.yazi}>{durum.metin}</Metin>
    </View>
  );
}

/** Sunucuya ulaşılamıyorsa başlığın altında çıkan bant (tasarımdaki uyarı kartı dilinde). */
export function BaglantiBandi() {
  const { baglanti, sonHata, yenile, saglik } = useBaglam();
  if (baglanti === 'yok') {
    return (
      <Pressable onPress={yenile} accessibilityRole="button" style={({ pressed }) => [s.bant, s.bantHata, pressed && { opacity: 0.8 }]}>
        <Ikon ad="baglanti_yok" boyut={18} renk={renk.hataYazi} />
        <View style={{ flex: 1, gap: 2 }}>
          <Metin agirlik="kalin" boyut={13} renk={renk.hataYazi}>Sunucuya bağlanılamıyor</Metin>
          {sonHata ? <Metin boyut={12} renk={renk.hataYazi} numberOfLines={3} style={{ lineHeight: 16 }}>{sonHata}</Metin> : null}
          <Metin agirlik="yariKalin" boyut={12} renk={renk.ana}>Tekrar dene →</Metin>
        </View>
      </Pressable>
    );
  }
  if (baglanti === 'bagli' && saglik && !saglik.model_yuklendi) {
    return (
      <View style={[s.bant, s.bantUyari]}>
        <Ikon ad="yenile" boyut={18} renk={renk.uyariYazi} />
        <Metin agirlik="yariKalin" boyut={13} renk={renk.uyariYazi} style={{ flex: 1 }}>
          {saglik.model_hatasi ? `Model hatası: ${saglik.model_hatasi}` : 'Modeller eğitiliyor, birkaç saniye sürer…'}
        </Metin>
      </View>
    );
  }
  return null;
}

/** Kaydırılabilir ekran gövdesi: gri zemin, 16px kenar, 14px aralık */
export function EkranGovdesi({ children, yenileme }: { children: ReactNode; yenileme?: React.ReactElement<RefreshControlProps> }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: renk.arkaplan }}
      contentContainerStyle={s.govde}
      keyboardShouldPersistTaps="handled"
      refreshControl={yenileme}
    >
      {children}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  baslik: {
    backgroundColor: renk.yuzey, paddingHorizontal: bosluk.xxl, paddingBottom: bosluk.l, gap: bosluk.m,
    borderBottomWidth: 1, borderBottomColor: renk.kenar,
  },
  baslikSatiri: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: bosluk.l },
  baslikYazi: { fontFamily: font.baslik, fontSize: 20, letterSpacing: -0.2, color: renk.metin },
  rozet: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: kose.tam },
  nokta: { width: 8, height: 8, borderRadius: 4 },
  bant: { flexDirection: 'row', gap: bosluk.m, paddingHorizontal: bosluk.xxl, paddingVertical: bosluk.m, borderBottomWidth: 1 },
  bantHata: { backgroundColor: renk.hataZemin, borderBottomColor: renk.hataKenar },
  bantUyari: { backgroundColor: renk.uyariZemin, borderBottomColor: renk.uyariKenar, alignItems: 'center' },
  govde: { padding: bosluk.xxl, paddingTop: bosluk.xl, gap: bosluk.xl, paddingBottom: bosluk.xxxl },
});
