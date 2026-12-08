// Tasarımın temel yapı taşları: Metin, Bolum, Satir, Buton, Rozet, Segment, Anahtar, KucukKutu.

import { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextProps, TextStyle, View, ViewStyle,
} from 'react-native';

import { bosluk, font, kose, renk } from '../tema';
import { Ikon, IkonAdi } from './Ikon';

// --- Metin ---------------------------------------------------------------------
type Agirlik = 'normal' | 'orta' | 'yariKalin' | 'kalin' | 'baslik';

export function Metin({
  agirlik = 'normal', boyut = 14, renk: r = renk.metin, style, ...rest
}: TextProps & { agirlik?: Agirlik; boyut?: number; renk?: string; style?: StyleProp<TextStyle> }) {
  return <Text {...rest} style={[{ fontFamily: font[agirlik], fontSize: boyut, color: r }, style]} />;
}

// --- Bölüm kartı (Ayarlar / Plan kartları) ----------------------------------------
export function Bolum({
  baslik, ek, children, style, sag,
}: { baslik?: string; ek?: string; children: ReactNode; style?: StyleProp<ViewStyle>; sag?: ReactNode }) {
  return (
    <View style={[s.bolum, style]}>
      {baslik ? (
        <View style={s.bolumBaslikSatiri}>
          <Metin agirlik="kalin" boyut={14} style={{ flexShrink: 1 }}>
            {baslik}
            {ek ? <Metin agirlik="orta" boyut={12} renk={renk.metinIkincil}>{`  ${ek}`}</Metin> : null}
          </Metin>
          {sag}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** "Etiket ........ değer" */
export function Satir({ etiket, deger }: { etiket: string; deger: ReactNode }) {
  return (
    <View style={s.satir}>
      <Metin boyut={13} renk={renk.metinUcuncul} style={{ flexShrink: 1 }}>{etiket}</Metin>
      <Metin agirlik="yariKalin" boyut={13}>{deger}</Metin>
    </View>
  );
}

// --- Buton ------------------------------------------------------------------------
type ButonTuru = 'ana' | 'cerceve' | 'notr' | 'tehlike';

export function Buton({
  baslik, onPress, tur = 'ana', ikon, yukleniyor, devreDisi, yukseklik = 44, style,
}: {
  baslik: string; onPress?: () => void; tur?: ButonTuru; ikon?: IkonAdi; yukleniyor?: boolean;
  devreDisi?: boolean; yukseklik?: number; style?: StyleProp<ViewStyle>;
}) {
  const r = BUTON[tur];
  const pasif = devreDisi || yukleniyor;
  return (
    <Pressable
      onPress={onPress}
      disabled={pasif}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!pasif, busy: !!yukleniyor }}
      style={({ pressed }) => [
        s.buton,
        { height: yukseklik, backgroundColor: pressed && !pasif ? r.basili : r.zemin, borderColor: r.kenar },
        devreDisi && s.pasif,
        style,
      ]}
    >
      {yukleniyor ? (
        <ActivityIndicator color={r.yazi} />
      ) : (
        <>
          {ikon ? <Ikon ad={ikon} boyut={18} renk={r.yazi} /> : null}
          <Metin agirlik="yariKalin" boyut={tur === 'ana' ? 15 : 14} renk={r.yazi}>{baslik}</Metin>
        </>
      )}
    </Pressable>
  );
}

const BUTON: Record<ButonTuru, { zemin: string; basili: string; yazi: string; kenar: string }> = {
  ana: { zemin: renk.ana, basili: renk.anaKoyu, yazi: renk.yuzey, kenar: renk.ana },
  cerceve: { zemin: renk.yuzey, basili: renk.anaAcik, yazi: renk.ana, kenar: renk.ana },
  notr: { zemin: renk.yuzey, basili: renk.segmentZemin, yazi: renk.metin, kenar: renk.kenarGirdi },
  tehlike: { zemin: renk.yuzey, basili: renk.hataZemin, yazi: renk.hataYazi, kenar: renk.hataKenarAcik },
};

// --- Rozet / çip ------------------------------------------------------------------
export function Rozet({
  metin, zemin, yazi, kose: k = kose.tam, boyut = 11, style,
}: { metin: string; zemin: string; yazi: string; kose?: number; boyut?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: zemin, borderRadius: k, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' }, style]}>
      <Metin agirlik={boyut >= 12 ? 'kalin' : 'yariKalin'} boyut={boyut} renk={yazi}>{metin}</Metin>
    </View>
  );
}

/** Tür etiketi (DAĞITIM, HAVA …): sabit yükseklik, 6px köşe */
export function TurEtiketi({ metin, zemin, yazi }: { metin: string; zemin: string; yazi: string }) {
  return (
    <View style={[s.turEtiketi, { backgroundColor: zemin }]}>
      <Metin agirlik="kalin" boyut={11} renk={yazi}>{metin}</Metin>
    </View>
  );
}

// --- Segment (1× / 5× / 20×, Bugün / Yarın) -------------------------------------------
export function Segment<T extends string>({
  secenekler, deger, onChange, devreDisi,
}: { secenekler: { deger: T; ad: string }[]; deger: T; onChange: (d: T) => void; devreDisi?: boolean }) {
  return (
    <View style={[s.segment, devreDisi && s.pasif]}>
      {secenekler.map((o) => {
        const secili = o.deger === deger;
        return (
          <Pressable
            key={o.deger}
            onPress={() => onChange(o.deger)}
            disabled={devreDisi}
            accessibilityRole="radio"
            accessibilityState={{ selected: secili, disabled: !!devreDisi }}
            style={[s.segmentOge, secili && s.segmentSecili]}
          >
            <Metin agirlik="yariKalin" boyut={14} renk={secili ? renk.metin : renk.metinIkincil}>{o.ad}</Metin>
          </Pressable>
        );
      })}
    </View>
  );
}

// --- Anahtar (switch) --------------------------------------------------------------------
export function Anahtar({
  acik, onChange, etiket, devreDisi,
}: { acik: boolean; onChange: (v: boolean) => void; etiket: string; devreDisi?: boolean }) {
  return (
    <Pressable
      onPress={() => onChange(!acik)}
      disabled={devreDisi}
      accessibilityRole="switch"
      accessibilityLabel={etiket}
      accessibilityState={{ checked: acik, disabled: !!devreDisi }}
      hitSlop={8}
      style={[s.anahtar, { backgroundColor: acik ? renk.basari : renk.kenarGirdi, alignItems: acik ? 'flex-end' : 'flex-start' }, devreDisi && s.pasif]}
    >
      <View style={s.anahtarTopuz} />
    </Pressable>
  );
}

// --- Küçük istatistik kutusu (Tahmin / Araç / Hazır / Batarya) ------------------------------
export function KucukKutu({ etiket, deger, zemin = renk.yuzeyIkincil, buyuk }: { etiket: string; deger: string; zemin?: string; buyuk?: boolean }) {
  return (
    <View style={[s.kucukKutu, { backgroundColor: zemin }, buyuk && s.kucukKutuBuyuk]}>
      <Metin boyut={11} renk={renk.metinIkincil} numberOfLines={1}>{etiket}</Metin>
      <Metin agirlik={buyuk ? 'baslik' : 'kalin'} boyut={buyuk ? 22 : 16} numberOfLines={1} adjustsFontSizeToFit>{deger}</Metin>
    </View>
  );
}

// --- Boş durum ---------------------------------------------------------------------------
export function BosDurum({ ikon, baslik, aciklama, eylem }: { ikon: IkonAdi; baslik: string; aciklama?: string; eylem?: ReactNode }) {
  return (
    <View style={s.bos}>
      <View style={s.bosIkon}><Ikon ad={ikon} boyut={26} renk={renk.ana} /></View>
      <Metin agirlik="kalin" boyut={15} style={{ textAlign: 'center' }}>{baslik}</Metin>
      {aciklama ? <Metin boyut={13} renk={renk.metinIkincil} style={{ textAlign: 'center', lineHeight: 18 }}>{aciklama}</Metin> : null}
      {eylem}
    </View>
  );
}

export function Yukleniyor({ metin = 'Yükleniyor…' }: { metin?: string }) {
  return (
    <View style={s.yukleniyor}>
      <ActivityIndicator color={renk.ana} />
      <Metin boyut={13} renk={renk.metinIkincil}>{metin}</Metin>
    </View>
  );
}

const s = StyleSheet.create({
  bolum: { backgroundColor: renk.yuzey, borderRadius: kose.bolum, padding: bosluk.xl, gap: bosluk.m },
  bolumBaslikSatiri: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: bosluk.s },
  satir: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: bosluk.l },
  buton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: bosluk.s,
    borderRadius: kose.kutu, borderWidth: 1, paddingHorizontal: bosluk.xxl,
  },
  pasif: { opacity: 0.45 },
  turEtiketi: { height: 22, paddingHorizontal: 8, borderRadius: kose.kucuk, justifyContent: 'center', alignSelf: 'flex-start' },
  segment: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: kose.kart, backgroundColor: renk.segmentZemin },
  segmentOge: { flex: 1, height: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentSecili: {
    backgroundColor: renk.yuzey, shadowColor: renk.golge, shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  anahtar: { width: 52, height: 30, borderRadius: kose.tam, padding: 3, justifyContent: 'center' },
  anahtarTopuz: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: renk.yuzey,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  kucukKutu: { flex: 1, gap: 2, padding: bosluk.s, borderRadius: kose.kutu, minWidth: 0 },
  kucukKutuBuyuk: { paddingVertical: bosluk.m, paddingHorizontal: bosluk.l, borderRadius: kose.kart },
  bos: { alignItems: 'center', gap: bosluk.s, paddingVertical: bosluk.xxxl, paddingHorizontal: bosluk.xxl },
  bosIkon: { width: 52, height: 52, borderRadius: 26, backgroundColor: renk.anaAcik, alignItems: 'center', justifyContent: 'center', marginBottom: bosluk.xs },
  yukleniyor: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: bosluk.s, padding: bosluk.xxl },
});
