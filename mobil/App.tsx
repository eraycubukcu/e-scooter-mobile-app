import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BaglamSaglayici } from './src/baglam';
import { GorevFormu } from './src/bilesenler/GorevFormu';
import { Ikon, IkonAdi } from './src/bilesenler/Ikon';
import { AyarlarEkrani } from './src/ekranlar/AyarlarEkrani';
import { CalisanlarEkrani } from './src/ekranlar/CalisanlarEkrani';
import { GorevlerEkrani } from './src/ekranlar/GorevlerEkrani';
import { HaritaEkrani } from './src/ekranlar/HaritaEkrani';
import { PlanEkrani } from './src/ekranlar/PlanEkrani';
import { font, renk } from './src/tema';

export type SekmeParametreleri = {
  Harita: undefined;
  Plan: undefined;
  Gorevler: undefined;
  Calisanlar: undefined;
  Ayarlar: undefined;
};

const Sekme = createBottomTabNavigator<SekmeParametreleri>();

const SEKME_IKONU: Record<keyof SekmeParametreleri, IkonAdi> = {
  Harita: 'harita',
  Plan: 'plan',
  Gorevler: 'gorevler',
  Calisanlar: 'calisanlar',
  Ayarlar: 'ayarlar',
};

const TEMA = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: renk.arkaplan, primary: renk.ana, card: renk.yuzey, border: renk.kenar } };

function Sekmeler() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Sekme.Navigator
      screenOptions={({ route }) => ({
        headerShown: false, // her ekran kendi başlığını çiziyor
        tabBarIcon: ({ color }) => <Ikon ad={SEKME_IKONU[route.name]} boyut={22} renk={color} />,
        tabBarActiveTintColor: renk.ana,
        tabBarInactiveTintColor: renk.metinIkincil,
        tabBarLabelStyle: { fontFamily: font.yariKalin, fontSize: 11, marginTop: 2 },
        tabBarStyle: { height: 64 + bottom, paddingTop: 8, backgroundColor: renk.yuzey, borderTopColor: renk.kenar, borderTopWidth: 1 },
      })}
    >
      <Sekme.Screen name="Harita" component={HaritaEkrani} />
      <Sekme.Screen name="Plan" component={PlanEkrani} />
      <Sekme.Screen name="Gorevler" component={GorevlerEkrani} options={{ title: 'Görevler' }} />
      <Sekme.Screen name="Calisanlar" component={CalisanlarEkrani} options={{ title: 'Çalışanlar' }} />
      <Sekme.Screen name="Ayarlar" component={AyarlarEkrani} />
    </Sekme.Navigator>
  );
}

export default function App() {
  const [fontlarHazir, fontHatasi] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
  });

  // Fontlar yüklenemezse sistem fontuyla devam edilir
  if (!fontlarHazir && !fontHatasi) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: renk.arkaplan }}>
        <ActivityIndicator color={renk.ana} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <BaglamSaglayici>
        <NavigationContainer theme={TEMA}>
          <Sekmeler />
          <GorevFormu />
        </NavigationContainer>
        <StatusBar style="dark" />
      </BaglamSaglayici>
    </SafeAreaProvider>
  );
}
