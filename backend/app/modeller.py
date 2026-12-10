"""Üç talep modelini parquet verisinden eğitir (notebook 5, bölüm 2).

Colab'da kaydedilen .joblib dosyaları farklı scikit-learn sürümünde açılmadığı
için modeller her açılışta yeniden eğitilir. Özellikler ve hiperparametreler
kaydedilen modellerle birebir aynıdır.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler

from . import ayarlar
from .veri import Veri

TAKVIM = ["hafta_sonu", "tatil", "arife", "okul_donemi"]
HAVA_SAATLIK = ["precipitation", "wind_speed_10m", "relative_humidity_2m", "snowfall"]

SEHIR_OZELLIKLER = ["saat", "sicaklik", "gun", "ay", *HAVA_SAATLIK, *TAKVIM]
YOGUN_OZELLIKLER = [
    "saat_sin", "saat_cos", "ay_sin", "ay_cos", "gun_sin", "gun_cos",
    "sicaklik", "sicaklik2", *HAVA_SAATLIK, *TAKVIM,
]
BOLGE_OZELLIKLER = [
    "bolge", "is_gunu", "gun", "ay", "acik_istasyon",
    "sicaklik_ort", "sicaklik_max", "yagis_toplam", "gunduz_yagisli_saat",
    "ruzgar_ort", "kar_toplam", *TAKVIM,
]


def saatlik_ozellik(df: pd.DataFrame) -> pd.DataFrame:
    """Saatlik tabloya model özelliklerini ekler (saat, gun, ay ve hava sütunları gerekli)."""
    df = df.copy()
    df["sicaklik"] = df["temperature_2m"]
    df["sicaklik2"] = df["sicaklik"] ** 2
    for sutun, periyot in (("saat", 24), ("ay", 12), ("gun", 7)):
        aci = 2 * np.pi * df[sutun] / periyot
        df[f"{sutun}_sin"] = np.sin(aci)
        df[f"{sutun}_cos"] = np.cos(aci)
    return df


def sehir_modeli(derece: int = ayarlar.POLINOM_DERECESI) -> Pipeline:
    on_isleme = ColumnTransformer([
        ("poli", Pipeline([
            ("olcek", StandardScaler()),
            ("poli", PolynomialFeatures(degree=derece, include_bias=False)),
        ]), ["saat", "sicaklik"]),
        ("dogrusal", StandardScaler(), [o for o in SEHIR_OZELLIKLER if o not in ("saat", "sicaklik")]),
    ])
    return Pipeline([("on", on_isleme), ("lr", LinearRegression())])


def yogun_modeli() -> Pipeline:
    return Pipeline([
        ("o", StandardScaler()),
        ("m", LogisticRegression(class_weight="balanced", max_iter=2000)),
    ])


def bolge_modeli() -> RandomForestRegressor:
    return RandomForestRegressor(
        n_estimators=ayarlar.RF_AGAC_SAYISI,
        min_samples_leaf=ayarlar.RF_MIN_YAPRAK,
        random_state=ayarlar.RF_RASTGELE_DURUM,
        n_jobs=-1,
    )


@dataclass
class Modeller:
    sehir: Pipeline
    yogun: Pipeline
    bolge: RandomForestRegressor
    yogun_esik: float
    egitim_suresi_sn: float
    # Tahminleri makul aralıkta tutmak için (plan motoru kullanır)
    sehir_kiralama_max: float
    bolge_kiralama_max: dict[int, float]
    sicaklik_aralik: tuple[float, float]  # eğitim verisindeki saatlik sıcaklık aralığı

    def ozet(self) -> dict:
        return {
            "sehir": "Polinomal regresyon (derece %d)" % ayarlar.POLINOM_DERECESI,
            "bolge": "Random Forest (%d ağaç)" % ayarlar.RF_AGAC_SAYISI,
            "yogun_saat": "Lojistik regresyon (yoğun: > %g kiralama/saat)" % self.yogun_esik,
            "egitim_suresi_sn": round(self.egitim_suresi_sn, 2),
        }


def modelleri_egit(veri: Veri) -> Modeller:
    bas = time.perf_counter()

    saatlik = saatlik_ozellik(veri.sehir_saatlik)
    y_saat = saatlik["kiralama"]

    sehir = sehir_modeli().fit(saatlik[SEHIR_OZELLIKLER], y_saat)

    esik = float(ayarlar.YOGUN_SAAT_ESIGI)
    yogun = yogun_modeli().fit(saatlik[YOGUN_OZELLIKLER], (y_saat > esik).astype(int))

    gunluk = veri.bolge_gunluk
    bolge = bolge_modeli().fit(gunluk[BOLGE_OZELLIKLER], gunluk["kiralama"])

    return Modeller(
        sehir=sehir,
        yogun=yogun,
        bolge=bolge,
        yogun_esik=esik,
        egitim_suresi_sn=time.perf_counter() - bas,
        sehir_kiralama_max=float(y_saat.max()),
        bolge_kiralama_max={int(b): float(m) for b, m in gunluk.groupby("bolge")["kiralama"].max().items()},
        sicaklik_aralik=(float(saatlik["sicaklik"].min()), float(saatlik["sicaklik"].max())),
    )


def gecmis_test(veri: Veri, gun: int = 90) -> dict:
    """Geriye dönük test: bölge modeli son `gun` gün hariç veriyle eğitilir, o günler tahmin edilir.
    Kıyas: eğitim dönemindeki aynı bölge × gün tipi ortalaması (basit plan). Hata günlük şehir
    toplamında ölçülür (planın kullandığı büyüklük)."""
    g = veri.bolge_gunluk
    tarih = pd.to_datetime(g["tarih"])
    kesim = tarih.max() - pd.Timedelta(days=gun)
    egitim, test = g[tarih <= kesim], g[tarih > kesim].copy()
    model = bolge_modeli().fit(egitim[BOLGE_OZELLIKLER], egitim["kiralama"])
    test["tahmin"] = np.clip(model.predict(test[BOLGE_OZELLIKLER]), 0, None)
    ortalama = egitim.groupby(["bolge", "is_gunu"])["kiralama"].mean()
    test["ortalama"] = [float(ortalama.get((b, i), 0.0)) for b, i in zip(test["bolge"], test["is_gunu"])]
    gunluk = test.groupby("tarih")[["kiralama", "tahmin", "ortalama"]].sum().sort_index()
    hata = (gunluk["tahmin"] - gunluk["kiralama"]).abs()
    naif = (gunluk["ortalama"] - gunluk["kiralama"]).abs()
    return {
        "gun": int(len(gunluk)),
        "baslangic": pd.Timestamp(gunluk.index.min()).date().isoformat(),
        "bitis": pd.Timestamp(gunluk.index.max()).date().isoformat(),
        "ort_gercek": round(float(gunluk["kiralama"].mean()), 1),
        "mae": round(float(hata.mean()), 1),
        "ortalama_mae": round(float(naif.mean()), 1),
        "iyilesme_yuzde": round(float(100 * (1 - hata.mean() / naif.mean())), 0) if naif.mean() else 0.0,
        "wape_yuzde": round(float(100 * hata.sum() / gunluk["kiralama"].sum()), 1),
        "gunluk": [
            {"tarih": pd.Timestamp(t).date().isoformat(), "gercek": int(r.kiralama), "tahmin": round(float(r.tahmin), 1)}
            for t, r in gunluk.tail(30).iterrows()
        ],
    }
