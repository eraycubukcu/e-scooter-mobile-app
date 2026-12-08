import { useBaglam } from '../baglam';
import { EkranKabi } from '../bilesenler/EkranKabi';
import { Kart, Satir } from '../bilesenler/Kart';
import { YerTutucu } from './YerTutucu';

// Aşama 4'te: Konya haritası, bölge poligonları, rozetler, hava kartı ve bölge paneli.
export function HaritaEkrani() {
  const { saglik, baglanti } = useBaglam();
  if (baglanti !== 'bagli' || !saglik) {
    return <YerTutucu baslik="Harita" asama={4} icerik="Konya haritası, bölgeler, tahminler ve çalışanlar." />;
  }
  return (
    <EkranKabi>
      <Kart baslik="Sunucuya bağlı">
        <Satir etiket="Durum" deger={saglik.durum} />
        <Satir etiket="Veri" deger={`${saglik.veri_tarih_araligi.baslangic} – ${saglik.veri_tarih_araligi.bitis}`} />
      </Kart>
      <Kart baslik="Harita">
        <Satir etiket="Durum" deger="Aşama 4'te yapılacak" />
      </Kart>
    </EkranKabi>
  );
}
