"""Bölge planı ve uyarılar (notebook 5, bölüm 5).

Akış: tarih + saatlik hava → takvim özellikleri → şehir saatlik tahmini (polinomal)
ve yoğun saat olasılığı (lojistik) → bölge günlük tahmini (Random Forest) →
araç, tepe saat, batarya ve net akış hesapları → uyarılar.
"""

from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache

import holidays
import numpy as np
import pandas as pd

from . import ayarlar
from .modeller import BOLGE_OZELLIKLER, SEHIR_OZELLIKLER, YOGUN_OZELLIKLER, Modeller, saatlik_ozellik
from .veri import Veri

TR_SAAT = timezone(timedelta(hours=ayarlar.SAAT_DILIMI_UTC_FARK))


def bugun() -> date:
    return datetime.now(TR_SAAT).date()


def simdi() -> datetime:
    """Türkiye saatiyle şu an (dakikaya yuvarlanmış, saat dilimi bilgisi olmadan)."""
    return datetime.now(TR_SAAT).replace(tzinfo=None, second=0, microsecond=0)


# --- Takvim -------------------------------------------------------------------
@lru_cache(maxsize=16)
def _tatiller(yil: int) -> holidays.HolidayBase:
    return holidays.Turkey(years=yil)


@lru_cache(maxsize=16)
def _arifeler(yil: int) -> holidays.HolidayBase:
    return holidays.Turkey(years=yil, categories=("half_day",))


def okul_donemi(tarih: date) -> int:
    """Veriyle birebir: 20 Oca–5 Şub (sömestr) ve 15 Haz–10 Eyl (yaz) tatil, kalan günler okul dönemi."""
    ay_gun = (tarih.month, tarih.day)
    somestr = (1, 20) <= ay_gun <= (2, 5)
    yaz = (6, 15) <= ay_gun <= (9, 10)
    return int(not (somestr or yaz))


def zaman_ozellik(tarih: date) -> dict:
    hafta_sonu = int(tarih.weekday() >= 5)
    tatil = int(tarih in _tatiller(tarih.year))
    is_gunu = int(not hafta_sonu and not tatil)
    return {
        "gun": tarih.weekday(),
        "ay": tarih.month,
        "yil": tarih.year,
        "hafta_sonu": hafta_sonu,
        "tatil": tatil,
        "arife": int(tarih in _arifeler(tarih.year)),
        "is_gunu": is_gunu,
        "okul_donemi": okul_donemi(tarih),
        "gun_tipi": "iş günü" if is_gunu else ("tatil" if tatil else "hafta sonu"),
    }


# --- Yardımcılar ----------------------------------------------------------------
def araliklar(saatler: list[int]) -> str:
    """[7, 8, 9, 17, 18] → "07–09, 17–18"."""
    if not saatler:
        return ""
    saatler = sorted(set(int(s) for s in saatler))
    parcalar, bas, onceki = [], saatler[0], saatler[0]
    for s in saatler[1:] + [None]:
        if s is not None and s == onceki + 1:
            onceki = s
            continue
        parcalar.append(f"{bas:02d}" if bas == onceki else f"{bas:02d}–{onceki:02d}")
        if s is not None:
            bas = onceki = s
    return ", ".join(parcalar)


def gunluk_hava(saatlik: pd.DataFrame) -> dict:
    """Saatlik havadan bölge modelinin günlük özellikleri (veri hazırlığıyla birebir)."""
    gunduz = saatlik["saat"].between(ayarlar.GUNDUZ_BASLANGIC, ayarlar.GUNDUZ_BITIS)
    return {
        "sicaklik_ort": float(saatlik["temperature_2m"].mean()),
        "sicaklik_max": float(saatlik["temperature_2m"].max()),
        "sicaklik_min": float(saatlik["temperature_2m"].min()),
        "yagis_toplam": float(saatlik["precipitation"].sum()),
        "kar_toplam": float(saatlik["snowfall"].sum()),
        "ruzgar_ort": float(saatlik["wind_speed_10m"].mean()),
        "gunduz_yagisli_saat": int((gunduz & (saatlik["precipitation"] > ayarlar.GUNDUZ_YAGIS_ESIGI_MM)).sum()),
    }


# --- Tahminler --------------------------------------------------------------------
def sehir_saatlik_tahmin(saatlik_hava: pd.DataFrame, takvim: dict, modeller: Modeller) -> pd.DataFrame:
    df = saatlik_hava.copy()
    for k in ("gun", "ay", "hafta_sonu", "tatil", "arife", "okul_donemi"):
        df[k] = takvim[k]
    df = saatlik_ozellik(df)
    # Derece 8'lik polinom eğitim aralığı dışında patlar: sıcaklığı aralığa kırp
    t_min, t_max = modeller.sicaklik_aralik
    poli = df.copy()
    poli["sicaklik"] = poli["sicaklik"].clip(t_min, t_max)
    tahmin = modeller.sehir.predict(poli[SEHIR_OZELLIKLER])
    df["tahmin"] = np.clip(tahmin, 0, modeller.sehir_kiralama_max)
    df["yogun_olasilik"] = modeller.yogun.predict_proba(df[YOGUN_OZELLIKLER])[:, 1]
    return df


def bolge_tahminleri(gunluk: dict, takvim: dict, veri: Veri, modeller: Modeller) -> dict[int, float]:
    satirlar = []
    for b in veri.bolge_profilleri["bolge"].astype(int):
        acik = veri.aktif_istasyon.get(b, 0)  # notebook'taki gibi: aktif istasyonu yoksa 0
        satirlar.append({**gunluk, **takvim, "bolge": b, "acik_istasyon": acik})
    X = pd.DataFrame(satirlar)
    tahmin = modeller.bolge.predict(X[BOLGE_OZELLIKLER])
    return {
        int(b): float(np.clip(t, 0, modeller.bolge_kiralama_max.get(int(b), np.inf)))
        for b, t in zip(X["bolge"], tahmin)
    }


# --- Bölge operasyon hesabı -----------------------------------------------------------
def tepe_ve_hazir(profil: dict, is_gunu: int) -> tuple[int, int]:
    """Bölgenin gün tipine göre tepe saati ve araçların hazır olması gereken saat."""
    tepe = int(profil["tepe_saat_is"] if is_gunu else profil["tepe_saat_tatil"])
    return tepe, max(0, tepe - ayarlar.HAZIRLIK_SURESI_SAAT)


def bolge_operasyonu(profil: dict, tahmin: float, is_gunu: int, saat_profili: list[float]) -> dict:
    """Bir bölgenin günlük tahmininden operasyon ihtiyacını hesaplar.

    profil: bolge_profilleri.csv satırı; saat_profili: o gün tipinin 24 saatlik talep payları.
    """
    gerekli = max(1, math.ceil(tahmin * ayarlar.GUVENLIK_PAYI / ayarlar.ARAC_BASINA_GUNLUK_YOLCULUK))
    tepe, hazir = tepe_ve_hazir(profil, is_gunu)
    toplam_km = tahmin * profil["ort_mesafe_km"]
    tuketim = toplam_km / ayarlar.BATARYA_MENZIL_KM * 100

    # Bir araç SABAH_BATARYA'dan SARJ_ESIGI'ne kadar kullanılabilir; aşan tüketim
    # için batarya değişimi (SARJ_ESIGI → %100) gerekir.
    kullanilabilir = gerekli * (ayarlar.SABAH_BATARYA - ayarlar.SARJ_ESIGI)
    degisim_kazanci = 100 - ayarlar.SARJ_ESIGI
    sarj = max(0, math.ceil((tuketim - kullanilabilir) / degisim_kazanci))
    gun_sonu = ayarlar.SABAH_BATARYA - (tuketim - sarj * degisim_kazanci) / gerekli

    return {
        "tahmin_kiralama": tahmin,
        "gerekli_arac": gerekli,
        "tepe_saat": tepe,
        "tepe_saat_talep": tahmin * saat_profili[tepe],
        "hazir_olma_saati": hazir,
        "toplam_km": toplam_km,
        "toplam_tuketim_yuzde": tuketim,
        "gun_ici_sarj_degisimi": sarj,
        "gun_sonu_ort_batarya": gun_sonu,
        "beklenen_net_akis": int(round(profil["net_akis_orani"] * tahmin)),
    }


def varsayimlar() -> dict:
    return {
        "arac_basina_gunluk_yolculuk": ayarlar.ARAC_BASINA_GUNLUK_YOLCULUK,
        "guvenlik_payi": ayarlar.GUVENLIK_PAYI,
        "hazirlik_suresi_saat": ayarlar.HAZIRLIK_SURESI_SAAT,
        "filo_bisiklet": ayarlar.FILO_BISIKLET,
        "yuva_araligi": [ayarlar.YUVA_MIN, ayarlar.YUVA_MAX],
        "kamyonet_kapasite": ayarlar.KAMYONET_KAPASITE,
        "ariza_olasiligi": ayarlar.ARIZA_OLASILIGI,
    }


def bilgi_mesaji(tarih: date, gun_tipi: str, toplam: float, arac: int) -> str:
    return f"{tarih:%d.%m.%Y} ({gun_tipi}): toplam {round(toplam)} kiralama, {arac} bisiklet öneriliyor."


# --- Uyarılar -----------------------------------------------------------------------
def _uyari(tur: str, mesaj: str, oncelik: int, bolge: int | None = None, saat: int | None = None,
           alt: str | None = None) -> dict:
    """id kararlıdır (aynı tarih ve durum → aynı id); otomatik mod görevleri buna bağlar."""
    kimlik = "-".join(str(x) for x in (tur, "sehir" if bolge is None else bolge, alt) if x is not None)
    return {"id": kimlik, "tur": tur, "bolge": bolge, "oncelik": oncelik, "saat": saat, "mesaj": mesaj}


def uyarilari_olustur(tarih, takvim, toplam, toplam_arac, yogun_saatler, hava_gun, sehir_df, bolgeler, modeller):
    u = [_uyari("BİLGİ", bilgi_mesaji(tarih, takvim["gun_tipi"], toplam, toplam_arac), 3)]

    if yogun_saatler:
        u.append(_uyari("YOĞUN", f"Yoğun saatler: {araliklar(yogun_saatler)}. Bu saatlerden önce işlek istasyonlarda bisiklet olmalı.",
                        1, saat=min(yogun_saatler)))

    # Hava
    gunduz = sehir_df[sehir_df["saat"].between(ayarlar.GUNDUZ_BASLANGIC, ayarlar.GUNDUZ_BITIS)]
    yagisli = gunduz.loc[gunduz["precipitation"] > ayarlar.GUNDUZ_YAGIS_ESIGI_MM, "saat"].tolist()
    if hava_gun["kar_toplam"] > 0:
        u.append(_uyari("HAVA", f"Kar yağışı bekleniyor ({araliklar(yagisli) or 'gece'}). Talep çok düşük, kaygan zemin riski.", 1, alt="kar"))
    elif yagisli:
        u.append(_uyari("HAVA", f"{araliklar(yagisli)} arası yağış bekleniyor; bu saatlerde talep düşer.", 2, saat=min(yagisli), alt="yagis"))
    t_min, t_max = modeller.sicaklik_aralik
    if hava_gun["sicaklik_min"] < ayarlar.SOGUK_UYARI_C:
        u.append(_uyari("HAVA", f"Hava çok soğuk (en düşük {hava_gun['sicaklik_min']:.1f} °C): sabah buzlanma riski, talep düşük.", 2, alt="soguk"))
    if hava_gun["sicaklik_max"] > ayarlar.SICAK_UYARI_C:
        u.append(_uyari("HAVA", f"Aşırı sıcak (en yüksek {hava_gun['sicaklik_max']:.1f} °C): öğle saatlerinde talep düşer.", 2, alt="sicak"))
    if sehir_df["wind_speed_10m"].max() > ayarlar.RUZGAR_UYARI_KMH:
        u.append(_uyari("HAVA", f"Kuvvetli rüzgar ({sehir_df['wind_speed_10m'].max():.0f} km/sa): sürüş zorlaşır, park halindeki bisikletler devrilebilir.", 2, alt="ruzgar"))
    if hava_gun["sicaklik_min"] < t_min or hava_gun["sicaklik_max"] > t_max:
        u.append(_uyari("HAVA", f"Sıcaklık modelin eğitim aralığı ({t_min:.0f}…{t_max:.0f} °C) dışında; tahminler daha belirsiz.", 3, alt="aralik"))

    # Bölgeler (bisiklet filosu: batarya yok; notebook'taki şarj hesabı plan çıktısında kalır)
    for b in bolgeler:
        if b.get("eksik_arac"):
            u.append(_uyari("DAĞITIM", f"Bölge {b['bolge']}'e {b['hazir_olma_saati']:02d}:00'a kadar {b['eksik_arac']} bisiklet takviyesi",
                            1 if b["eksik_arac"] >= 2 else 2, b["bolge"], b["hazir_olma_saati"], alt="takviye"))
        elif b["beklenen_net_akis"] <= -ayarlar.NET_AKIS_UYARI_ESIGI:
            u.append(_uyari("DAĞITIM", f"Bölge {b['bolge']} gün içinde ≈{-b['beklenen_net_akis']} bisiklet kaybedecek; tepe saatten ({b['tepe_saat']:02d}:00) önce takviye planlayın.",
                            2, b["bolge"], b["hazir_olma_saati"], alt="kayip"))
        elif b["beklenen_net_akis"] >= ayarlar.NET_AKIS_UYARI_ESIGI:
            u.append(_uyari("DAĞITIM", f"Bölge {b['bolge']}'de ≈{b['beklenen_net_akis']} bisiklet birikecek; akşam toplama planlayın.",
                            3, b["bolge"], alt="birikim"))

    u.sort(key=lambda x: (x["oncelik"], x["saat"] if x["saat"] is not None else 99))
    return u


# --- Ana fonksiyon --------------------------------------------------------------------
def plan_olustur(
    tarih: date,
    saatlik_hava: pd.DataFrame,
    hava_kaynagi: str,
    veri: Veri,
    modeller: Modeller,
    mevcut_arac: dict[int, int] | None = None,
    eksik_arac: dict[int, int] | None = None,
) -> dict:
    """mevcut_arac: filodan bölge → kiralanabilir bisiklet; eksik_arac: istasyon hedeflerinin
    bölgedeki toplam açığı (verilmezse gerekli − mevcut)."""
    takvim = zaman_ozellik(tarih)
    sehir_df = sehir_saatlik_tahmin(saatlik_hava, takvim, modeller)
    hava_gun = gunluk_hava(saatlik_hava)
    tahminler = bolge_tahminleri(hava_gun, takvim, veri, modeller)

    saat_prof = veri.bolge_saat_profilleri
    bolgeler, profil_dagilimi = [], np.zeros(24)
    harita = {b["bolge"]: b for b in veri.bolgeler}
    for p in veri.bolge_profilleri.to_dict("records"):
        b = int(p["bolge"])
        satir = saat_prof[(saat_prof["bolge"] == b) & (saat_prof["is_gunu"] == takvim["is_gunu"])]
        saat_payi = [float(satir[str(h)].iloc[0]) for h in range(24)]
        op = bolge_operasyonu(p, tahminler[b], takvim["is_gunu"], saat_payi)
        profil_dagilimi += np.array(saat_payi) * tahminler[b]

        kayit = {
            "bolge": b,
            "kullanim_tipi": p["kullanim_tipi"],
            "ornek_istasyon": p["ornek_istasyon"],
            "merkez": harita[b]["merkez"],
            "renk": harita[b]["renk"],
            **op,
            "mevcut_arac": None,
            "eksik_arac": None,
        }
        if mevcut_arac is not None and b in mevcut_arac:
            kayit["mevcut_arac"] = int(mevcut_arac[b])
            kayit["eksik_arac"] = (int(eksik_arac[b]) if eksik_arac is not None and b in eksik_arac
                                   else max(0, op["gerekli_arac"] - int(mevcut_arac[b])))
        bolgeler.append(kayit)

    toplam = sum(tahminler.values())
    toplam_arac = sum(b["gerekli_arac"] for b in bolgeler)
    yogun_saatler = sehir_df.loc[sehir_df["yogun_olasilik"] >= ayarlar.YOGUN_OLASILIK_ESIGI, "saat"].astype(int).tolist()

    yuvarla = lambda x, n=2: round(float(x), n)  # noqa: E731
    for b in bolgeler:
        for k in ("tahmin_kiralama", "tepe_saat_talep", "toplam_km", "toplam_tuketim_yuzde", "gun_sonu_ort_batarya"):
            b[k] = yuvarla(b[k])

    return {
        "tarih": tarih.isoformat(),
        "gun_tipi": takvim["gun_tipi"],
        "takvim": {k: takvim[k] for k in ("is_gunu", "hafta_sonu", "tatil", "arife", "okul_donemi")},
        "hava_kaynagi": hava_kaynagi,
        "varsayimlar": varsayimlar(),
        "sehir": {
            "toplam_tahmin": yuvarla(toplam, 1),
            "toplam_arac": toplam_arac,
            "yogun_saatler": yogun_saatler,
            "saatlik": [
                {
                    "saat": int(r.saat),
                    "tahmin": yuvarla(r.tahmin),
                    "profil_tahmin": yuvarla(profil_dagilimi[int(r.saat)]),
                    "yogun_olasilik": yuvarla(r.yogun_olasilik, 3),
                }
                for r in sehir_df.itertuples(index=False)
            ],
        },
        "bolgeler": bolgeler,
        "uyarilar": uyarilari_olustur(tarih, takvim, toplam, toplam_arac, yogun_saatler, hava_gun, sehir_df, bolgeler, modeller),
    }
