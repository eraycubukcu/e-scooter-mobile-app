import { StyleSheet, View } from 'react-native';

import { istasyonAdi, saat, sayi, sayiKisa } from '../bicim';
import { bosluk, golge, kose, renk, tipRenkleri } from '../tema';
import type { Bolge, BolgePlani, Gorev, SimBolge } from '../tipler';
import { Buton, KucukKutu, Metin, Rozet } from './Temel';

/** Haritanın altındaki seçili bölge paneli. */
export function BolgePaneli({
  bolge, plan, canli, gorevler = [], onGorevOlustur,
}: { bolge: Bolge; plan: BolgePlani | undefined; canli?: SimBolge; gorevler?: Gorev[]; onGorevOlustur: () => void }) {
  const tip = tipRenkleri(bolge.kullanim_tipi, bolge.renk);
  const eksik = plan?.eksik_arac ?? 0;
  const arac = plan
    ? plan.mevcut_arac != null ? `${plan.mevcut_arac} / ${plan.gerekli_arac}` : `${plan.gerekli_arac}`
    : '–';

  return (
    <View style={s.panel}>
      <View style={s.tutamac} />
      <View style={s.ust}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={s.baslikSatiri}>
            <Metin agirlik="baslik" boyut={18}>Bölge {bolge.bolge}</Metin>
            <Rozet metin={bolge.kullanim_tipi} zemin={tip.rozetZemin} yazi={tip.rozetYazi} />
          </View>
          <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={1}>
            {istasyonAdi(bolge.ornek_istasyon)} çevresi · {bolge.istasyon_sayisi} istasyon
          </Metin>
        </View>
        {eksik > 0 ? (
          <Rozet metin={`${eksik} araç eksik`} zemin={renk.hataZemin} yazi={renk.hataYazi} kose={kose.rozet} boyut={12} style={s.durumRozeti} />
        ) : plan ? (
          <Rozet metin={`Tepe ${saat(plan.tepe_saat)}`} zemin={renk.notrZemin} yazi={renk.metinUcuncul} kose={kose.rozet} boyut={12} style={s.durumRozeti} />
        ) : null}
      </View>

      <View style={s.kutular}>
        <KucukKutu etiket="Tahmin" deger={plan ? sayi(plan.tahmin_kiralama) : '–'} />
        <KucukKutu etiket={plan?.mevcut_arac != null ? 'Araç' : 'Gerekli araç'} deger={arac} />
        <KucukKutu etiket="Hazır" deger={plan ? saat(plan.hazir_olma_saati) : '–'} />
        <KucukKutu
          etiket={canli ? 'Batarya' : 'Gün sonu bat.'}
          deger={canli ? `%${Math.round(canli.ort_batarya)}` : plan ? `%${sayiKisa(plan.gun_sonu_ort_batarya, 0)}` : '–'}
        />
      </View>
      {gorevler.length ? (
        <Metin boyut={12} renk={renk.metinUcuncul} numberOfLines={1}>
          {gorevler.length} açık görev · {gorevler.map((g) => `${g.tur.toLocaleLowerCase('tr')} ${g.adet}${g.calisan_ad ? ` (${g.calisan_ad.split(' ')[0]})` : ''}`).join(', ')}
        </Metin>
      ) : null}

      <Buton baslik="Görev oluştur" ikon="arti" onPress={onGorevOlustur} yukseklik={48} style={{ borderRadius: kose.kart }} />
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    backgroundColor: renk.yuzey, borderTopLeftRadius: kose.sayfa, borderTopRightRadius: kose.sayfa, marginTop: -18,
    paddingTop: bosluk.m, paddingHorizontal: bosluk.xxl, paddingBottom: bosluk.xl, gap: bosluk.m, ...golge.panel,
  },
  tutamac: { width: 40, height: 4, borderRadius: 2, backgroundColor: renk.kenarGuclu, alignSelf: 'center' },
  ust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: bosluk.s },
  baslikSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.s, flexWrap: 'wrap' },
  durumRozeti: { paddingVertical: 4, alignSelf: 'center' },
  kutular: { flexDirection: 'row', gap: bosluk.s },
});
