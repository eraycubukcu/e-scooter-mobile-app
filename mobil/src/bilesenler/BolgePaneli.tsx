import { StyleSheet, View } from 'react-native';

import { istasyonAdi, saat, sayi } from '../bicim';
import { bosluk, golge, istasyonRenkleri, kose, renk, tipRenkleri } from '../tema';
import type { Bolge, BolgePlani, Gorev, SahaBolgesi } from '../tipler';
import { Buton, KucukKutu, Metin, Rozet } from './Temel';

/** Haritanın altındaki seçili bölge paneli: plan (model) + canlı filo özeti. */
export function BolgePaneli({
  bolge, plan, canli, bugunKiralama, gorevler = [], onGorevOlustur,
}: {
  bolge: Bolge;
  plan: BolgePlani | undefined;
  canli?: SahaBolgesi;
  /** Bölgede bugün gerçekleşen kiralama (plan günü bugünse) */
  bugunKiralama?: number;
  gorevler?: Gorev[];
  onGorevOlustur: () => void;
}) {
  const tip = tipRenkleri(bolge.kullanim_tipi, bolge.renk);
  const eksik = plan?.eksik_arac ?? 0;
  // Hedef: plan bölgede işlek istasyonlarda bu kadar kiralanabilir bisiklet istiyor
  const hedef = plan ? (eksik ? `${plan.gerekli_arac} · −${eksik}` : `${plan.gerekli_arac}`) : '–';
  const d = canli?.istasyon_durumlari;
  const istasyonOzeti = d
    ? (['boş', 'az', 'dolu'] as const).filter((k) => d[k]).map((k) => `${d[k]} ${istasyonRenkleri[k].ad.toLocaleLowerCase('tr')}`)
    : [];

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
          <Rozet metin={`${eksik} bisiklet eksik`} zemin={renk.hataZemin} yazi={renk.hataYazi} kose={kose.rozet} boyut={12} style={s.durumRozeti} />
        ) : plan ? (
          <Rozet metin={`Tepe ${saat(plan.tepe_saat)}`} zemin={renk.notrZemin} yazi={renk.metinUcuncul} kose={kose.rozet} boyut={12} style={s.durumRozeti} />
        ) : null}
      </View>

      <View style={s.kutular}>
        <KucukKutu etiket="Tahmin" deger={plan ? sayi(plan.tahmin_kiralama) : '–'} />
        {bugunKiralama != null ? <KucukKutu etiket="Bugün" deger={String(bugunKiralama)} /> : null}
        <KucukKutu etiket="Hedef" deger={hedef} />
        <KucukKutu etiket="Hazır" deger={plan ? saat(plan.hazir_olma_saati) : '–'} />
      </View>
      {plan?.mevcut_arac != null || istasyonOzeti.length || gorevler.length ? (
        <Metin boyut={12} renk={renk.metinUcuncul} numberOfLines={2}>
          {[
            plan?.mevcut_arac != null ? `Sahada ${plan.mevcut_arac} kiralanabilir bisiklet` : null,
            istasyonOzeti.length ? `istasyonlar: ${istasyonOzeti.join(', ')}` : null,
            gorevler.length ? `${gorevler.length} açık görev` : null,
          ].filter(Boolean).join(' · ')}
        </Metin>
      ) : null}

      <Buton baslik="Görev oluştur" ikon="arti" onPress={onGorevOlustur} yukseklik={48} style={{ borderRadius: kose.kart }} />
    </View>
  );
}

export const panelStili = StyleSheet.create({
  panel: {
    backgroundColor: renk.yuzey, borderTopLeftRadius: kose.sayfa, borderTopRightRadius: kose.sayfa, marginTop: -18,
    paddingTop: bosluk.m, paddingHorizontal: bosluk.xxl, paddingBottom: bosluk.xl, gap: bosluk.m, ...golge.panel,
  },
  tutamac: { width: 40, height: 4, borderRadius: 2, backgroundColor: renk.kenarGuclu, alignSelf: 'center' },
  ust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: bosluk.s },
  durumRozeti: { paddingVertical: 4, alignSelf: 'center' },
  kutular: { flexDirection: 'row', gap: bosluk.s },
});

const s = {
  ...panelStili,
  ...StyleSheet.create({ baslikSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.s, flexWrap: 'wrap' } }),
};
