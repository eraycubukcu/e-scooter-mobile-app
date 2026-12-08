// Görev ve çalışan kartları, avatar (tasarım: Görevler ve Çalışanlar ekranları).

import { Pressable, StyleSheet, View } from 'react-native';

import { basHarfler, CALISAN_HIZ_KMH, dakikaEkle, km, mesafeKm, saatDk } from '../bicim';
import { avatarRengi, bosluk, calisanDurumRenkleri, gorevRenkleri, kose, renk } from '../tema';
import type { Calisan, Gorev, Koordinat, SimDurumu } from '../tipler';
import { Ikon } from './Ikon';
import { Metin, Rozet, TurEtiketi } from './Temel';

// --- Avatar ---------------------------------------------------------------------------
export function Avatar({ calisan, boyut = 44, durumNoktasi }: { calisan: Pick<Calisan, 'id' | 'ad' | 'durum'>; boyut?: number; durumNoktasi?: boolean }) {
  const nokta = calisanDurumRenkleri[calisan.durum]?.nokta ?? renk.metinSoluk;
  return (
    <View style={{ width: boyut, height: boyut }}>
      <View style={[s.avatar, { width: boyut, height: boyut, borderRadius: boyut / 2, backgroundColor: avatarRengi(calisan.id, calisan.durum === 'mola') }]}>
        <Metin agirlik="kalin" boyut={boyut * 0.34} renk={renk.yuzey}>{basHarfler(calisan.ad)}</Metin>
      </View>
      {durumNoktasi ? <View style={[s.avatarNokta, { backgroundColor: nokta }]} /> : null}
    </View>
  );
}

// --- Görev metinleri ---------------------------------------------------------------------
const ISLEM: Record<string, string> = {
  TAKVİYE: 'araçlar bırakılıyor',
  TOPLAMA: 'araçlar toplanıyor',
  ŞARJ: 'bataryalar değiştiriliyor',
};

export const gorevBasligi = (g: Pick<Gorev, 'bolge' | 'adet' | 'tur'>) => `Bölge ${g.bolge} · ${g.adet} ${gorevRenkleri[g.tur].birim}`;

/** Kartın alt satırı: kalan yol, varış, aşama */
export function gorevAciklamasi(g: Gorev, simSaat: string | undefined): string {
  switch (g.durum) {
    case 'bekliyor':
      return `Müsait ${g.tur === 'ŞARJ' ? 'şarj ekibi' : 'dağıtım çalışanı'} bekleniyor`;
    case 'uygulanıyor':
      return `Bölgede · ${ISLEM[g.tur]}`;
    case 'tamamlandı': {
      const birim = gorevRenkleri[g.tur].birim;
      const eksik = g.uygulanan != null && g.uygulanan !== g.adet ? ` (${g.uygulanan}/${g.adet} ${birim})` : '';
      return `${saatDk(g.bitis)}’de tamamlandı${eksik}`;
    }
    case 'iptal':
      return `${saatDk(g.bitis)}’de iptal edildi`;
    default: {
      if (g.asama.startsWith('Depoda')) return g.asama;
      const varis = simSaat ? ` · tahmini varış ${dakikaEkle(simSaat, yolDk(g.kalan_km, g.depo_ugragi))}` : '';
      return `${g.depo_ugragi ? 'Depo üzerinden · ' : 'Hedefe '}${km(g.kalan_km)}${varis}`;
    }
  }
}

/** Yolda geçecek süre (dk); depoya uğranacaksa yükleme süresi eklenir (backend DEPO_ISLEM_DK) */
const yolDk = (kalanKm: number, depo: boolean) => (kalanKm / CALISAN_HIZ_KMH) * 60 + (depo ? 8 : 0);

const DURUM_ADI: Record<string, string> = {
  bekliyor: 'atanmadı', atandı: 'atandı', yolda: 'yolda', uygulanıyor: 'görevde', tamamlandı: 'tamamladı', iptal: 'iptal',
};

// --- Görev kartı ------------------------------------------------------------------------------
export function GorevKarti({ gorev: g, sim, onPress }: { gorev: Gorev; sim: SimDurumu | null; onPress?: () => void }) {
  const r = gorevRenkleri[g.tur];
  const bitti = g.durum === 'tamamlandı' || g.durum === 'iptal';
  const cubuk = g.durum === 'iptal' ? renk.kenarGuclu : g.gecikiyor ? renk.hata : r.cubuk;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${g.tur}, ${gorevBasligi(g)}, ${g.calisan_ad ?? 'çalışan yok'}, ${g.durum}, son saat ${saatDk(g.son_saat)}`}
      style={({ pressed }) => [s.kart, g.gecikiyor && !bitti && { borderColor: renk.hataKenar }, pressed && { opacity: 0.85 }]}
    >
      <View style={s.satir}>
        <TurEtiketi metin={g.tur} zemin={r.zemin} yazi={r.yazi} />
        <Metin agirlik="kalin" boyut={16} style={{ flex: 1 }} numberOfLines={1}>{gorevBasligi(g)}</Metin>
        <Metin boyut={12} renk={renk.metinIkincil}>{g.kaynak === 'otomatik' ? 'Otomatik' : 'Manuel'}</Metin>
      </View>
      <View style={s.satir}>
        <Metin boyut={13} renk={renk.metinUcuncul} style={{ flex: 1 }} numberOfLines={1}>
          {g.calisan_ad ? `${g.calisan_ad} · ${DURUM_ADI[g.durum]}` : 'Çalışan atanmadı'}
        </Metin>
        <Metin boyut={13} agirlik={g.gecikiyor && !bitti ? 'yariKalin' : 'normal'} renk={g.gecikiyor && !bitti ? renk.hataYazi : renk.metinUcuncul}>
          {bitti ? `Son saat ${saatDk(g.son_saat)}` : g.gecikiyor ? `Gecikti · ${saatDk(g.son_saat)}` : `Son saat ${saatDk(g.son_saat)}`}
        </Metin>
      </View>
      <View style={s.cubukZemin} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(g.ilerleme * 100) }}>
        <View style={[s.cubuk, { width: `${Math.max(g.durum === 'bekliyor' ? 0 : 3, g.ilerleme * 100)}%`, backgroundColor: cubuk }]} />
      </View>
      <Metin boyut={12} renk={renk.metinIkincil}>{gorevAciklamasi(g, sim?.saat)}</Metin>
    </Pressable>
  );
}

// --- Çalışan kartı -----------------------------------------------------------------------------
export const rolMetni = (c: Pick<Calisan, 'rol' | 'yuk' | 'kapasite'>) =>
  c.rol === 'dağıtım' ? `Dağıtım · kamyonette ${c.yuk}/${c.kapasite} araç` : `Şarj ekibi · ${c.yuk}/${c.kapasite} batarya`;

/** Kartın 3. satırı: görev, konum ya da mola */
export function calisanKonumu(c: Calisan, merkezler: { bolge: number; merkez: Koordinat }[], sim: SimDurumu | null): string {
  const g = c.aktif_gorev;
  if (c.durum === 'mola') return c.mola_bitis ? `Mola ${saatDk(c.mola_bitis)}’te bitiyor` : 'Molada';
  if (g) {
    const tur = gorevRenkleri[g.tur].ad.toLocaleLowerCase('tr');
    if (g.durum === 'uygulanıyor') return `B${g.bolge} ${tur} · ${ISLEM[g.tur]}`;
    if (g.asama.startsWith('Depoda')) return `B${g.bolge} ${tur} · ${g.asama.toLocaleLowerCase('tr')}`;
    const varis = sim ? ` · varış ${dakikaEkle(sim.saat, yolDk(c.kalan_km ?? 0, g.depo_ugragi))}` : '';
    return `B${g.bolge} ${tur} · ${g.adet} ${gorevRenkleri[g.tur].birim}${varis}`;
  }
  if (sim && mesafeKm(c.konum, sim.depo) < 0.15) return 'Depoda';
  const yakin = merkezler
    .map((m) => ({ ...m, km: mesafeKm(c.konum, m.merkez) }))
    .sort((a, b) => a.km - b.km)[0];
  return yakin ? `B${yakin.bolge} yakınında · ${km(yakin.km)}` : '';
}

export function CalisanKarti({
  calisan: c, alt, onPress,
}: { calisan: Calisan; alt: string; onPress?: () => void }) {
  const d = calisanDurumRenkleri[c.durum];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${c.ad}, ${d.ad}, ${alt}. Bildirimlerini görmek için dokunun`}
      style={({ pressed }) => [s.kart, s.calisanKart, pressed && { opacity: 0.85 }]}
    >
      <Avatar calisan={c} boyut={46} durumNoktasi />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={s.satir}>
          <Metin agirlik="kalin" boyut={15} style={{ flex: 1 }} numberOfLines={1}>{c.ad}</Metin>
          <Rozet metin={d.ad} zemin={d.zemin} yazi={d.yazi} boyut={12} />
        </View>
        <Metin boyut={12} renk={renk.metinIkincil} numberOfLines={1}>{rolMetni(c)}</Metin>
        <Metin boyut={13} renk={renk.metinUcuncul} numberOfLines={1}>{alt}</Metin>
      </View>
      <Ikon ad="sag" boyut={18} renk={renk.metinSoluk} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarNokta: { position: 'absolute', right: -1, bottom: -1, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: renk.yuzey },
  kart: { backgroundColor: renk.yuzey, borderRadius: kose.bolum, borderWidth: 1, borderColor: renk.kenar, padding: bosluk.xl, gap: bosluk.s },
  calisanKart: { flexDirection: 'row', alignItems: 'center', gap: bosluk.l },
  satir: { flexDirection: 'row', alignItems: 'center', gap: bosluk.s },
  cubukZemin: { height: 6, borderRadius: 3, backgroundColor: renk.segmentZemin, overflow: 'hidden', marginTop: 2 },
  cubuk: { height: 6, borderRadius: 3 },
});
