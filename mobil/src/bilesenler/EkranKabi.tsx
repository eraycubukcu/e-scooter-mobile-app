import { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { bosluk, renk } from '../tema';
import { BaglantiBandi } from './BaglantiBandi';

/** Tüm ekranların ortak kabı: üstte bağlantı bandı, altında (isteğe bağlı kaydırılabilir) içerik. */
export function EkranKabi({ children, kaydir = true }: { children: ReactNode; kaydir?: boolean }) {
  return (
    <View style={stiller.kap}>
      <BaglantiBandi />
      {kaydir ? (
        <ScrollView contentContainerStyle={stiller.icerik} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[stiller.kap, stiller.icerik]}>{children}</View>
      )}
    </View>
  );
}

const stiller = StyleSheet.create({
  kap: { flex: 1, backgroundColor: renk.arkaplan },
  icerik: { padding: bosluk.l, gap: bosluk.m },
});
