// "Çalışan gözünden" ekranı (tasarım ekran 6): çalışanın telefonuna düşen bildirimler,
// kilit ekranı taklidi. Simülasyon saatini gösterir; açıkken 3 sn'de bir yenilenir.

import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, hataMesaji } from '../api';
import { useBaglam } from '../baglam';
import { saatDk, tarihUzun } from '../bicim';
import { bosluk, font, kose, renk, telefon } from '../tema';
import type { Calisan, CalisanBildirimi } from '../tipler';
import { Ikon, IkonAdi } from './Ikon';
import { Metin } from './Temel';

const YENILEME_MS = 3000;

function bildirimIkonu(b: CalisanBildirimi): { ikon: IkonAdi; zemin: string } {
  if (b.baslik.startsWith('Yeni görev')) return { ikon: 'kamyonet', zemin: renk.ana };
  if (b.baslik.startsWith('Görev tamam')) return { ikon: 'onay', zemin: renk.ana };
  if (b.baslik.includes('iptal') || b.baslik.includes('devredildi')) return { ikon: 'kapat', zemin: renk.hata };
  return { ikon: 'plan_gunu', zemin: renk.bilgi };
}

/** Simülasyon saatine göre "şimdi" / "5 dk önce" / "14:32" */
function ne_zaman(zaman: string, simdi: string | undefined): string {
  if (!simdi || zaman.slice(0, 10) !== simdi.slice(0, 10)) return saatDk(zaman);
  const dk = (h: string) => Number(h.slice(11, 13)) * 60 + Number(h.slice(14, 16));
  const fark = dk(simdi) - dk(zaman);
  if (fark < 2) return 'şimdi';
  if (fark < 60) return `${fark} dk önce`;
  return saatDk(zaman);
}

export function CalisanTelefonu({
  calisan, kapat, onYolTarifi,
}: { calisan: Calisan; kapat: () => void; onYolTarifi: (bolge: number) => void }) {
  const { apiAdresi, sim, gorevler } = useBaglam();
  const { top, bottom } = useSafeAreaInsets();
  const [bildirimler, setBildirimler] = useState<CalisanBildirimi[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kabulEdilen, setKabulEdilen] = useState<Set<number>>(new Set());

  const yukle = useCallback(async () => {
    try {
      setBildirimler(await api.bildirimler(apiAdresi, calisan.id));
      setHata(null);
    } catch (e) {
      setHata(hataMesaji(e));
    }
  }, [apiAdresi, calisan.id]);

  useEffect(() => {
    const ilk = setTimeout(yukle, 0);
    const t = setInterval(yukle, YENILEME_MS);
    return () => {
      clearTimeout(ilk);
      clearInterval(t);
    };
  }, [yukle]);

  const [ilk, ...eskiler] = bildirimler ?? [];
  const ilkGorev = ilk?.gorev_id != null ? gorevler.find((g) => g.id === ilk.gorev_id) : undefined;
  const eylemli = !!ilk && ilk.baslik.startsWith('Yeni görev') && !!ilkGorev && !['tamamlandı', 'iptal'].includes(ilkGorev.durum);
  const iyelik = calisan.ad.split(' ')[0];

  return (
    <Modal visible animationType="slide" onRequestClose={kapat} statusBarTranslucent>
      <View style={[s.kap, { paddingBottom: bottom }]}>
        <View style={[s.ust, { paddingTop: top + bosluk.m }]}>
          <Pressable onPress={kapat} style={s.geri} accessibilityRole="button" accessibilityLabel="Geri" hitSlop={6}>
            <Ikon ad="sol" boyut={20} renk={renk.yuzey} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Metin agirlik="kalin" boyut={16} renk={renk.yuzey} numberOfLines={1}>{calisan.ad}’ın telefonu</Metin>
            <Metin boyut={12} renk={telefon.ikincilYazi}>Simülasyon · çalışanın gördüğü bildirimler</Metin>
          </View>
        </View>

        <ScrollView contentContainerStyle={s.govde}>
          <View style={s.saatAlani} accessibilityLabel={`Simülasyon saati ${sim?.saat_metni ?? ''}`}>
            <Metin boyut={16} renk={telefon.ikincilYazi}>{sim ? tarihUzun(sim.tarih) : ''}</Metin>
            <Metin style={s.saat}>{sim?.saat_metni ?? '––:––'}</Metin>
          </View>

          {hata ? <Metin boyut={13} renk={renk.hataKenar} style={{ textAlign: 'center' }}>{hata}</Metin> : null}
          {bildirimler && !bildirimler.length ? (
            <Metin boyut={14} renk={telefon.ikincilYazi} style={{ textAlign: 'center', marginTop: bosluk.xxl }}>
              {iyelik} henüz bildirim almadı.
            </Metin>
          ) : null}

          {ilk ? (
            <View style={s.bildirim} accessibilityRole="summary">
              <View style={s.uygulamaSatiri}>
                <View style={[s.ikonKutu, { backgroundColor: bildirimIkonu(ilk).zemin }]}>
                  <Ikon ad={bildirimIkonu(ilk).ikon} boyut={15} renk={renk.yuzey} />
                </View>
                <Metin agirlik="yariKalin" boyut={12} renk={renk.metinUcuncul} style={{ flex: 1, letterSpacing: 0.4 }}>KONYA OPERASYON</Metin>
                <Metin boyut={12} renk={renk.metinIkincil}>{ne_zaman(ilk.zaman, sim?.saat)}</Metin>
              </View>
              <Metin agirlik="kalin" boyut={16}>{ilk.baslik}</Metin>
              <Metin boyut={14} renk={renk.metinUcuncul} style={{ lineHeight: 20 }}>{ilk.mesaj}</Metin>
              {eylemli && ilkGorev ? (
                <View style={s.eylemler}>
                  <Pressable
                    onPress={() => setKabulEdilen((k) => new Set(k).add(ilk.id))}
                    disabled={kabulEdilen.has(ilk.id)}
                    accessibilityRole="button"
                    style={[s.eylem, s.eylemAna, kabulEdilen.has(ilk.id) && { backgroundColor: renk.basariYazi }]}
                  >
                    <Metin agirlik="yariKalin" boyut={14} renk={renk.yuzey}>{kabulEdilen.has(ilk.id) ? 'Kabul edildi ✓' : 'Kabul et'}</Metin>
                  </Pressable>
                  <Pressable onPress={() => onYolTarifi(ilkGorev.bolge)} accessibilityRole="button" style={[s.eylem, s.eylemCerceve]}>
                    <Metin agirlik="yariKalin" boyut={14}>Yol tarifi</Metin>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}

          {eskiler.map((b) => {
            const ik = bildirimIkonu(b);
            return (
              <View key={b.id} style={s.eski}>
                <View style={[s.ikonKutu, { backgroundColor: ik.zemin }]}>
                  <Ikon ad={ik.ikon} boyut={15} renk={renk.yuzey} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', gap: bosluk.s }}>
                    <Metin agirlik="kalin" boyut={15} style={{ flex: 1 }}>{b.baslik}</Metin>
                    <Metin boyut={12} renk={renk.metinIkincil}>{saatDk(b.zaman)}</Metin>
                  </View>
                  <Metin boyut={13} renk={renk.metinUcuncul} numberOfLines={3}>{b.mesaj}</Metin>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  kap: { flex: 1, backgroundColor: telefon.zemin },
  ust: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l, paddingHorizontal: bosluk.xxl, paddingBottom: bosluk.l, backgroundColor: telefon.ust },
  geri: { width: 44, height: 44, borderRadius: kose.kart, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  govde: { padding: bosluk.l, gap: bosluk.m, paddingBottom: bosluk.xxxl },
  saatAlani: { alignItems: 'center', paddingVertical: bosluk.xxxl },
  saat: { fontFamily: font.baslik, fontSize: 72, lineHeight: 80, color: renk.yuzey, letterSpacing: -2 },
  bildirim: { backgroundColor: telefon.bildirim, borderRadius: 22, padding: bosluk.xxl, gap: bosluk.s },
  uygulamaSatiri: { flexDirection: 'row', alignItems: 'center', gap: bosluk.m, marginBottom: 2 },
  ikonKutu: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  eylemler: { flexDirection: 'row', gap: bosluk.s, marginTop: bosluk.s },
  eylem: { flex: 1, height: 46, borderRadius: kose.kart, alignItems: 'center', justifyContent: 'center' },
  eylemAna: { backgroundColor: renk.ana },
  eylemCerceve: { backgroundColor: renk.yuzey, borderWidth: 1, borderColor: renk.kenarGuclu },
  eski: { flexDirection: 'row', gap: bosluk.l, backgroundColor: telefon.eskiBildirim, borderRadius: 18, padding: bosluk.xl },
});
