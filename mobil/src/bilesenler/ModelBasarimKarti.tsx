// Plan ekranının sonunda: modelin geçmişte ne kadar isabetli olduğu (geriye dönük test).
// Son 90 gün eğitimden çıkarılıp tahmin edilir; kıyas, aynı bölge × gün tipinin ortalaması.

import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { api } from '../api';
import { useBaglam } from '../baglam';
import { tarihKisa } from '../bicim';
import { bosluk, renk } from '../tema';
import type { ModelBasarimi } from '../tipler';
import { SaatGrafigi } from './SaatGrafigi';
import { Bolum, KucukKutu, Metin } from './Temel';

export function ModelBasarimKarti() {
  const { apiAdresi, saglik, baglanti } = useBaglam();
  const [b, setB] = useState<ModelBasarimi | null>(null);
  const hazir = baglanti === 'bagli' && !!saglik?.model_yuklendi;

  useEffect(() => {
    if (!hazir || b) return;
    let iptal = false;
    let zaman: ReturnType<typeof setTimeout>;
    const dene = () => {
      api.basarim(apiAdresi)
        .then((x) => !iptal && setB(x))
        .catch(() => { if (!iptal) zaman = setTimeout(dene, 3000); }); // test birkaç sn sürer
    };
    dene();
    return () => {
      iptal = true;
      clearTimeout(zaman);
    };
  }, [hazir, apiAdresi, b]);

  if (!b) return null;
  const son = b.gunluk;
  return (
    <Bolum baslik="Model geçmişte ne kadar isabetli?" style={{ gap: bosluk.s }}>
      <Metin boyut={13} renk={renk.metinUcuncul} style={{ lineHeight: 19 }}>
        Model {tarihKisa(b.baslangic)} – {tarihKisa(b.bitis)} {b.bitis.slice(0, 4)} arasındaki {b.gun} günü görmeden tahmin etti. Günlük şehir
        talebini ortalama ±{Math.round(b.mae)} kiralama hatayla bildi; geçmiş ortalamayla plan yapmak ±{Math.round(b.ortalama_mae)} hata verirdi.
      </Metin>
      <View style={{ flexDirection: 'row', gap: bosluk.s }}>
        <KucukKutu etiket="Model hatası" deger={`±${Math.round(b.mae)}`} />
        <KucukKutu etiket="Ortalama ile" deger={`±${Math.round(b.ortalama_mae)}`} />
        <KucukKutu etiket="Daha isabetli" deger={`%${Math.round(b.iyilesme_yuzde)}`} />
      </View>
      <Metin agirlik="yariKalin" boyut={12} style={{ marginTop: bosluk.xs }}>Son {son.length} gün: tahmin ve gerçekleşen</Metin>
      <SaatGrafigi
        degerler={son.map((g) => g.tahmin)}
        gerceklesen={son.map((g) => g.gercek)}
        yogunSaatler={[]}
        lejant={false}
        yukseklik={72}
        eksen={[tarihKisa(son[0].tarih), tarihKisa(son[Math.floor(son.length / 2)].tarih), tarihKisa(son[son.length - 1].tarih)]}
        etiket={`Son ${son.length} günde günlük tahmin ve gerçekleşen kiralama`}
      />
    </Bolum>
  );
}
