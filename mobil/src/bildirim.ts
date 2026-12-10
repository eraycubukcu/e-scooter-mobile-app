// Yerel bildirimler (expo-notifications). Expo Go'da yerel bildirimler çalışır; uzak (push)
// bildirim gerekmez: uygulama /olaylar'ı yoklar ve yeni olayları bildirime çevirir.

import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { Olay } from './tipler';

export type IzinDurumu = 'bilinmiyor' | 'verildi' | 'reddedildi' | 'desteklenmiyor';

const KANAL = 'operasyon';

// Uygulama açıkken de bildirim üstte görünsün (web'de sistem bildirimi yok)
if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function kanalHazirla() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(KANAL, {
    name: 'Operasyon olayları',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lightColor: '#0F5F57',
  });
}

/** Mevcut izni okur; `sor` true ise ve henüz karar verilmediyse kullanıcıya sorar. */
export async function bildirimIzni(sor: boolean): Promise<IzinDurumu> {
  if (Platform.OS === 'web') return 'desteklenmiyor';
  try {
    await kanalHazirla();
    let izin = await Notifications.getPermissionsAsync();
    if (!izin.granted && izin.canAskAgain && sor) izin = await Notifications.requestPermissionsAsync();
    return izin.granted ? 'verildi' : 'reddedildi';
  } catch {
    return 'desteklenmiyor';
  }
}

export async function olayBildir(o: Olay): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: o.baslik,
      body: o.mesaj,
      data: { olayId: o.id, bolge: o.bolge, istasyon: o.istasyon, gorevId: o.gorev_id, calisanId: o.calisan_id },
      sound: true,
    },
    trigger: Platform.OS === 'android' ? { channelId: KANAL } : null,
  });
}

export async function denemeBildirimi(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Deneme bildirimi', body: 'Bildirimler çalışıyor. Görev atanınca ve uyarı çıkınca burada görünecek.', sound: true },
    trigger: Platform.OS === 'android' ? { channelId: KANAL } : null,
  });
}

/** Hızlı simülasyonda bildirim yağmurunu önlemek için tek özet bildirimi */
export async function ozetBildir(adet: number, son: Olay): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title: `${adet} yeni olay`, body: `Son: ${son.baslik}`, data: { bolge: son.bolge, istasyon: son.istasyon }, sound: true },
    trigger: Platform.OS === 'android' ? { channelId: KANAL } : null,
  });
}

/** Bildirime dokunulunca çağrılır (bolge varsa haritada açılır) */
export function bildirimDokunusunuDinle(fn: (veri: { bolge?: number | null; istasyon?: string | null; calisanId?: number | null }) => void) {
  if (Platform.OS === 'web') return () => undefined;
  const abonelik = Notifications.addNotificationResponseReceivedListener((r) => {
    fn((r.notification.request.content.data ?? {}) as { bolge?: number | null; istasyon?: string | null; calisanId?: number | null });
  });
  return () => abonelik.remove();
}
