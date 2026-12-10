"""Aşama 2: hava, takvim ve plan motoru."""

import json
import time
from datetime import date

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import ayarlar, hava
from app.main import app, durum
from app.plan import (araliklar, bilgi_mesaji, bolge_operasyonu, gunluk_hava, plan_olustur,
                      zaman_ozellik)

REFERANS = json.loads((ayarlar.VERI_KLASORU / "plan_20261209.json").read_text(encoding="utf-8"))


@pytest.fixture(autouse=True)
def open_meteo_yok(monkeypatch):
    """Testler ağa çıkmasın: Open-Meteo varsayılan olarak ulaşılamaz."""
    def _hata(tarih):
        raise ConnectionError("test: ağ yok")
    monkeypatch.setattr(hava, "open_meteo_saatlik", _hata)
    hava.onbellegi_temizle()
    yield
    hava.onbellegi_temizle()


def _gecmis_gun(veri, tarih: str) -> pd.DataFrame:
    s = veri.sehir_saatlik
    return s[s["zaman"].dt.date == date.fromisoformat(tarih)][["saat", *hava.HAVA_SUTUNLARI]].reset_index(drop=True)


# --- Notebook 5 referansı ile birebir ---------------------------------------------
def test_bolge_operasyonu_referansla_ayni(veri):
    """Model tahmini verildiğinde tüm operasyon sayıları notebook 5 ile aynı çıkmalı."""
    profiller = veri.bolge_profilleri.set_index("bolge")
    sp = veri.bolge_saat_profilleri
    for ref in REFERANS["bolgeler"]:
        b = ref["bolge"]
        saat_payi = sp[(sp["bolge"] == b) & (sp["is_gunu"] == 1)][[str(h) for h in range(24)]].iloc[0].tolist()
        sonuc = bolge_operasyonu(profiller.loc[b].to_dict(), ref["tahmin_kiralama"], 1, saat_payi)
        for alan, deger in sonuc.items():
            assert deger == pytest.approx(ref[alan], abs=1e-6), (b, alan)


def test_bilgi_mesaji_referansla_ayni():
    tahminler = [b["tahmin_kiralama"] for b in REFERANS["bolgeler"]]
    araclar = sum(b["gerekli_arac"] for b in REFERANS["bolgeler"])
    assert round(sum(tahminler), 1) == REFERANS["sehir"]["toplam_tahmin"]
    # Notebook "araç" diyor; uygulama bisiklet filosu olduğu için "bisiklet" der, sayılar aynı
    beklenen = REFERANS["uyarilar"][0]["mesaj"].replace(" araç öneriliyor", " bisiklet öneriliyor")
    assert bilgi_mesaji(date(2026, 12, 9), "iş günü", sum(tahminler), araclar) == beklenen


def test_referans_gunu_tam_plan(veri, modeller):
    """Referans günün havasını bilmiyoruz; benzer kış havasıyla tahminler yakın, araç sayıları aynı olmalı."""
    kis = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=-2, sicaklik_min=-12, ruzgar_kmh=3, nem=73))
    plan = plan_olustur(date(2026, 12, 9), kis, "test", veri, modeller)
    assert plan["gun_tipi"] == REFERANS["gun_tipi"]
    assert plan["sehir"]["toplam_tahmin"] == pytest.approx(REFERANS["sehir"]["toplam_tahmin"], abs=0.1)
    for p, r in zip(plan["bolgeler"], REFERANS["bolgeler"]):
        assert p["tahmin_kiralama"] == pytest.approx(r["tahmin_kiralama"], abs=0.05)
        for alan in ("gerekli_arac", "tepe_saat", "hazir_olma_saati", "beklenen_net_akis", "gun_ici_sarj_degisimi"):
            assert p[alan] == r[alan], (p["bolge"], alan)


# --- Takvim ve hava -------------------------------------------------------------
@pytest.mark.parametrize("tarih, beklenen", [
    ("2026-12-09", {"gun_tipi": "iş günü", "is_gunu": 1, "okul_donemi": 1, "gun": 2}),
    ("2026-12-12", {"gun_tipi": "hafta sonu", "is_gunu": 0, "hafta_sonu": 1}),
    ("2026-10-29", {"gun_tipi": "tatil", "tatil": 1, "is_gunu": 0}),
    ("2026-10-28", {"arife": 1, "is_gunu": 1}),
    ("2026-07-01", {"okul_donemi": 0}),
    ("2026-01-25", {"okul_donemi": 0}),
    ("2026-02-06", {"okul_donemi": 1}),
])
def test_zaman_ozellik(tarih, beklenen):
    oz = zaman_ozellik(date.fromisoformat(tarih))
    assert {k: oz[k] for k in beklenen} == beklenen


def test_takvim_veriyle_ayni(veri):
    g = veri.bolge_gunluk[veri.bolge_gunluk["bolge"] == 0]
    for r in g.itertuples(index=False):
        oz = zaman_ozellik(r.tarih.date())
        assert (oz["gun"], oz["hafta_sonu"], oz["tatil"], oz["is_gunu"], oz["okul_donemi"]) == \
               (r.gun, r.hafta_sonu, r.tatil, r.is_gunu, r.okul_donemi), r.tarih


def test_gunluk_hava_veriyle_ayni(veri):
    g = veri.bolge_gunluk[veri.bolge_gunluk["bolge"] == 0].set_index("tarih")
    for tarih in ["2024-03-14", "2024-11-02", "2025-05-20", "2025-12-30"]:
        gun = gunluk_hava(_gecmis_gun(veri, tarih))
        r = g.loc[tarih]
        assert gun["sicaklik_ort"] == pytest.approx(r.sicaklik_ort)
        assert gun["yagis_toplam"] == pytest.approx(r.yagis_toplam)
        assert gun["ruzgar_ort"] == pytest.approx(r.ruzgar_ort)
        assert gun["gunduz_yagisli_saat"] == r.gunduz_yagisli_saat


def test_senaryodan_saatlik():
    df = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=28, sicaklik_min=16, yagis_baslangic=15, yagis_bitis=17))
    assert len(df) == 24
    assert df["temperature_2m"].max() == pytest.approx(28) and df.loc[15, "temperature_2m"] == pytest.approx(28)
    assert df["temperature_2m"].min() == pytest.approx(16) and df.loc[5, "temperature_2m"] == pytest.approx(16)
    assert df.loc[df["precipitation"] > 0, "saat"].tolist() == [15, 16, 17]


def test_senaryo_dogrulama():
    with pytest.raises(ValueError):
        hava.Senaryo(sicaklik_max=20, yagis_baslangic=15)
    with pytest.raises(ValueError):
        hava.Senaryo(sicaklik_max=20, yagis_baslangic=17, yagis_bitis=15)


def test_open_meteo_yoksa_iklim_yedegi(veri):
    df, kaynak = hava.hava_getir(date(2026, 7, 10), None, veri.sehir_saatlik)
    assert kaynak == hava.KAYNAK_IKLIM
    assert len(df) == 24 and 20 < df["temperature_2m"].max() < 40  # Temmuz


def test_open_meteo_varsa_kullanilir(veri, monkeypatch):
    sahte = _gecmis_gun(veri, "2025-05-20")
    monkeypatch.setattr(hava, "open_meteo_saatlik", lambda t: sahte)
    df, kaynak = hava.hava_getir(date(2026, 5, 20), None, veri.sehir_saatlik)
    assert kaynak == hava.KAYNAK_OPEN_METEO and df.equals(sahte)


def test_senaryo_onceliklidir(veri):
    s = hava.Senaryo(tarih=date(2026, 12, 10), sicaklik_max=24)
    assert hava.hava_getir(date(2026, 12, 10), s, veri.sehir_saatlik)[1] == hava.KAYNAK_SENARYO
    assert hava.hava_getir(date(2026, 12, 11), s, veri.sehir_saatlik)[1] == hava.KAYNAK_IKLIM


def test_araliklar():
    assert araliklar([]) == ""
    assert araliklar([7, 8, 9, 17, 18, 22]) == "07–09, 17–18, 22"


# --- Uç durumlar -------------------------------------------------------------------
@pytest.mark.parametrize("tmax, tmin", [(-2, -14), (46, 30)])
def test_asiri_havada_tahmin_makul(veri, modeller, tmax, tmin):
    df = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=tmax, sicaklik_min=tmin))
    plan = plan_olustur(date(2026, 7, 15), df, "test", veri, modeller)
    for s in plan["sehir"]["saatlik"]:
        assert 0 <= s["tahmin"] <= modeller.sehir_kiralama_max
    for b in plan["bolgeler"]:
        assert 0 <= b["tahmin_kiralama"] <= modeller.bolge_kiralama_max[b["bolge"]]
        assert b["gerekli_arac"] >= 1
    assert any(u["id"] == "HAVA-sehir-aralik" for u in plan["uyarilar"])


def test_uyarilar(veri, modeller):
    yaz = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=27, sicaklik_min=15, yagis_baslangic=15, yagis_bitis=17))
    plan = plan_olustur(date(2026, 6, 3), yaz, "test", veri, modeller, mevcut_arac={0: 0, 1: 1, 2: 9, 3: 1, 4: 5})
    ids = [u["id"] for u in plan["uyarilar"]]
    assert len(ids) == len(set(ids))
    assert "HAVA-sehir-yagis" in ids
    assert plan["sehir"]["yogun_saatler"] and "YOĞUN-sehir" in ids
    eksikler = {b["bolge"]: b["eksik_arac"] for b in plan["bolgeler"]}
    assert eksikler[2] == 0 and eksikler[1] > 0
    takviye = next(u for u in plan["uyarilar"] if u["id"] == "DAĞITIM-1-takviye")
    assert f"{eksikler[1]} bisiklet takviyesi" in takviye["mesaj"]
    assert not any(u["tur"] == "ŞARJ" for u in plan["uyarilar"])  # bisiklet filosu: batarya uyarısı yok


def test_eksik_arac_disaridan_verilir(veri, modeller):
    """Filo, istasyon hedeflerinin bölgedeki toplam açığını verir; plan onu kullanır."""
    yaz = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=27, sicaklik_min=15))
    mevcut = {b: 100 for b in range(5)}
    plan = plan_olustur(date(2026, 6, 3), yaz, "test", veri, modeller, mevcut_arac=mevcut, eksik_arac={0: 0, 1: 3, 2: 0, 3: 0, 4: 0})
    assert {b["bolge"]: b["eksik_arac"] for b in plan["bolgeler"]} == {0: 0, 1: 3, 2: 0, 3: 0, 4: 0}
    assert [u["oncelik"] for u in plan["uyarilar"]] == sorted(u["oncelik"] for u in plan["uyarilar"])


def test_sarj_degisimi_gereken_bolge(veri):
    """Araç sayısı talebe göre ölçeklendiği için değişim ancak uzun yolculuklarda gerekir
    (araç başı ≈4,2 yolculuk; ort. mesafe > ≈7 km). Gerçek bölgelerde bu yüzden hep 0."""
    p = veri.bolge_profilleri.set_index("bolge").loc[2].to_dict()
    assert bolge_operasyonu(p, 300.0, 1, [1 / 24] * 24)["gun_ici_sarj_degisimi"] == 0
    p["ort_mesafe_km"] = 12.0
    op = bolge_operasyonu(p, 4.0, 1, [1 / 24] * 24)  # 1 araç, 48 km
    assert op["gerekli_arac"] == 1 and op["gun_ici_sarj_degisimi"] == 1
    assert ayarlar.SARJ_ESIGI <= op["gun_sonu_ort_batarya"] <= 100


# --- Uç noktalar -------------------------------------------------------------------
@pytest.fixture(scope="module")
def istemci():
    with TestClient(app) as c:
        for _ in range(120):
            if c.get("/saglik").json()["model_yuklendi"]:
                break
            time.sleep(0.5)
        yield c
    durum.senaryo = None


def test_plan_ve_hava_uc_noktalari(istemci):
    h = istemci.get("/hava", params={"tarih": "2026-12-09"}).json()
    assert h["kaynak"] == hava.KAYNAK_IKLIM and len(h["saatlik"]) == 24

    p = istemci.get("/plan", params={"tarih": "2026-12-09"}).json()
    assert p["tarih"] == "2026-12-09" and len(p["bolgeler"]) == 5 and len(p["sehir"]["saatlik"]) == 24
    assert p["uyarilar"][0]["tur"] in {"BİLGİ", "HAVA", "YOĞUN", "DAĞITIM"}

    assert istemci.get("/plan").status_code == 200  # varsayılan: yarın
    assert istemci.get("/plan", params={"tarih": "bozuk"}).status_code == 422


def test_senaryo_uc_noktalari(istemci):
    soguk = istemci.get("/plan", params={"tarih": "2026-12-10"}).json()["sehir"]["toplam_tahmin"]
    r = istemci.post("/hava/senaryo", json={"sicaklik_max": 24, "sicaklik_min": 12, "yagis_baslangic": 15, "yagis_bitis": 17})
    assert r.status_code == 200

    h = istemci.get("/hava", params={"tarih": "2026-12-10"}).json()
    assert h["kaynak"] == hava.KAYNAK_SENARYO and h["ozet"]["yagisli_saatler"] == [15, 16, 17]
    p = istemci.get("/plan", params={"tarih": "2026-12-10"}).json()
    assert p["hava_kaynagi"] == hava.KAYNAK_SENARYO
    assert p["sehir"]["toplam_tahmin"] > soguk  # ılık hava → daha çok talep
    assert any(u["id"] == "HAVA-sehir-yagis" for u in p["uyarilar"])

    assert istemci.post("/hava/senaryo", json={"sicaklik_max": 24, "yagis_baslangic": 15}).status_code == 422
    assert istemci.delete("/hava/senaryo").status_code == 200
    assert istemci.get("/hava", params={"tarih": "2026-12-10"}).json()["kaynak"] == hava.KAYNAK_IKLIM
