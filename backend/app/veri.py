"""Analiz çıktısı dosyalarını okuma ve bölge geometrileri."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd
from shapely.geometry import MultiPoint

from . import ayarlar


@dataclass
class Veri:
    sehir_saatlik: pd.DataFrame
    bolge_gunluk: pd.DataFrame
    istasyonlar: pd.DataFrame
    bolge_profilleri: pd.DataFrame
    bolge_saat_profilleri: pd.DataFrame
    bolgeler: list[dict] = field(default_factory=list)
    # bolge → son 30 günde aktif istasyon sayısı (05_karar_destek.ipynb, 5.2);
    # gelecek günlerin bölge modeli girdisi olarak kullanılır
    aktif_istasyon: dict[int, int] = field(default_factory=dict)

    def tarih_araligi(self) -> dict:
        return {
            "baslangic": self.sehir_saatlik["zaman"].min().date().isoformat(),
            "bitis": self.sehir_saatlik["zaman"].max().date().isoformat(),
        }


def _int_sutun(df: pd.DataFrame, sutun: str) -> None:
    """Float gelen kimlik sütunlarını tam sayıya çevirir (eksik değerler korunur)."""
    if sutun in df.columns:
        df[sutun] = df[sutun].round().astype("Int64")


def veri_yukle(klasor: Path = ayarlar.VERI_KLASORU) -> Veri:
    eksik = [
        d for d in (
            ayarlar.SEHIR_SAATLIK_DOSYA,
            ayarlar.BOLGE_GUNLUK_DOSYA,
            ayarlar.ISTASYON_OZET_DOSYA,
            ayarlar.BOLGE_PROFIL_DOSYA,
            ayarlar.BOLGE_SAAT_PROFIL_DOSYA,
        )
        if not (klasor / d).exists()
    ]
    if eksik:
        raise FileNotFoundError(f"{klasor} içinde eksik veri dosyaları: {', '.join(eksik)}")

    sehir = pd.read_parquet(klasor / ayarlar.SEHIR_SAATLIK_DOSYA)
    bolge_gunluk = pd.read_parquet(klasor / ayarlar.BOLGE_GUNLUK_DOSYA)
    istasyonlar = pd.read_parquet(klasor / ayarlar.ISTASYON_OZET_DOSYA)
    profiller = pd.read_csv(klasor / ayarlar.BOLGE_PROFIL_DOSYA, encoding="utf-8")
    saat_profilleri = pd.read_csv(klasor / ayarlar.BOLGE_SAAT_PROFIL_DOSYA, encoding="utf-8")

    for df in (bolge_gunluk, istasyonlar, profiller, saat_profilleri):
        _int_sutun(df, "bolge")
    _int_sutun(istasyonlar, "profil_kume")
    _int_sutun(istasyonlar, "dbscan")
    bolge_gunluk["bolge"] = bolge_gunluk["bolge"].astype(int)

    veri = Veri(sehir, bolge_gunluk, istasyonlar, profiller, saat_profilleri)
    veri.bolgeler = bolgeleri_hazirla(profiller, istasyonlar)
    veri.aktif_istasyon = aktif_istasyon_sayilari(istasyonlar)
    return veri


def aktif_istasyon_sayilari(istasyonlar: pd.DataFrame, gun: int = ayarlar.AKTIF_ISTASYON_GUN) -> dict[int, int]:
    """Bölge başına, son veri tarihinden önceki `gun` gün içinde kullanılmış istasyon sayısı."""
    son = pd.to_datetime(istasyonlar["son_tarih"])
    aktif = istasyonlar[(son >= son.max() - pd.Timedelta(days=gun)) & istasyonlar["bolge"].notna()]
    return {int(b): int(n) for b, n in aktif.groupby("bolge").size().items()}


def bolge_poligonu(enlemler, boylamlar) -> list[list[float]]:
    """İstasyon noktalarının dış bükey zarfı; [[enlem, boylam], ...] (kapalı halka).

    3'ten az nokta veya doğrusal dizilimde zarf poligon olmaz; o durumda
    noktaların etrafına küçük bir tampon çizilir ki haritada yine görünsün.
    """
    noktalar = MultiPoint([(float(lon), float(lat)) for lat, lon in zip(enlemler, boylamlar)])
    zarf = noktalar.convex_hull
    if zarf.geom_type != "Polygon":
        zarf = zarf.buffer(0.003).convex_hull  # ≈ 300 m
    return [[round(lat, 6), round(lon, 6)] for lon, lat in zarf.exterior.coords]


def bolgeleri_hazirla(profiller: pd.DataFrame, istasyonlar: pd.DataFrame) -> list[dict]:
    bolgeler = []
    for p in profiller.sort_values("bolge").itertuples(index=False):
        ist = istasyonlar[istasyonlar["bolge"] == p.bolge]
        bolgeler.append({
            "bolge": int(p.bolge),
            "kullanim_tipi": p.kullanim_tipi,
            "renk": ayarlar.KULLANIM_TIPI_RENK.get(p.kullanim_tipi, ayarlar.VARSAYILAN_RENK),
            "merkez": [float(p.enlem), float(p.boylam)],
            "poligon": bolge_poligonu(ist["enlem"], ist["boylam"]),
            "istasyon_sayisi": int(len(ist)),
            "ornek_istasyon": p.ornek_istasyon,
            "ort_mesafe_km": round(float(p.ort_mesafe_km), 3),
            "medyan_sure_dk": round(float(p.medyan_sure_dk), 1),
            "donus_orani": round(float(p.donus_orani), 4),
            "net_akis_orani": round(float(p.net_akis_orani), 4),
            "tepe_saat_is": int(p.tepe_saat_is),
            "tepe_saat_tatil": int(p.tepe_saat_tatil),
        })
    return bolgeler


def istasyon_listesi(istasyonlar: pd.DataFrame) -> list[dict]:
    def _opsiyonel(x):
        return None if pd.isna(x) else int(x)

    return [
        {
            "kod": r.istasyon_kod,
            "ad": r.ad,
            "enlem": float(r.enlem),
            "boylam": float(r.boylam),
            "bolge": _opsiyonel(r.bolge),
            "profil_kume": _opsiyonel(r.profil_kume),
            "kiralama": int(r.kiralama),
            "gunluk_ort": round(float(r.gunluk_ort), 2),
        }
        for r in istasyonlar.itertuples(index=False)
    ]
