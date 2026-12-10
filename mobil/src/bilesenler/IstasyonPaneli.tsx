// Haritada seçili istasyonun canlı durumu: yuvadaki bisikletler (numaralarıyla), plan hedefi,
// bugünkü kiralamalar ve karşılanamayan talep. Detay 5 sn'de bir sunucudan yenilenir.

import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { api, hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { sayiKisa } from '../bicim';
import { bosluk, gorevRenkleri, istasyonRenkleri, kose, renk } from '../tema';
import type { Gorev, IstasyonDetayi, SahaIstasyonu } from '../tipler';
import { panelStili } from './BolgePaneli';
import { Ikon } from './Ikon';
import { Buton, KucukKutu, Metin, Rozet } from './Temel';

const YENILEME_MS = 5000;

export function IstasyonPaneli({
  istasyon: i, gorevler, onGorevOlustur, onKapat,
}: { istasyon: SahaIstasyonu; gorevler: Gorev[]; onGorevOlustur: () => void; onKapat: () => void }) {
  const { apiAdresi } = useBaglam();
  const [detay, setDetay] = useState<IstasyonDetayi | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    try {
      setDetay(await api.istasyonDetayi(apiAdresi, i.kod));
      setHata(null);
    } catch (e) {
      setHata(hataMesaji(e));
    }
  }, [apiAdresi, i.kod]);

  useEffect(() => {
    const ilk = setTimeout(yukle, 0);
    const t = setInterval(yukle, YENILEME_MS);
    return () => {
      clearTimeout(ilk);
      clearInterval(t);
    };
  }, [yukle]);

  const d = istasyonRenkleri[i.durum];
  const bosYuva = i.yuva - i.bisiklet - i.arizali;
  // Arızalılar önce: bakım gerektiren bisiklet hemen görünsün
  const bisikletler = detay?.kod === i.kod ? [...detay.bisikletler].sort((a, b) => Number(b.arizali) - Number(a.arizali)) : null;

  return (
    <View style={panelStili.panel}>
      <View style={panelStili.tutamac} />
      <View style={panelStili.ust}>
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <Metin agirlik="baslik" boyut={18} numberOfLines={1}>{i.ad}</Metin>
          <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={1}>
            {i.kod} · Bölge {i.bolge} · {i.yuva} yuva · {bosYuva} boş{i.arizali ? ` · ${i.arizali} arızalı` : ''}
          </Metin>
        </View>
        <Rozet metin={d.ad} zemin={d.zemin} yazi={d.yazi} kose={kose.rozet} boyut={12} style={panelStili.durumRozeti} />
        <Pressable onPress={onKapat} accessibilityRole="button" accessibilityLabel="İstasyonu kapat" hitSlop={8} style={s.kapat}>
          <Ikon ad="kapat" boyut={16} renk={renk.metin} />
        </Pressable>
      </View>

      <View style={panelStili.kutular}>
        <KucukKutu etiket="Bisiklet" deger={`${i.bisiklet} / ${i.yuva}`} />
        <KucukKutu etiket="Hedef" deger={String(i.hedef)} />
        <KucukKutu etiket="Bugün" deger={`${i.bugun_kiralama} / ≈${sayiKisa(i.beklenen_kiralama, 0)}`} />
        <KucukKutu etiket="Kaçan" deger={String(i.bugun_karsilanamayan)} />
      </View>

      {bisikletler?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.bisikletler}>
          {bisikletler.map((b) => (
            <View
              key={b.id}
              style={[s.bisiklet, b.arizali && { backgroundColor: renk.uyariZemin, borderColor: renk.uyariKenar }]}
              accessibilityLabel={`${b.id}${b.arizali ? ', arızalı' : ''}, ${b.yolculuk_sayisi} yolculuk`}
            >
              <Ikon ad={b.arizali ? 'anahtar' : 'bisiklet'} boyut={14} renk={b.arizali ? renk.uyariYazi : renk.metinUcuncul} />
              <Metin agirlik="yariKalin" boyut={12} renk={b.arizali ? renk.uyariYazi : renk.metin}>{b.id}</Metin>
            </View>
          ))}
        </ScrollView>
      ) : bisikletler ? (
        <Metin boyut={12} renk={renk.hataYazi}>Yuvalarda bisiklet yok{i.hedef ? `; plan ${i.hedef} bisiklet istiyor` : ''}.</Metin>
      ) : hata ? (
        <Metin boyut={12} renk={renk.hataYazi}>{hata}</Metin>
      ) : null}

      {gorevler.length ? (
        <Metin boyut={12} renk={renk.metinUcuncul} numberOfLines={2}>
          Açık görev: {gorevler.map((g) => `${gorevRenkleri[g.tur].ad.toLocaleLowerCase('tr')} ${g.adet}${g.calisan_ad ? ` (${g.calisan_ad.split(' ')[0]})` : ' (bekliyor)'}`).join(', ')}
        </Metin>
      ) : null}

      <Buton baslik="Görev oluştur" ikon="arti" onPress={onGorevOlustur} yukseklik={48} style={{ borderRadius: kose.kart }} />
    </View>
  );
}

const s = StyleSheet.create({
  kapat: { width: 32, height: 32, borderRadius: 16, backgroundColor: renk.segmentZemin, alignItems: 'center', justifyContent: 'center' },
  bisikletler: { gap: bosluk.xs, paddingRight: bosluk.s },
  bisiklet: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: kose.tam, borderWidth: 1, borderColor: renk.kenar, backgroundColor: renk.yuzey,
  },
});
