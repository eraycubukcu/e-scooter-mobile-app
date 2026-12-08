import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { adresiDuzenle, api, hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { EkranKabi } from '../bilesenler/EkranKabi';
import { Kart, Satir } from '../bilesenler/Kart';
import { bosluk, kose, renk, yaziBoyutu } from '../tema';
import type { PlanGunu, Saglik } from '../tipler';

type TestSonucu =
  | { tur: 'basarili'; saglik: Saglik; sureMs: number; adres: string }
  | { tur: 'hata'; mesaj: string };

export function AyarlarEkrani() {
  const { apiAdresi, apiAdresiniKaydet, saglik, baglanti, planGunu, planGunuDegistir } = useBaglam();
  const [girdi, setGirdi] = useState(apiAdresi);
  const [testEdiliyor, setTestEdiliyor] = useState(false);
  const [sonuc, setSonuc] = useState<TestSonucu | null>(null);

  // Kayıtlı adres AsyncStorage'dan sonradan gelirse kutuyu güncelle (render sırasında ayarlama)
  const [oncekiAdres, setOncekiAdres] = useState(apiAdresi);
  if (oncekiAdres !== apiAdresi) {
    setOncekiAdres(apiAdresi);
    setGirdi(apiAdresi);
  }

  const testEt = async () => {
    setTestEdiliyor(true);
    setSonuc(null);
    try {
      const adres = adresiDuzenle(girdi);
      const bas = Date.now();
      const s = await api.saglik(adres);
      setSonuc({ tur: 'basarili', saglik: s, sureMs: Date.now() - bas, adres });
      setGirdi(adres);
      await apiAdresiniKaydet(adres);
    } catch (e) {
      setSonuc({ tur: 'hata', mesaj: hataMesaji(e) });
    } finally {
      setTestEdiliyor(false);
    }
  };

  const degisti = girdi.trim() !== apiAdresi;

  return (
    <EkranKabi>
      <Kart baslik="Sunucu bağlantısı">
        <Text style={stiller.aciklama}>
          Backend’in çalıştığı bilgisayarın yerel IP adresi (ipconfig). Telefon ve bilgisayar aynı Wi-Fi’da olmalı.
        </Text>
        <TextInput
          style={stiller.girdi}
          value={girdi}
          onChangeText={setGirdi}
          placeholder="http://192.168.1.34:8000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          onSubmitEditing={testEt}
        />
        <Pressable
          style={({ pressed }) => [stiller.buton, (pressed || testEdiliyor) && stiller.butonBasili]}
          onPress={testEt}
          disabled={testEdiliyor}
          accessibilityRole="button"
        >
          {testEdiliyor ? (
            <ActivityIndicator color={renk.yuzey} />
          ) : (
            <Text style={stiller.butonYazi}>{degisti ? 'Kaydet ve bağlantıyı test et' : 'Bağlantıyı test et'}</Text>
          )}
        </Pressable>

        {sonuc?.tur === 'basarili' && (
          <View style={[stiller.sonuc, stiller.sonucBasarili]}>
            <Text style={stiller.sonucBaslik}>Bağlantı başarılı ({sonuc.sureMs} ms)</Text>
            <Text style={stiller.sonucYazi}>Adres kaydedildi: {sonuc.adres}</Text>
          </View>
        )}
        {sonuc?.tur === 'hata' && (
          <View style={[stiller.sonuc, stiller.sonucHata]}>
            <Text style={stiller.sonucBaslik}>Bağlanılamadı</Text>
            <Text style={stiller.sonucYazi}>{sonuc.mesaj}</Text>
          </View>
        )}
      </Kart>

      <Kart baslik="Sunucu durumu (/saglik)">
        <Satir etiket="Bağlantı" deger={baglanti === 'bagli' ? 'Bağlı' : baglanti === 'yok' ? 'Yok' : 'Kontrol ediliyor…'} />
        {saglik ? (
          <>
            <Satir etiket="Durum" deger={saglik.durum} />
            <Satir etiket="Modeller" deger={saglik.model_yuklendi ? `Yüklendi (${saglik.modeller?.egitim_suresi_sn} sn)` : 'Hayır'} />
            {saglik.modeller ? (
              <>
                <Satir etiket="Şehir" deger={saglik.modeller.sehir} />
                <Satir etiket="Bölge" deger={saglik.modeller.bolge} />
                <Satir etiket="Yoğun saat" deger={saglik.modeller.yogun_saat} />
              </>
            ) : null}
            <Satir etiket="Veri aralığı" deger={`${saglik.veri_tarih_araligi.baslangic} – ${saglik.veri_tarih_araligi.bitis}`} />
          </>
        ) : null}
      </Kart>

      <Kart baslik="Plan tarihi">
        <View style={stiller.secimSatiri}>
          {(['bugun', 'yarin'] as PlanGunu[]).map((g) => (
            <Pressable
              key={g}
              style={[stiller.secim, planGunu === g && stiller.secimAktif]}
              onPress={() => planGunuDegistir(g)}
              accessibilityRole="radio"
              accessibilityState={{ selected: planGunu === g }}
            >
              <Text style={[stiller.secimYazi, planGunu === g && stiller.secimYaziAktif]}>
                {g === 'bugun' ? 'Bugün' : 'Yarın'}
              </Text>
            </Pressable>
          ))}
        </View>
      </Kart>

      <Kart baslik="Simülasyon">
        <Text style={stiller.aciklama}>Hız (1×, 5×, 20×), duraklat ve sıfırla: Aşama 5’te eklenecek.</Text>
      </Kart>

      {saglik ? (
        <Kart baslik="Varsayımlar">
          <Satir etiket="Araç başına günlük yolculuk" deger={saglik.varsayimlar.arac_basina_gunluk_yolculuk} />
          <Satir etiket="Güvenlik payı" deger={`× ${saglik.varsayimlar.guvenlik_payi}`} />
          <Satir etiket="Batarya menzili" deger={`${saglik.varsayimlar.batarya_menzil_km} km`} />
          <Satir etiket="Şarj eşiği" deger={`%${saglik.varsayimlar.sarj_esigi}`} />
          <Satir etiket="Sabah batarya" deger={`%${saglik.varsayimlar.sabah_batarya}`} />
          <Satir etiket="Hazırlık süresi" deger={`${saglik.varsayimlar.hazirlik_suresi_saat} saat`} />
        </Kart>
      ) : null}
    </EkranKabi>
  );
}

const stiller = StyleSheet.create({
  aciklama: { fontSize: yaziBoyutu.kucuk, color: renk.ikincilMetin },
  girdi: {
    borderWidth: 1,
    borderColor: renk.kenar,
    borderRadius: kose,
    paddingHorizontal: bosluk.m,
    paddingVertical: bosluk.s,
    fontSize: yaziBoyutu.buyuk,
    color: renk.metin,
  },
  buton: {
    backgroundColor: renk.vurgu,
    borderRadius: kose,
    paddingVertical: bosluk.m,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  butonBasili: { opacity: 0.7 },
  butonYazi: { color: renk.yuzey, fontWeight: '600', fontSize: yaziBoyutu.normal },
  sonuc: { borderRadius: kose, padding: bosluk.m, gap: 2, borderWidth: 1 },
  sonucBasarili: { backgroundColor: '#e8f5e9', borderColor: renk.basari },
  sonucHata: { backgroundColor: renk.hataArkaplan, borderColor: renk.hata },
  sonucBaslik: { fontWeight: '600', color: renk.metin },
  sonucYazi: { fontSize: yaziBoyutu.kucuk, color: renk.ikincilMetin },
  secimSatiri: { flexDirection: 'row', gap: bosluk.s },
  secim: {
    flex: 1,
    borderWidth: 1,
    borderColor: renk.kenar,
    borderRadius: kose,
    paddingVertical: bosluk.s,
    alignItems: 'center',
    minHeight: 40,
    justifyContent: 'center',
  },
  secimAktif: { backgroundColor: renk.vurgu, borderColor: renk.vurgu },
  secimYazi: { color: renk.metin },
  secimYaziAktif: { color: renk.yuzey, fontWeight: '600' },
});
