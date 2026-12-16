"""Haftalık simülasyon: verilen filoyu önümüzdeki günlerin bölge ihtiyacına göre dağıtır.

Akış (her gün için): saatlik hava → eğitimdeki günlük hava özellikleri (`gunluk_hava`) ve
takvim (`zaman_ozellik`) → bölge tahmini (Random Forest, `bolge_tahminleri`) ve yoğun saatler
(lojistik, `sehir_saatlik_tahmin`) → gerekli araç → filo dağıtımı → karşılanan talep.
"""

from __future__ import annotations

import math
from collections import Counter
from datetime import date

import pandas as pd

from . import ayarlar
from .modeller import Modeller
from .plan import bolge_tahminleri, gunluk_hava, sehir_saatlik_tahmin, tepe_ve_hazir, zaman_ozellik
from .veri import Veri

GUN_ADLARI = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]


# --- Hava özeti ---------------------------------------------------------------------
def hava_ozet_metni(kod: int) -> str:
    """WMO hava kodu → kısa Türkçe metin (mobildeki `havaDurumu` ile aynı gruplar)."""
    if kod == 0:
        return "Açık"
    if kod in (1, 2):
        return "Parçalı bulutlu"
    if kod == 3:
        return "Kapalı"
    if kod in (45, 48):
        return "Sisli"
    if 51 <= kod <= 57:
        return "Çiseleme"
    if 71 <= kod <= 77 or kod in (85, 86):
        return "Karlı"
    if 80 <= kod <= 82:
        return "Sağanak yağışlı"
    if kod >= 95:
        return "Gök gürültülü"
    if 61 <= kod <= 67:
        return "Yağmurlu"
    return "Bulutlu"


def gunduz_baskin_kod(saatlik: pd.DataFrame) -> int:
    """Gündüz (08–20) en sık görülen hava kodu; eşitlikte daha belirgin hava (büyük kod)."""
    gunduz = saatlik[saatlik["saat"].between(ayarlar.GUNDUZ_BASLANGIC, ayarlar.GUNDUZ_BITIS)]
    sayac = Counter(int(k) for k in gunduz["weather_code"])
    return max(sayac.items(), key=lambda x: (x[1], x[0]))[0]


# --- Araç hesabı ve dağıtım -----------------------------------------------------------
def gerekli_arac(tahmin: float, guvenlik_payi: float, arac_basina: float) -> int:
    """ceil(tahmin × güvenlik payı ÷ araç başına yolculuk), en az 0.

    Kayan nokta hatası (ör. 3.0000000000000004) bir araç fazla vermesin diye yuvarlanır.
    """
    return max(0, math.ceil(round(tahmin * guvenlik_payi / arac_basina, 9)))


def filo_dagit(gerekli: dict[int, int], filo: int) -> dict[int, int]:
    """Filoyu bölgelere dağıtır; hiçbir bölge ihtiyacından fazla almaz.

    - Toplam ihtiyaç ≤ filo: her bölge ihtiyacı kadar alır (artan depoda kalır).
    - Toplam ihtiyaç > filo: ihtiyacı olan her bölge önce 1 araç alır, kalan araçlar (ihtiyaç − 1)
      ile orantılı ve en büyük kalan yöntemiyle dağıtılır; toplam tam olarak filoya eşit olur.
      Filo ihtiyacı olan bölge sayısından azsa araçlar en çok ihtiyacı olan bölgelere birer verilir.
    """
    toplam = sum(gerekli.values())
    if toplam <= filo:
        return dict(gerekli)
    atanan = {b: 0 for b in gerekli}
    # Eşitlikte: ihtiyacı büyük olan, sonra bölge numarası küçük olan önce
    ihtiyacli = sorted((b for b, g in gerekli.items() if g > 0), key=lambda b: (-gerekli[b], b))
    if filo <= len(ihtiyacli):
        for b in ihtiyacli[:filo]:
            atanan[b] = 1
        return atanan
    for b in ihtiyacli:
        atanan[b] = 1
    kalan = filo - len(ihtiyacli)
    agirlik = {b: gerekli[b] - 1 for b in ihtiyacli}
    agirlik_top = sum(agirlik.values())  # = toplam − bölge sayısı > kalan, kotalar ihtiyacı aşmaz
    kota = {b: kalan * agirlik[b] / agirlik_top for b in ihtiyacli}
    for b in ihtiyacli:
        atanan[b] += math.floor(kota[b])
    artan = filo - sum(atanan.values())
    sira = sorted(ihtiyacli, key=lambda b: (-(kota[b] - math.floor(kota[b])), -gerekli[b], b))
    for b in sira[:artan]:
        atanan[b] += 1
    return atanan


def durum_etiketi(ihtiyac: int, filo: int) -> str:
    if ihtiyac <= filo:
        return "yeterli"
    return "sinirda" if filo >= ayarlar.FILO_SINIRDA_ORANI * ihtiyac else "yetersiz"


# --- Simülasyon -----------------------------------------------------------------------
def _gun(tarih: date, saatlik: pd.DataFrame, filo: int, guvenlik_payi: float, arac_basina: float,
         veri: Veri, modeller: Modeller) -> dict:
    takvim = zaman_ozellik(tarih)
    hava_gun = gunluk_hava(saatlik)
    tahminler = bolge_tahminleri(hava_gun, takvim, veri, modeller)
    sehir_df = sehir_saatlik_tahmin(saatlik, takvim, modeller)
    yogun = sehir_df.loc[sehir_df["yogun_olasilik"] >= ayarlar.YOGUN_OLASILIK_ESIGI, "saat"].astype(int).tolist()

    gerekli = {b: gerekli_arac(t, guvenlik_payi, arac_basina) for b, t in tahminler.items()}
    atanan = filo_dagit(gerekli, filo)

    bolgeler = []
    for p in veri.bolge_profilleri.to_dict("records"):
        b = int(p["bolge"])
        tahmin = tahminler[b]
        kapasite = atanan[b] * arac_basina
        karsilanan = min(tahmin, kapasite)
        tepe, hazir = tepe_ve_hazir(p, takvim["is_gunu"])
        bolgeler.append({
            "bolge": b,
            "kullanim_tipi": p["kullanim_tipi"],
            "ornek_istasyon": p["ornek_istasyon"],
            "tahmin_kiralama": round(tahmin, 2),  # /plan ile aynı yuvarlama
            "gerekli_arac": gerekli[b],
            "atanan_arac": atanan[b],
            "eksik_arac": max(0, gerekli[b] - atanan[b]),
            "kapasite": round(kapasite, 1),
            "karsilanan_kiralama": round(karsilanan, 1),
            "kullanim_orani": round(tahmin / kapasite, 3) if kapasite > 0 else None,
            "kullanilacak_arac": math.ceil(round(karsilanan / arac_basina, 9)),
            "tepe_saat": tepe,
            "hazir_olma_saati": hazir,
        })

    toplam = sum(tahminler.values())
    ihtiyac = sum(gerekli.values())
    karsilanan_top = sum(min(tahminler[b], atanan[b] * arac_basina) for b in tahminler)
    kod = gunduz_baskin_kod(saatlik)
    return {
        "tarih": tarih.isoformat(),
        "gun_adi": GUN_ADLARI[tarih.weekday()],
        "gun_tipi": takvim["gun_tipi"],
        "hava": {
            "sicaklik_min": round(hava_gun["sicaklik_min"], 1),
            "sicaklik_max": round(hava_gun["sicaklik_max"], 1),
            "yagis_mm": round(hava_gun["yagis_toplam"], 1),
            "gunduz_yagisli_saat": hava_gun["gunduz_yagisli_saat"],
            "ruzgar_ort": round(hava_gun["ruzgar_ort"], 1),
            "kar_cm": round(hava_gun["kar_toplam"], 1),
            "ozet": hava_ozet_metni(kod),
            "hava_kodu": kod,
        },
        "toplam_tahmin": round(toplam, 1),
        "gerekli_arac": ihtiyac,
        "atanan_arac": sum(atanan.values()),
        "depoda_kalan": filo - sum(atanan.values()),
        "karsilanan_yuzde": round(100 * karsilanan_top / toplam, 1) if toplam > 0 else 100.0,
        "durum": durum_etiketi(ihtiyac, filo),
        "yogun_saatler": yogun,
        "bolgeler": bolgeler,
    }


def haftalik_simulasyon(gunler: dict[date, pd.DataFrame], hava_kaynagi: str, filo: int,
                        guvenlik_payi: float, arac_basina: float, veri: Veri, modeller: Modeller) -> dict:
    """gunler: tarih → o günün 24 saatlik havası (hava.haftalik_hava_getir)."""
    sonuc = [_gun(t, df, filo, guvenlik_payi, arac_basina, veri, modeller) for t, df in sorted(gunler.items())]
    en_yogun = max(sonuc, key=lambda g: g["toplam_tahmin"])
    return {
        "filo": filo,
        "hava_kaynagi": hava_kaynagi,
        "varsayimlar": {"guvenlik_payi": guvenlik_payi, "arac_basina_gunluk_yolculuk": arac_basina},
        "hafta": {
            "toplam_tahmin": round(sum(g["toplam_tahmin"] for g in sonuc), 1),
            "ort_karsilanan_yuzde": round(sum(g["karsilanan_yuzde"] for g in sonuc) / len(sonuc), 1),
            "yetersiz_gun": sum(g["durum"] == "yetersiz" for g in sonuc),
            "en_yogun_gun": en_yogun["tarih"],
            "onerilen_min_filo": max(g["gerekli_arac"] for g in sonuc),
        },
        "gunler": sonuc,
    }
