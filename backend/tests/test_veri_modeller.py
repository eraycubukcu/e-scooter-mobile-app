"""Aşama 1: veri okuma, bölge geometrileri, model eğitimi ve uç noktalar."""

import time

import pytest
from fastapi.testclient import TestClient
from shapely.geometry import Point, Polygon

from app.main import app
from app.modeller import BOLGE_OZELLIKLER, SEHIR_OZELLIKLER, YOGUN_OZELLIKLER, saatlik_ozellik
from app.veri import bolge_poligonu


@pytest.fixture(scope="module")
def istemci():
    with TestClient(app) as c:
        yield c


def test_kimlik_sutunlari_tam_sayi(veri):
    assert str(veri.istasyonlar["bolge"].dtype) == "Int64"
    assert str(veri.istasyonlar["profil_kume"].dtype) == "Int64"
    assert veri.bolge_gunluk["bolge"].dtype.kind == "i"


def test_bes_bolge_ve_poligonlar_istasyonlari_kapsiyor(veri):
    assert [b["bolge"] for b in veri.bolgeler] == [0, 1, 2, 3, 4]
    for b in veri.bolgeler:
        poligon = Polygon([(lon, lat) for lat, lon in b["poligon"]])
        assert poligon.is_valid and poligon.area > 0
        ist = veri.istasyonlar[veri.istasyonlar["bolge"] == b["bolge"]]
        assert len(ist) == b["istasyon_sayisi"]
        for lat, lon in zip(ist["enlem"], ist["boylam"]):
            assert poligon.buffer(1e-6).contains(Point(lon, lat))


def test_az_noktali_bolge_yine_poligon_olur():
    assert len(bolge_poligonu([37.9], [32.5])) > 3
    assert len(bolge_poligonu([37.9, 37.91], [32.5, 32.51])) > 3


def test_modeller_egitilir_ve_mantikli_tahmin_verir(veri, modeller):
    saatlik = saatlik_ozellik(veri.sehir_saatlik)
    sehir = modeller.sehir.predict(saatlik[SEHIR_OZELLIKLER])
    yogun = modeller.yogun.predict_proba(saatlik[YOGUN_OZELLIKLER])[:, 1]
    bolge = modeller.bolge.predict(veri.bolge_gunluk[BOLGE_OZELLIKLER])
    # Eğitim verisinde toplamlar gerçek değerlere yakın olmalı
    assert abs(sehir.sum() / saatlik["kiralama"].sum() - 1) < 0.01
    assert abs(bolge.sum() / veri.bolge_gunluk["kiralama"].sum() - 1) < 0.02
    assert 0 <= yogun.min() and yogun.max() <= 1
    assert modeller.egitim_suresi_sn < 60


def test_saglik_bolgeler_istasyonlar(istemci):
    for _ in range(120):  # modeller arka planda eğitiliyor
        yanit = istemci.get("/saglik").json()
        if yanit["model_yuklendi"]:
            break
        time.sleep(0.5)
    assert yanit["model_yuklendi"] and yanit["durum"] == "hazır"
    assert yanit["veri_tarih_araligi"] == {"baslangic": "2024-01-01", "bitis": "2025-12-31"}
    assert yanit["varsayimlar"]["arac_basina_gunluk_yolculuk"] == 5
    assert (yanit["bolge_sayisi"], yanit["istasyon_sayisi"]) == (5, 118)

    bolgeler = istemci.get("/bolgeler").json()
    assert len(bolgeler) == 5
    assert {"bolge", "merkez", "poligon", "kullanim_tipi", "renk"} <= bolgeler[0].keys()

    istasyonlar = istemci.get("/istasyonlar").json()
    assert len(istasyonlar) == 118
    assert istasyonlar[0]["ad"].startswith("KON")
    assert all(i["bolge"] == 3 for i in istemci.get("/istasyonlar", params={"bolge": 3}).json())


def test_gecmis_test_modeli_ortalamadan_iyi(veri):
    from app.modeller import gecmis_test

    b = gecmis_test(veri, gun=90)
    assert b["gun"] == 90 and len(b["gunluk"]) == 30
    assert 0 < b["mae"] < b["ortalama_mae"] and b["iyilesme_yuzde"] > 0
