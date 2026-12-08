import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BaglamSaglayici } from './src/baglam';
import { AyarlarEkrani } from './src/ekranlar/AyarlarEkrani';
import { HaritaEkrani } from './src/ekranlar/HaritaEkrani';
import { YerTutucu } from './src/ekranlar/YerTutucu';
import { renk } from './src/tema';

export type SekmeParametreleri = {
  Harita: undefined;
  Plan: undefined;
  Gorevler: undefined;
  Calisanlar: undefined;
  Ayarlar: undefined;
};

const Sekme = createBottomTabNavigator<SekmeParametreleri>();

const PlanEkrani = () => (
  <YerTutucu baslik="Plan ve uyarılar" asama={9} icerik="Saatlik tahmin grafiği, uyarı kartları, bölge tablosu ve senaryo butonu." />
);
const GorevlerEkrani = () => (
  <YerTutucu baslik="Görevler" asama={6} icerik="Aktif / bekleyen / tamamlanan görevler, yeni görev formu ve otomatik mod anahtarı." />
);
const CalisanlarEkrani = () => (
  <YerTutucu baslik="Çalışanlar" asama={6} icerik="Çalışan listesi ve çalışan gözünden bildirim ekranı." />
);

export default function App() {
  return (
    <SafeAreaProvider>
      <BaglamSaglayici>
        <NavigationContainer>
          <Sekme.Navigator
            screenOptions={{
              // İkonlar ve görsel tasarım, kullanıcının referansıyla sonra eklenecek
              tabBarIcon: () => null,
              tabBarIconStyle: { display: 'none' },
              tabBarLabelStyle: { fontSize: 13 },
              tabBarActiveTintColor: renk.vurgu,
              tabBarInactiveTintColor: renk.ikincilMetin,
            }}
          >
            <Sekme.Screen name="Harita" component={HaritaEkrani} />
            <Sekme.Screen name="Plan" component={PlanEkrani} />
            <Sekme.Screen name="Gorevler" component={GorevlerEkrani} options={{ title: 'Görevler' }} />
            <Sekme.Screen name="Calisanlar" component={CalisanlarEkrani} options={{ title: 'Çalışanlar' }} />
            <Sekme.Screen name="Ayarlar" component={AyarlarEkrani} />
          </Sekme.Navigator>
        </NavigationContainer>
        <StatusBar style="dark" />
      </BaglamSaglayici>
    </SafeAreaProvider>
  );
}
