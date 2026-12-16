"""Haftalık simülasyon: filo dağıtımı, hava özellikleri ve POST /simulasyon/haftalik."""

import random
import time
from datetime import date, timedelta

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import ayarlar, hava
from app.haftalik import durum_etiketi, filo_dagit, gerekli_arac, gunduz_baskin_kod, haftalik_simulasyon
from app.hava import open_meteo_haftalik as GERCEK_OPEN_METEO_HAFTALIK  # conftest ağı kapatmadan önce
from app.main import app
from app.plan import bugun


# --- Filo dağıtımı --------------------------------------------------------------------
def _dagitimi_dogrula(gerekli: dict[int, int], filo: int) -> dict[int, int]:
    atanan = filo_dagit(gerekli, filo)
    toplam = sum(gerekli.values())
    assert set(atanan) == set(gerekli)
    assert sum(atanan.values()) == min(filo, toplam)
    for b in gerekli:
        assert 0 <= atanan[b] <= gerekli[b]
        assert max(0, gerekli[b] - atanan[b]) == gerekli[b] - atanan[b]  # eksik hiçbir zaman negatif değil
    ihtiyacli = [b for b, g in gerekli.items() if g > 0]
    if filo >= len(ihtiyacli):
        assert all(atanan[b] >= 1 for b in ihtiyacli), (gerekli, filo, atanan)
    return atanan


def test_filo_dagitimi_rastgele():
    r = random.Random(42)
    for _ in range(2000):
        gerekli = {b: r.choice([0, 0, 1, 2, 3, 5, 8, 13, 20, 40]) for b in range(r.randint(1, 6))}
        filo = r.randint(1, sum(gerekli.values()) + 10)
        _dagitimi_dogrula(gerekli, filo)


def test_filo_yeterliyse_herkes_ihtiyacini_alir():
    assert _dagitimi_dogrula({0: 3, 1: 5, 2: 0}, 20) == {0: 3, 1: 5, 2: 0}


def test_filo_yetersizse_orantili_ve_en_buyuk_kalan():
    # 10 araç, ihtiyaç 20: önce her bölgeye 1, kalan 7 araç (ihtiyaç − 1) ile orantılı
    atanan = _dagitimi_dogrula({0: 2, 1: 6, 2: 12}, 10)
    assert atanan == {0: 1, 1: 3, 2: 6}


def test_filo_bolge_sayisindan_azsa_en_cok_ihtiyaci_olan_alir():
    assert _dagitimi_dogrula({0: 2, 1: 9, 2: 4, 3: 0}, 2) == {0: 0, 1: 1, 2: 1, 3: 0}


def test_gerekli_arac_ve_durum():
    assert gerekli_arac(0, 1.2, 5) == 0
    assert gerekli_arac(12.5, 1.2, 5) == 3  # 3.0000000000000004 → 3, 4 değil
    assert gerekli_arac(18.4, 1.2, 5) == 5
    assert durum_etiketi(19, 40) == "yeterli"
    assert durum_etiketi(20, 18) == "sinirda"   # %90
    assert durum_etiketi(20, 17) == "yetersiz"  # %85


# --- Simülasyon ------------------------------------------------------------------------
def _iklim_haftasi(veri, bas: date, gun: int = 7):
    return hava.haftalik_hava_getir(bas, gun, bas, veri.sehir_saatlik)  # ağ yok → yedek senaryo


def test_open_meteo_yoksa_senaryoyla_yedi_gun(veri):
    bas = date(2026, 12, 17)
    gunler, kaynak = _iklim_haftasi(veri, bas)
    assert kaynak == "senaryo"
    assert list(gunler) == [bas + timedelta(days=i) for i in range(7)]
    assert all(len(df) == 24 for df in gunler.values())


def test_filo_buyukse_depoda_kalan_dogru(veri, modeller):
    gunler, kaynak = _iklim_haftasi(veri, date(2026, 6, 10))
    s = haftalik_simulasyon(gunler, kaynak, 1000, 1.2, 5, veri, modeller)
    assert len(s["gunler"]) == 7
    for g in s["gunler"]:
        assert g["durum"] == "yeterli" and g["karsilanan_yuzde"] == 100
        assert g["atanan_arac"] == g["gerekli_arac"]
        assert g["depoda_kalan"] == 1000 - g["gerekli_arac"]
        for b in g["bolgeler"]:
            assert b["atanan_arac"] == b["gerekli_arac"] and b["eksik_arac"] == 0
    assert s["hafta"]["onerilen_min_filo"] == max(g["gerekli_arac"] for g in s["gunler"])
    assert s["hafta"]["yetersiz_gun"] == 0


def test_filo_kucukse_eksik_ve_karsilanan(veri, modeller):
    gunler, kaynak = _iklim_haftasi(veri, date(2026, 6, 10))
    s = haftalik_simulasyon(gunler, kaynak, 3, 1.2, 5, veri, modeller)
    for g in s["gunler"]:
        assert g["atanan_arac"] == min(3, g["gerekli_arac"]) and g["depoda_kalan"] == 3 - g["atanan_arac"]
        for b in g["bolgeler"]:
            assert b["eksik_arac"] == b["gerekli_arac"] - b["atanan_arac"] >= 0
            assert b["kapasite"] == b["atanan_arac"] * 5
            assert b["karsilanan_kiralama"] == pytest.approx(min(b["tahmin_kiralama"], b["kapasite"]), abs=0.05)
    assert s["hafta"]["yetersiz_gun"] == sum(g["durum"] == "yetersiz" for g in s["gunler"]) > 0


# --- Open-Meteo yanıtı → eğitimdeki günlük özellikler -------------------------------------------
def _yagisli_hafta(veri) -> date:
    """Gündüz yağışlı saati olan günleri içeren ilk 7 günlük pencere."""
    g = veri.bolge_gunluk[veri.bolge_gunluk["bolge"] == 0].set_index("tarih")["gunduz_yagisli_saat"]
    for i in range(len(g) - 7):
        if (g.iloc[i:i + 7] > 0).sum() >= 3:
            return g.index[i].date()
    raise AssertionError("yağışlı hafta bulunamadı")


def test_gunluk_hava_ozellikleri_egitimle_ayni(veri, modeller, monkeypatch):
    """Geçmiş bir haftanın saatlik havası Open-Meteo yanıtı gibi verilir; günlük özellikler veriyle aynı olmalı."""
    bas = _yagisli_hafta(veri)
    s = veri.sehir_saatlik
    hafta = s[(s["zaman"].dt.date >= bas) & (s["zaman"].dt.date < bas + timedelta(days=7))]
    yanit = {"hourly": {"time": hafta["zaman"].dt.strftime("%Y-%m-%dT%H:%M").tolist(),
                        **{k: hafta[k].tolist() for k in hava.HAVA_SUTUNLARI}}}

    class Yanit:
        def raise_for_status(self):
            pass

        def json(self):
            return yanit

    istekler = []
    monkeypatch.setattr(hava, "open_meteo_haftalik", GERCEK_OPEN_METEO_HAFTALIK)
    monkeypatch.setattr(hava.requests, "get", lambda url, params, timeout: istekler.append(params) or Yanit())
    hava.onbellegi_temizle()

    gunler, kaynak = hava.haftalik_hava_getir(bas, 7, bas, veri.sehir_saatlik)
    hava.haftalik_hava_getir(bas, 7, bas, veri.sehir_saatlik)  # 30 dk önbellek: ikinci istek ağa çıkmaz
    assert kaynak == "Open-Meteo" and len(istekler) == 1 and istekler[0]["forecast_days"] == 7
    assert "weather_code" in istekler[0]["hourly"]

    sonuc = haftalik_simulasyon(gunler, kaynak, 40, 1.2, 5, veri, modeller)
    egitim = veri.bolge_gunluk[veri.bolge_gunluk["bolge"] == 0].set_index("tarih")
    for g in sonuc["gunler"]:
        r = egitim.loc[pd.Timestamp(g["tarih"])]
        assert g["hava"]["gunduz_yagisli_saat"] == r.gunduz_yagisli_saat
        assert g["hava"]["sicaklik_max"] == pytest.approx(r.sicaklik_max, abs=0.05)
        assert g["hava"]["yagis_mm"] == pytest.approx(r.yagis_toplam, abs=0.05)
        assert g["hava"]["ruzgar_ort"] == pytest.approx(r.ruzgar_ort, abs=0.05)
        assert g["hava"]["kar_cm"] == pytest.approx(r.kar_toplam, abs=0.05)
    assert any(g["hava"]["gunduz_yagisli_saat"] > 0 for g in sonuc["gunler"])
    hava.onbellegi_temizle()


def test_gunduz_baskin_kod_esitlikte_belirgin_hava():
    df = pd.DataFrame({"saat": range(24), "weather_code": [0] * 8 + [61] * 6 + [3] * 6 + [0] * 4})
    assert gunduz_baskin_kod(df) == 61  # 08–20: 61 ×6, 3 ×6, 0 ×1 → eşitlikte belirgin hava (yağmur)


# --- Uç nokta ------------------------------------------------------------------------------
@pytest.fixture(scope="module")
def istemci():
    with TestClient(app) as c:
        for _ in range(120):
            if c.get("/saglik").json()["model_yuklendi"]:
                break
            time.sleep(0.5)
        yield c


def test_uc_nokta_varsayilanlar_ve_yedek_hava(istemci):
    d = istemci.post("/simulasyon/haftalik", json={"filo": 40}).json()
    yarin = bugun() + timedelta(days=1)
    assert d["filo"] == 40 and d["hava_kaynagi"] == "senaryo"
    assert d["varsayimlar"] == {"guvenlik_payi": ayarlar.GUVENLIK_PAYI,
                                "arac_basina_gunluk_yolculuk": ayarlar.ARAC_BASINA_GUNLUK_YOLCULUK}
    assert [g["tarih"] for g in d["gunler"]] == [(yarin + timedelta(days=i)).isoformat() for i in range(7)]
    g = d["gunler"][0]
    assert {"gun_adi", "gun_tipi", "hava", "durum", "yogun_saatler", "bolgeler"} <= set(g)
    assert len(g["bolgeler"]) == 5 and g["hava"]["ozet"]


def test_uc_nokta_dogrulama(istemci):
    assert istemci.post("/simulasyon/haftalik", json={"filo": 0}).status_code == 422
    assert istemci.post("/simulasyon/haftalik", json={"filo": 1001}).status_code == 422
    assert istemci.post("/simulasyon/haftalik", json={}).status_code == 422
    d = istemci.post("/simulasyon/haftalik", json={"filo": 10, "baslangic": "2026-12-20", "gun_sayisi": 3,
                                                  "guvenlik_payi": 1.0, "arac_basina_gunluk_yolculuk": 4}).json()
    assert [g["tarih"] for g in d["gunler"]] == ["2026-12-20", "2026-12-21", "2026-12-22"]
    assert d["varsayimlar"] == {"guvenlik_payi": 1.0, "arac_basina_gunluk_yolculuk": 4}
