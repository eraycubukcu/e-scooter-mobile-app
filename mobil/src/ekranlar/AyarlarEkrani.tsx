import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { adresiDuzenle, api, hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { BaglantiRozeti, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Anahtar, Bolum, Buton, Metin, Satir, Segment } from '../bilesenler/Temel';
import { bosluk, font, kose, renk } from '../tema';
import type { PlanGunu, Saglik } from '../tipler';

type TestSonucu =
  | { tur: 'basarili'; saglik: Saglik; sureMs: number }
  | { tur: 'hata'; mesaj: string };

const tarihTR = (iso: string) => iso.split('-').reverse().join('.');

export function AyarlarEkrani() {
  const {
    apiAdresi, apiAdresiniKaydet, saglik, baglanti, sonHata, planGunu, planGunuDegistir, bildirimAcik, bildirimDegistir,
  } = useBaglam();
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
      setSonuc({ tur: 'basarili', saglik: s, sureMs: Date.now() - bas });
      setGirdi(adres);
      if (adres !== apiAdresi) await apiAdresiniKaydet(adres);
    } catch (e) {
      setSonuc({ tur: 'hata', mesaj: hataMesaji(e) });
    } finally {
      setTestEdiliyor(false);
    }
  };

  // Test yapılmadıysa mevcut bağlantı durumunu göster
  const durum: TestSonucu | null =
    sonuc ?? (baglanti === 'bagli' && saglik ? { tur: 'basarili', saglik, sureMs: -1 } : baglanti === 'yok' && sonHata ? { tur: 'hata', mesaj: sonHata } : null);
  const degisti = girdi.trim() !== apiAdresi;
  const v = saglik?.varsayimlar;

  return (
    <View style={{ flex: 1, backgroundColor: renk.arkaplan }}>
      <EkranBasligi baslik="Ayarlar" sag={<BaglantiRozeti />} />
      <EkranGovdesi>
        <Bolum baslik="Sunucu bağlantısı">
          <Metin boyut={12} renk={renk.metinIkincil}>API adresi (bilgisayarının yerel IP’si)</Metin>
          <TextInput
            style={s.girdi}
            value={girdi}
            onChangeText={setGirdi}
            placeholder="http://192.168.1.34:8000"
            placeholderTextColor={renk.metinSoluk}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
            onSubmitEditing={testEt}
            accessibilityLabel="API adresi"
          />
          <Buton
            baslik={degisti ? 'Kaydet ve bağlantıyı test et' : 'Bağlantıyı test et'}
            tur="cerceve"
            onPress={testEt}
            yukleniyor={testEdiliyor}
          />
          {durum?.tur === 'basarili' ? (
            <View style={[s.durum, s.durumBasarili]} accessibilityRole="summary">
              <Metin agirlik="kalin" boyut={13} renk={renk.basariYazi}>
                {durum.sureMs >= 0 ? `Bağlandı · ${durum.sureMs} ms` : 'Bağlı'}
              </Metin>
              <Metin boyut={13} renk={renk.basariYazi} style={{ lineHeight: 18 }}>
                {durum.saglik.model_yuklendi ? 'Model yüklendi' : 'Modeller eğitiliyor'} · veri {tarihTR(durum.saglik.veri_tarih_araligi.baslangic)} – {tarihTR(durum.saglik.veri_tarih_araligi.bitis)} · {durum.saglik.bolge_sayisi} bölge, {durum.saglik.istasyon_sayisi} istasyon
              </Metin>
            </View>
          ) : durum?.tur === 'hata' ? (
            <View style={[s.durum, s.durumHata]} accessibilityRole="alert">
              <Metin agirlik="kalin" boyut={13} renk={renk.hataYazi}>Bağlanılamadı</Metin>
              <Metin boyut={13} renk={renk.hataYazi} style={{ lineHeight: 18 }}>{durum.mesaj}</Metin>
            </View>
          ) : null}
        </Bolum>

        <Bolum baslik="Simülasyon">
          <Metin boyut={12} renk={renk.metinIkincil}>Hız: 1 gerçek saniye = 1 simülasyon dakikası</Metin>
          <Segment
            secenekler={[{ deger: '1', ad: '1×' }, { deger: '5', ad: '5×' }, { deger: '20', ad: '20×' }]}
            deger="1"
            onChange={() => undefined}
            devreDisi
          />
          <View style={s.ikiliButon}>
            <Buton baslik="Duraklat" tur="notr" devreDisi style={{ flex: 1 }} />
            <Buton baslik="Sıfırla" tur="tehlike" devreDisi style={{ flex: 1 }} />
          </View>
          <Metin boyut={12} renk={renk.metinSoluk}>Saha ekibi simülasyonu Aşama 5’te bağlanacak.</Metin>
        </Bolum>

        <Bolum baslik="Plan">
          <Segment<PlanGunu>
            secenekler={[{ deger: 'bugun', ad: 'Bugün' }, { deger: 'yarin', ad: 'Yarın' }]}
            deger={planGunu}
            onChange={planGunuDegistir}
          />
          <View style={s.anahtarSatiri}>
            <View style={{ flex: 1, gap: 2 }}>
              <Metin agirlik="yariKalin" boyut={14}>Bildirimler</Metin>
              <Metin boyut={12} renk={renk.metinIkincil}>Görev ve uyarı olaylarında telefon bildirimi</Metin>
            </View>
            <Anahtar acik={bildirimAcik} onChange={bildirimDegistir} etiket="Bildirimler" />
          </View>
        </Bolum>

        <Bolum baslik="Varsayımlar" ek="(sunucuda, salt okunur)" style={{ gap: bosluk.s }}>
          {v ? (
            <>
              <Satir etiket="Araç başına günlük yolculuk" deger={v.arac_basina_gunluk_yolculuk} />
              <Satir etiket="Güvenlik payı" deger={`%${Math.round((v.guvenlik_payi - 1) * 100)}`} />
              <Satir etiket="Batarya menzili" deger={`${v.batarya_menzil_km} km`} />
              <Satir etiket="Şarj eşiği" deger={`%${v.sarj_esigi}`} />
              <Satir etiket="Sabah batarya" deger={`%${v.sabah_batarya}`} />
              <Satir etiket="Hazırlık süresi" deger={`${v.hazirlik_suresi_saat} saat`} />
            </>
          ) : (
            <Metin boyut={13} renk={renk.metinIkincil}>Sunucuya bağlanınca görünür.</Metin>
          )}
        </Bolum>
      </EkranGovdesi>
    </View>
  );
}

const s = StyleSheet.create({
  girdi: {
    height: 44, paddingHorizontal: bosluk.l, borderRadius: kose.kutu, borderWidth: 1, borderColor: renk.kenarGirdi,
    backgroundColor: renk.girdiZemin, fontFamily: font.orta, fontSize: 15, color: renk.metin,
  },
  durum: { gap: 2, paddingVertical: bosluk.m, paddingHorizontal: bosluk.l, borderRadius: kose.kutu },
  durumBasarili: { backgroundColor: renk.basariZemin },
  durumHata: { backgroundColor: renk.hataZemin },
  ikiliButon: { flexDirection: 'row', gap: bosluk.s },
  anahtarSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l },
});
