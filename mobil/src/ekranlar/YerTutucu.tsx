import { StyleSheet, Text } from 'react-native';

import { EkranKabi } from '../bilesenler/EkranKabi';
import { Kart } from '../bilesenler/Kart';
import { renk, yaziBoyutu } from '../tema';

/** Sayıya Türkçe bulunma eki: 3'te, 4'te, 6'da, 9'da, 10'da … (son rakamın okunuşuna göre). */
export function bulunmaEki(n: number): string {
  const son = n % 10 === 0 ? (n % 100 === 0 ? 'de' : ({ 1: 'da', 2: 'de', 3: 'da', 4: 'ta', 5: 'de', 6: 'ta', 7: 'te', 8: 'de', 9: 'da' } as Record<number, string>)[(n / 10) % 10] ?? 'da')
    : ({ 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' } as Record<number, string>)[n % 10];
  return `${n}’${son}`;
}

/** Henüz yapılmamış ekranlar için geçici içerik. */
export function YerTutucu({ baslik, asama, icerik }: { baslik: string; asama: number; icerik: string }) {
  return (
    <EkranKabi>
      <Kart baslik={baslik}>
        <Text style={stiller.yazi}>{icerik}</Text>
        <Text style={stiller.not}>Aşama {bulunmaEki(asama)} yapılacak.</Text>
      </Kart>
    </EkranKabi>
  );
}

const stiller = StyleSheet.create({
  yazi: { fontSize: yaziBoyutu.normal, color: renk.metin },
  not: { fontSize: yaziBoyutu.kucuk, color: renk.ikincilMetin },
});
