// Alert.alert web'de çalışmaz (react-native-web'de boş). `uyari` telefonda sistem
// uyarısını, web'de <UyariKatmani /> ile çizilen uygulama içi diyalogu kullanır.

import { useSyncExternalStore } from 'react';
import { Alert, AlertButton, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Metin } from './bilesenler/Temel';
import { bosluk, golge, kose, renk } from './tema';

type Diyalog = { baslik: string; mesaj?: string; butonlar: AlertButton[] };

let acik: Diyalog | null = null;
const dinleyiciler = new Set<() => void>();
const yay = () => dinleyiciler.forEach((f) => f());

export function uyari(baslik: string, mesaj?: string, butonlar?: AlertButton[]) {
  if (Platform.OS !== 'web') {
    Alert.alert(baslik, mesaj, butonlar);
    return;
  }
  acik = { baslik, mesaj, butonlar: butonlar?.length ? butonlar : [{ text: 'Tamam' }] };
  yay();
}

function kapat() {
  acik = null;
  yay();
}

export function UyariKatmani() {
  const d = useSyncExternalStore(
    (f) => {
      dinleyiciler.add(f);
      return () => dinleyiciler.delete(f);
    },
    () => acik,
  );
  if (!d) return null;
  const iptal = d.butonlar.find((b) => b.style === 'cancel');
  return (
    <View style={s.perde}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => { kapat(); iptal?.onPress?.(); }} accessibilityLabel="Kapat" />
      <View style={s.kutu} accessibilityRole="alert">
        <Metin agirlik="kalin" boyut={17}>{d.baslik}</Metin>
        {d.mesaj ? <Metin boyut={14} renk={renk.metinUcuncul} style={{ lineHeight: 20 }}>{d.mesaj}</Metin> : null}
        <View style={s.butonlar}>
          {d.butonlar.map((b, i) => (
            <Pressable
              key={i}
              onPress={() => { kapat(); b.onPress?.(); }}
              accessibilityRole="button"
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                s.buton,
                b.style === 'cancel' ? s.iptal : b.style === 'destructive' ? s.tehlike : s.ana,
                (pressed || hovered) && { opacity: 0.85 },
              ]}
            >
              <Metin agirlik="yariKalin" boyut={14} renk={b.style === 'cancel' ? renk.metin : renk.yuzey}>{b.text}</Metin>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  perde: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1000, backgroundColor: 'rgba(20,24,22,0.45)', alignItems: 'center', justifyContent: 'center', padding: bosluk.xl },
  kutu: { width: '100%', maxWidth: 380, backgroundColor: renk.yuzey, borderRadius: kose.bolum, padding: bosluk.xl, gap: bosluk.m, ...golge.kart },
  butonlar: { gap: bosluk.s, marginTop: bosluk.s },
  buton: { minHeight: 44, borderRadius: kose.kart, alignItems: 'center', justifyContent: 'center', paddingHorizontal: bosluk.l },
  ana: { backgroundColor: renk.ana },
  tehlike: { backgroundColor: renk.hata },
  iptal: { backgroundColor: renk.yuzeyIkincil, borderWidth: 1, borderColor: renk.kenar },
});
