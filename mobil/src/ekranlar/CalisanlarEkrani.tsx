import { StyleSheet, View } from 'react-native';

import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Bolum, BosDurum, Metin } from '../bilesenler/Temel';
import { bosluk, font, kose, renk } from '../tema';

const DURUMLAR = [
  { ad: 'Müsait', zemin: renk.basariZemin, yazi: renk.basariYazi },
  { ad: 'Yolda', zemin: renk.anaAcik, yazi: renk.ana },
  { ad: 'Görevde', zemin: renk.bilgiZemin, yazi: renk.bilgiYazi },
  { ad: 'Molada', zemin: renk.notrZemin, yazi: renk.metinUcuncul },
];

// Aşama 6'da: sahte çalışanlar, durumları ve "çalışan gözünden" bildirim ekranı.
export function CalisanlarEkrani() {
  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik="Çalışanlar"
        alt={
          <View style={s.sayaclar}>
            {DURUMLAR.map((d) => (
              <View key={d.ad} style={[s.sayac, { backgroundColor: d.zemin }]}>
                <Metin style={[s.sayi, { color: d.yazi }]}>–</Metin>
                <Metin boyut={12} renk={d.yazi}>{d.ad}</Metin>
              </View>
            ))}
          </View>
        }
      />
      <BaglantiBandi />
      <EkranGovdesi>
        <Bolum>
          <BosDurum
            ikon="calisanlar"
            baslik="Saha ekibi henüz yok"
            aciklama="Simüle edilen dağıtım ve şarj ekipleri, konumları ve aldıkları bildirimler Aşama 5–6’da burada görünecek."
          />
        </Bolum>
      </EkranGovdesi>
    </View>
  );
}

const s = StyleSheet.create({
  sayaclar: { flexDirection: 'row', gap: bosluk.s },
  sayac: { flex: 1, alignItems: 'center', paddingVertical: bosluk.s, borderRadius: kose.kart, gap: 0 },
  sayi: { fontFamily: font.baslik, fontSize: 18 },
});
