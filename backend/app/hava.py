"""Saatlik hava: Open-Meteo tahmini, elle senaryo ve iklim ortalaması yedeği (notebook 5, bölüm 4)."""

from __future__ import annotations

import logging
import time
from datetime import date, timedelta

import numpy as np
import pandas as pd
import requests
from pydantic import BaseModel, Field, model_validator

from . import ayarlar

log = logging.getLogger("uvicorn.error")

HAVA_SUTUNLARI = [
    "temperature_2m", "apparent_temperature", "precipitation", "rain", "snowfall",
    "wind_speed_10m", "relative_humidity_2m", "weather_code",
]

KAYNAK_OPEN_METEO = "Open-Meteo"
KAYNAK_SENARYO = "Senaryo"
KAYNAK_IKLIM = "Senaryo (iklim ortalaması)"
KAYNAK_HAFTALIK_YEDEK = "senaryo"  # haftalık simülasyon: Open-Meteo yoksa iklim ortalaması


class Senaryo(BaseModel):
    """Elle girilen hava senaryosu, ör. "yarın 28 °C, 15–17 arası yağmur"."""

    tarih: date | None = Field(None, description="Boşsa her tarihe uygulanır")
    sicaklik_max: float = Field(..., ge=-30, le=50, description="Günün en yüksek sıcaklığı (°C)")
    sicaklik_min: float | None = Field(None, ge=-40, le=45, description="Boşsa sicaklik_max − 10")
    yagis_baslangic: int | None = Field(None, ge=0, le=23, description="Yağışın başladığı saat")
    yagis_bitis: int | None = Field(None, ge=0, le=23, description="Yağışın bittiği saat (dahil)")
    yagis_mm_saat: float = Field(1.5, ge=0, le=50)
    kar: bool = Field(False, description="Yağış kar olarak düşsün")
    ruzgar_kmh: float = Field(8.0, ge=0, le=150)
    nem: float = Field(55.0, ge=0, le=100)

    @model_validator(mode="after")
    def _kontrol(self):
        if (self.yagis_baslangic is None) != (self.yagis_bitis is None):
            raise ValueError("yagis_baslangic ve yagis_bitis birlikte verilmeli")
        if self.yagis_baslangic is not None and self.yagis_bitis < self.yagis_baslangic:
            raise ValueError("yagis_bitis, yagis_baslangic'tan önce olamaz")
        if self.sicaklik_min is not None and self.sicaklik_min > self.sicaklik_max:
            raise ValueError("sicaklik_min, sicaklik_max'tan büyük olamaz")
        return self


def senaryodan_saatlik(s: Senaryo) -> pd.DataFrame:
    """Senaryodan 24 saatlik hava tablosu üretir.

    Sıcaklık günlük döngüsü: en düşük 05:00'te, en yüksek 15:00'te (kosinüs eğrisi).
    """
    saat = np.arange(24)
    t_min = s.sicaklik_min if s.sicaklik_min is not None else s.sicaklik_max - 10
    # 15:00'te 1, 05:00'te 0 olan yumuşak eğri (05→15 yükselir, 15→05 iner)
    faz = np.where(
        (saat >= 5) & (saat <= 15),
        (saat - 5) / 10,
        1 - ((saat - 15) % 24) / 14,
    )
    agirlik = (1 - np.cos(np.pi * faz)) / 2
    sicaklik = t_min + (s.sicaklik_max - t_min) * agirlik

    yagis = np.zeros(24)
    if s.yagis_baslangic is not None:
        yagis[s.yagis_baslangic:s.yagis_bitis + 1] = s.yagis_mm_saat
    kar = yagis * 0.7 if s.kar else np.zeros(24)  # Open-Meteo: kar cm ≈ 0.7 × su mm
    yagmur = np.zeros(24) if s.kar else yagis
    kod = np.where(yagis > 0, np.where(s.kar, 73, 63), 0)

    return pd.DataFrame({
        "saat": saat,
        "temperature_2m": sicaklik.round(1),
        "apparent_temperature": (sicaklik - 0.1 * s.ruzgar_kmh).round(1),
        "precipitation": yagis,
        "rain": yagmur,
        "snowfall": kar,
        "wind_speed_10m": np.full(24, s.ruzgar_kmh),
        "relative_humidity_2m": np.where(yagis > 0, max(s.nem, 85.0), s.nem),
        "weather_code": kod,
    })


def iklim_senaryosu(tarih: date, sehir_saatlik: pd.DataFrame) -> Senaryo:
    """Open-Meteo'ya ulaşılamazsa: eğitim verisinde o ayın ortalama günlük havası (yağışsız)."""
    ay = sehir_saatlik[sehir_saatlik["ay"] == tarih.month]
    gunluk = ay.groupby(ay["zaman"].dt.date).agg(
        tmax=("temperature_2m", "max"), tmin=("temperature_2m", "min"),
        ruzgar=("wind_speed_10m", "mean"), nem=("relative_humidity_2m", "mean"),
    ).mean()
    return Senaryo(
        tarih=tarih,
        sicaklik_max=round(float(gunluk.tmax), 1),
        sicaklik_min=round(float(gunluk.tmin), 1),
        ruzgar_kmh=round(float(gunluk.ruzgar), 1),
        nem=round(float(gunluk.nem), 0),
    )


# --- Open-Meteo ---------------------------------------------------------------
_onbellek: dict[date, tuple[float, pd.DataFrame | None]] = {}


def open_meteo_saatlik(tarih: date) -> pd.DataFrame:
    """Open-Meteo'dan 24 saatlik tahmin. Başarısızlıkta istisna fırlatır."""
    yanit = requests.get(
        ayarlar.OPEN_METEO_URL,
        params={
            "latitude": ayarlar.KONYA_KONUM[0],
            "longitude": ayarlar.KONYA_KONUM[1],
            "hourly": ",".join(HAVA_SUTUNLARI),
            "timezone": ayarlar.SAAT_DILIMI_ADI,
            "start_date": tarih.isoformat(),
            "end_date": tarih.isoformat(),
        },
        timeout=ayarlar.OPEN_METEO_ZAMAN_ASIMI_SN,
    )
    yanit.raise_for_status()
    saatlik = pd.DataFrame(yanit.json()["hourly"])
    if len(saatlik) != 24 or saatlik[HAVA_SUTUNLARI].isna().any().any():
        raise ValueError(f"Open-Meteo eksik veri döndürdü ({len(saatlik)} saat)")
    saatlik["saat"] = pd.to_datetime(saatlik["time"]).dt.hour
    return saatlik[["saat", *HAVA_SUTUNLARI]]


def _open_meteo_onbellekli(tarih: date) -> pd.DataFrame | None:
    """Başarılı yanıtlar 30 dk, başarısızlıklar 1 dk saklanır (her yoklamada beklememek için)."""
    simdi = time.monotonic()
    if tarih in _onbellek:
        zaman, df = _onbellek[tarih]
        sure = ayarlar.HAVA_ONBELLEK_SN if df is not None else ayarlar.HAVA_HATA_ONBELLEK_SN
        if simdi - zaman < sure:
            return df
    try:
        df = open_meteo_saatlik(tarih)
    except Exception as hata:
        log.warning("Open-Meteo'ya ulaşılamadı (%s): %s", tarih, hata)
        df = None
    _onbellek[tarih] = (simdi, df)
    return df


def open_meteo_haftalik(baslangic: date, gun_sayisi: int, bugun: date) -> dict[date, pd.DataFrame]:
    """Open-Meteo'dan `forecast_days` ile çok günlük saatlik tahmin; her gün 24 satırlık tablo.

    Tahmin bugünden başlar; istenen günler bu aralıktan kesilir. Başarısızlıkta istisna fırlatır.
    """
    bitis = baslangic + timedelta(days=gun_sayisi - 1)
    gun = (bitis - bugun).days + 1
    if baslangic < bugun or gun > ayarlar.OPEN_METEO_EN_FAZLA_GUN:
        raise ValueError(f"Open-Meteo yalnızca bugünden sonraki {ayarlar.OPEN_METEO_EN_FAZLA_GUN} günü tahmin eder")
    yanit = requests.get(
        ayarlar.OPEN_METEO_URL,
        params={
            "latitude": ayarlar.KONYA_KONUM[0],
            "longitude": ayarlar.KONYA_KONUM[1],
            "hourly": ",".join(HAVA_SUTUNLARI),
            "timezone": ayarlar.SAAT_DILIMI_ADI,
            "forecast_days": gun,
        },
        timeout=ayarlar.OPEN_METEO_ZAMAN_ASIMI_SN,
    )
    yanit.raise_for_status()
    df = pd.DataFrame(yanit.json()["hourly"])
    df["zaman"] = pd.to_datetime(df["time"])
    gunler = {}
    for i in range(gun_sayisi):
        t = baslangic + timedelta(days=i)
        g = df[df["zaman"].dt.date == t]
        if len(g) != 24 or g[HAVA_SUTUNLARI].isna().any().any():
            raise ValueError(f"Open-Meteo {t} için eksik veri döndürdü ({len(g)} saat)")
        gunler[t] = g.assign(saat=g["zaman"].dt.hour)[["saat", *HAVA_SUTUNLARI]].reset_index(drop=True)
    return gunler


_haftalik_onbellek: dict[tuple[date, int], tuple[float, dict[date, pd.DataFrame] | None]] = {}


def haftalik_hava_getir(baslangic: date, gun_sayisi: int, bugun: date,
                        sehir_saatlik: pd.DataFrame) -> tuple[dict[date, pd.DataFrame], str]:
    """Open-Meteo (30 dk önbellek) → ulaşılamazsa her gün için iklim ortalaması senaryosu."""
    simdi = time.monotonic()
    anahtar = (baslangic, gun_sayisi)
    kayit = _haftalik_onbellek.get(anahtar)
    if kayit is not None and simdi - kayit[0] < (
            ayarlar.HAVA_ONBELLEK_SN if kayit[1] is not None else ayarlar.HAVA_HATA_ONBELLEK_SN):
        gunler = kayit[1]
    else:
        try:
            gunler = open_meteo_haftalik(baslangic, gun_sayisi, bugun)
        except Exception as hata:
            log.warning("Open-Meteo haftalık tahmini alınamadı (%s, %d gün): %s", baslangic, gun_sayisi, hata)
            gunler = None
        _haftalik_onbellek[anahtar] = (simdi, gunler)
    if gunler is not None:
        return gunler, KAYNAK_OPEN_METEO
    yedek = {}
    for i in range(gun_sayisi):
        t = baslangic + timedelta(days=i)
        yedek[t] = senaryodan_saatlik(iklim_senaryosu(t, sehir_saatlik))
    return yedek, KAYNAK_HAFTALIK_YEDEK


def onbellegi_temizle() -> None:
    _onbellek.clear()
    _haftalik_onbellek.clear()


def hava_getir(tarih: date, senaryo: Senaryo | None, sehir_saatlik: pd.DataFrame) -> tuple[pd.DataFrame, str]:
    """Öncelik: etkin senaryo → Open-Meteo → iklim ortalaması."""
    if senaryo is not None and senaryo.tarih in (None, tarih):
        return senaryodan_saatlik(senaryo), KAYNAK_SENARYO
    df = _open_meteo_onbellekli(tarih)
    if df is not None:
        return df, KAYNAK_OPEN_METEO
    return senaryodan_saatlik(iklim_senaryosu(tarih, sehir_saatlik)), KAYNAK_IKLIM


def hava_ozeti(saatlik: pd.DataFrame) -> dict:
    yagisli = saatlik.loc[saatlik["precipitation"] > 0, "saat"].astype(int).tolist()
    return {
        "sicaklik_min": round(float(saatlik["temperature_2m"].min()), 1),
        "sicaklik_max": round(float(saatlik["temperature_2m"].max()), 1),
        "sicaklik_ort": round(float(saatlik["temperature_2m"].mean()), 1),
        "yagis_toplam": round(float(saatlik["precipitation"].sum()), 1),
        "kar_toplam": round(float(saatlik["snowfall"].sum()), 1),
        "ruzgar_max": round(float(saatlik["wind_speed_10m"].max()), 1),
        "yagisli_saatler": yagisli,
    }


def hava_saatlik_json(saatlik: pd.DataFrame) -> list[dict]:
    return [
        {
            "saat": int(r.saat),
            "sicaklik": round(float(r.temperature_2m), 1),
            "hissedilen": round(float(r.apparent_temperature), 1),
            "yagis": round(float(r.precipitation), 2),
            "kar": round(float(r.snowfall), 2),
            "ruzgar": round(float(r.wind_speed_10m), 1),
            "nem": round(float(r.relative_humidity_2m)),
            "hava_kodu": int(r.weather_code),
        }
        for r in saatlik.itertuples(index=False)
    ]
