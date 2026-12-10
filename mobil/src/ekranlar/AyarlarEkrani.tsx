import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { adresiDuzenle, api, hataMesaji } from '../api';
import { tarihKisa } from '../bicim';
import { denemeBildirimi } from '../bildirim';
import { useBaglam } from '../baglam';
import { BaglantiRozeti, EkranBasligi, EkranGovdesi } from '../bilesenler/EkranKabi';
import { Anahtar, Bolum, Buton, Metin, Satir, Segment } from '../bilesenler/Temel';
import { bosluk, font, kose, renk } from '../tema';
import { uyari } from '../uyari';
import type { PlanGunu, Saglik } from '../tipler';

type TestSonucu =
  | { tur: 'basarili'; saglik: Saglik; sureMs: number }
  | { tur: 'hata'; mesaj: string };

const tarihTR = (iso: string) => iso.split('-').reverse().join('.');

export function AyarlarEkrani() {
  const {
    apiAdresi, apiAdresiniKaydet, saglik, baglanti, sonHata, planGunu, planGunuDegistir, bildirimAcik, bildirimDegistir,
    sim, simAyarla, bildirimIzni, planTarihi,
  } = useBaglam();
  const [simIsleniyor, setSimIsleniyor] = useState<string | null>(null);

  const simDegistir = async (ad: string, ayar: Parameters<typeof simAyarla>[0]) => {
    setSimIsleniyor(ad);
    try {
      await simAyarla(ayar);
    } catch (e) {
      uyari('Saha ayarı değiştirilemedi', hataMesaji(e));
    } finally {
      setSimIsleniyor(null);
    }
  };

  // Sunum modu plan gününü (Plan ekranındaki gün; senaryo etkinse onunla) 06:00'dan hızlı oynatır
  const sabahaSar = () =>
    uyari(
      'Gün sabaha sarılsın mı?',
      `Sunumdaki görevler silinir; filo ${tarihKisa(planTarihi)} 06:00'dan yeniden başlar.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Sabaha sar', style: 'destructive', onPress: () => simDegistir('sifirla', { sifirla: true, tarih: planTarihi }) },
      ],
    );

  const sunumModu = (acik: boolean) => {
    if (acik) {
      simDegistir('sunum', { hiz_carpani: 5, sifirla: true, tarih: planTarihi });
      return;
    }
    uyari(
      'Canlıya dönülsün mü?',
      'Gerçek saatteki filoya dönülür. Sunumda yapılanlar canlı filoyu etkilemez.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Canlıya dön', onPress: () => simDegistir('sunum', { canli: true }) },
      ],
    );
  };
  const sunum = !!sim && !sim.canli;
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

        <Bolum
          baslik="Saha saati"
          sag={sim ? <Metin agirlik="yariKalin" boyut={13} renk={sim.duraklatildi ? renk.uyariYazi : renk.ana}>
            {sim.canli ? 'Canlı · ' : ''}{tarihKisa(sim.tarih)} {sim.saat_metni}{sim.duraklatildi ? ' · duraklatıldı' : ''}
          </Metin> : null}
        >
          <View style={s.anahtarSatiri}>
            <View style={{ flex: 1, gap: 2 }}>
              <Metin agirlik="yariKalin" boyut={14}>Sunum modu</Metin>
              <Metin boyut={12} renk={renk.metinIkincil}>
                {sunum
                  ? `Açık · ${tarihKisa(sim?.tarih ?? planTarihi)} hızlı oynatılıyor; gün sonunda durur. Canlı filo etkilenmez.`
                  : `Kapalı · filo gerçek saatle ilerliyor. Açınca plan günü (${tarihKisa(planTarihi)}) 06:00'dan hızlı oynatılır.`}
              </Metin>
            </View>
            <Anahtar acik={sunum} onChange={sunumModu} etiket="Sunum modu" devreDisi={!sim || !!simIsleniyor} />
          </View>
          {sunum && sim ? (
            <>
              <Metin boyut={12} renk={renk.metinIkincil}>
                Hız: 1 saniye = {String(sim.hiz_carpani).replace('.', ',')} dakika
              </Metin>
              <Segment
                secenekler={[{ deger: '1', ad: '1×' }, { deger: '5', ad: '5×' }, { deger: '20', ad: '20×' }]}
                deger={String(sim.hiz_carpani)}
                onChange={(d) => simDegistir('hiz', { hiz_carpani: Number(d) })}
                devreDisi={!!simIsleniyor}
              />
              <View style={s.ikiliButon}>
                <Buton
                  baslik={sim.duraklatildi ? 'Devam et' : 'Duraklat'}
                  tur="notr"
                  yukleniyor={simIsleniyor === 'duraklat'}
                  onPress={() => simDegistir('duraklat', { duraklat: !sim.duraklatildi })}
                  style={{ flex: 1 }}
                />
                <Buton baslik="Sabaha sar" tur="tehlike" yukleniyor={simIsleniyor === 'sifirla'} onPress={sabahaSar} style={{ flex: 1 }} />
              </View>
            </>
          ) : null}
          {!sim ? <Metin boyut={12} renk={renk.metinSoluk}>Sunucuya bağlanınca ve modeller eğitilince kullanılabilir.</Metin> : null}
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
          {bildirimAcik && bildirimIzni === 'reddedildi' ? (
            <View style={[s.durum, { backgroundColor: renk.uyariZemin }]}>
              <Metin boyut={12} renk={renk.uyariYazi} style={{ lineHeight: 17 }}>
                Bildirim izni verilmedi. Olaylar uygulama içinde üstte görünecek; telefon bildirimi için sistem ayarlarından Expo Go’ya izin verin.
              </Metin>
            </View>
          ) : bildirimAcik && bildirimIzni === 'desteklenmiyor' ? (
            <Metin boyut={12} renk={renk.metinIkincil}>Bu cihazda telefon bildirimi yok; olaylar uygulama içinde görünür.</Metin>
          ) : bildirimAcik && bildirimIzni === 'verildi' ? (
            <Buton
              baslik="Deneme bildirimi gönder"
              tur="notr"
              yukseklik={40}
              onPress={() => denemeBildirimi().catch((e) => uyari('Bildirim gönderilemedi', hataMesaji(e)))}
            />
          ) : null}
        </Bolum>

        <Bolum baslik="Varsayımlar" ek="(sunucuda, salt okunur)" style={{ gap: bosluk.s }}>
          {v ? (
            <>
              <Satir etiket="Bisiklet başına günlük yolculuk" deger={v.arac_basina_gunluk_yolculuk} />
              <Satir etiket="Güvenlik payı" deger={`%${Math.round((v.guvenlik_payi - 1) * 100)}`} />
              <Satir etiket="Hazırlık süresi" deger={`${v.hazirlik_suresi_saat} saat`} />
              <Satir etiket="Filo" deger={`${v.filo_bisiklet} bisiklet`} />
              <Satir etiket="İstasyon yuvası" deger={`${v.yuva_araligi[0]}–${v.yuva_araligi[1]}`} />
              <Satir etiket="Kamyonet kapasitesi" deger={`${v.kamyonet_kapasite} bisiklet`} />
              <Satir etiket="Yolculuk başına arıza" deger={`%${Math.round(v.ariza_olasiligi * 100)}`} />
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
