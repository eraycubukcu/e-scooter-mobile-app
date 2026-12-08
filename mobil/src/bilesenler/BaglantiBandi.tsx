import { Pressable, StyleSheet, Text } from 'react-native';

import { useBaglam } from '../baglam';
import { bosluk, renk, yaziBoyutu } from '../tema';

/** Backend'e ulaşılamıyorsa her ekranın üstünde görünen bant. Dokununca tekrar dener. */
export function BaglantiBandi() {
  const { baglanti, sonHata, yenile, saglik } = useBaglam();

  if (baglanti === 'yok') {
    return (
      <Pressable style={[stiller.bant, stiller.hata]} onPress={yenile} accessibilityRole="button">
        <Text style={stiller.baslik}>Bağlantı yok</Text>
        {sonHata ? <Text style={stiller.detay} numberOfLines={3}>{sonHata}</Text> : null}
        <Text style={stiller.detay}>Tekrar denemek için dokunun · Ayarlar’dan adresi değiştirebilirsiniz</Text>
      </Pressable>
    );
  }
  if (baglanti === 'bagli' && saglik && !saglik.model_yuklendi) {
    return (
      <Pressable style={[stiller.bant, stiller.bilgi]} onPress={yenile}>
        <Text style={stiller.baslik}>
          {saglik.model_hatasi ? `Model hatası: ${saglik.model_hatasi}` : 'Modeller eğitiliyor…'}
        </Text>
      </Pressable>
    );
  }
  return null;
}

const stiller = StyleSheet.create({
  bant: { paddingHorizontal: bosluk.l, paddingVertical: bosluk.s, gap: 2 },
  hata: { backgroundColor: renk.hataArkaplan, borderBottomColor: renk.hata, borderBottomWidth: 1 },
  bilgi: { backgroundColor: '#fff3e0', borderBottomColor: renk.uyari, borderBottomWidth: 1 },
  baslik: { fontSize: yaziBoyutu.normal, fontWeight: '600', color: renk.metin },
  detay: { fontSize: yaziBoyutu.kucuk, color: renk.ikincilMetin },
});
