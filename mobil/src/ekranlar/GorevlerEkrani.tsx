import { StyleSheet, View } from 'react-native';

import { BaglantiBandi, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Ikon } from '../bilesenler/Ikon';
import { Anahtar, Bolum, BosDurum, Metin, Segment } from '../bilesenler/Temel';
import { bosluk, kose, renk } from '../tema';

// Aşama 6'da: görev listesi, yeni görev formu ve otomatik mod (simülasyon backend'i Aşama 5'te).
export function GorevlerEkrani() {
  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi
        baslik="Görevler"
        sag={
          <View style={[s.yeniButon, { opacity: 0.45 }]} accessibilityLabel="Yeni görev (yakında)">
            <Ikon ad="arti" boyut={22} renk={renk.yuzey} />
          </View>
        }
        alt={
          <View style={{ gap: bosluk.m }}>
            <View style={s.otomatik}>
              <View style={{ flex: 1, gap: 2 }}>
                <Metin agirlik="kalin" boyut={14}>Otomatik mod</Metin>
                <Metin boyut={12} renk={renk.metinIkincil}>Kapalı · görevleri sen oluşturuyorsun</Metin>
              </View>
              <Anahtar acik={false} onChange={() => undefined} etiket="Otomatik mod" devreDisi />
            </View>
            <Segment
              secenekler={[{ deger: 'aktif', ad: 'Aktif (0)' }, { deger: 'bekleyen', ad: 'Bekleyen (0)' }, { deger: 'tamam', ad: 'Tamamlanan (0)' }]}
              deger="aktif"
              onChange={() => undefined}
            />
          </View>
        }
      />
      <BaglantiBandi />
      <EkranGovdesi>
        <Bolum>
          <BosDurum
            ikon="gorevler"
            baslik="Henüz görev yok"
            aciklama="Görevler, saha ekibi simülasyonuyla birlikte gelecek. Haritadan bir bölge seçip görev oluşturabilecek ya da otomatik modu açabileceksin."
          />
        </Bolum>
      </EkranGovdesi>
    </View>
  );
}

const s = StyleSheet.create({
  yeniButon: { width: 44, height: 44, borderRadius: kose.kart, backgroundColor: renk.ana, alignItems: 'center', justifyContent: 'center' },
  otomatik: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l, padding: bosluk.l, borderRadius: kose.kart, backgroundColor: renk.yuzeyIkincil },
});
