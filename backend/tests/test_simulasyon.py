"""Aşama 5: saha ekibi simülasyonu ve uç noktaları."""

import time
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import ayarlar, hava
from app.main import app, durum
from app.plan import plan_olustur
from app.simulasyon import SimHatasi, Simulasyon, mesafe_km

TARIH = date(2026, 12, 9)


@pytest.fixture(scope="module")
def plan(veri, modeller):
    kis = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=-2, sicaklik_min=-12, ruzgar_kmh=3, nem=73))
    return plan_olustur(TARIH, kis, "test", veri, modeller)


@pytest.fixture
def sim(veri, plan):
    """Talep kapalı: araç sayısını yalnızca görevler değiştirir."""
    return Simulasyon(veri, plan, talep=False)


def _bitene_kadar(sim, gorev_id, en_fazla=240):
    for _ in range(en_fazla):
        sim.ilerle(1)
        if sim.gorev_json(gorev_id)["durum"] in ("tamamlandı", "iptal"):
            break
    return sim.gorev_json(gorev_id)


def test_mesafe():
    # Konya'da 0.01° enlem ≈ 1.11 km
    assert mesafe_km((37.87, 32.48), (37.88, 32.48)) == pytest.approx(1.112, abs=0.01)


def test_baslangic_durumu(sim, plan):
    d = sim.durum_json()
    assert d["saat"] == f"{TARIH.isoformat()}T{ayarlar.SIM_BASLANGIC_SAATI:02d}:00"
    assert len(sim.calisanlar) == 7
    assert d["calisan_durumlari"] == {"mola": 1, "müsait": 6}
    # Talebi en yüksek iki bölge eksik başlar; hepsi için uyarı olayı üretilir
    eksik = [b for b in d["bolgeler"] if b["eksik_arac"] > 0]
    assert len(eksik) == 2
    uyarilar = [o for o in sim.olaylar if o["tur"] == "UYARI"]
    assert {o["bolge"] for o in uyarilar} >= {b["bolge"] for b in eksik}
    assert {b["bolge"]: b["gerekli_arac"] for b in d["bolgeler"]} == {b["bolge"]: b["gerekli_arac"] for b in plan["bolgeler"]}


def test_ayni_tohum_ayni_baslangic(veri, plan):
    a, b = Simulasyon(veri, plan), Simulasyon(veri, plan)
    assert a.durum_json()["bolgeler"] == b.durum_json()["bolgeler"]
    assert [c["konum"] for c in a.calisanlar_json()] == [c["konum"] for c in b.calisanlar_json()]


def test_takviye_gorevi_tamamlanir_ve_arac_artar(sim):
    bolge = next(b for b in sim.durum_json()["bolgeler"] if b["eksik_arac"] > 0)
    once = bolge["mevcut_arac"]
    g = sim.gorev_olustur(bolge["bolge"], "TAKVİYE", 2)
    assert g["durum"] == "atandı" and g["calisan_id"] is not None
    c = sim.calisan_json(g["calisan_id"])
    assert c["rol"] == "dağıtım" and c["durum"] == "yolda" and c["aktif_gorev_id"] == g["id"]

    # Çalışan en yakın müsait dağıtımcı olmalı
    merkez = sim.bolgeler[bolge["bolge"]].merkez
    adaylar = [x for x in sim.calisanlar.values() if x.rol == "dağıtım" and x.id != c["id"] and x.durum == "müsait"]
    assert all(mesafe_km(x.konum, merkez) >= g["kalan_km"] - 1e-6 or g["depo_ugragi"] for x in adaylar)

    sim.ilerle(1)
    assert sim.gorev_json(g["id"])["durum"] == "yolda"
    son = _bitene_kadar(sim, g["id"])
    assert son["durum"] == "tamamlandı" and son["uygulanan"] == 2 and son["ilerleme"] == 1
    assert sim.durum_json()["bolgeler"][bolge["bolge"]]["mevcut_arac"] == once + 2
    assert sim.calisan_json(g["calisan_id"])["durum"] == "müsait"
    turler = [o["tur"] for o in sim.olaylar_json() if o["gorev_id"] == g["id"]]
    assert turler == ["GÖREV_ATANDI", "GÖREV_TAMAMLANDI"]
    bildirimler = sim.bildirimler_json(g["calisan_id"])
    assert bildirimler[0]["baslik"] == "Görev tamamlandı" and bildirimler[1]["baslik"].startswith("Yeni görev")
    assert bildirimler[-1]["baslik"] == "Günün planı"


def test_cok_arac_icin_once_depoya_gider(sim):
    g = sim.gorev_olustur(0, "TAKVİYE", 8)  # kamyonetler 5 araçla başlar
    assert g["depo_ugragi"] and sim.gorevler[g["id"]].asama == "Depoya gidiyor"
    asamalar = set()
    for _ in range(300):
        sim.ilerle(1)
        asamalar.add(sim.gorevler[g["id"]].asama)
        if sim.gorevler[g["id"]].durum == "tamamlandı":
            break
    assert {"Depoya gidiyor", "Depoda yükleniyor", "Bölgeye gidiyor", "Bölgede çalışıyor"} <= asamalar
    assert sim.gorev_json(g["id"])["uygulanan"] == 8


def test_sarj_gorevi_bataryayi_artirir(sim):
    b = min(sim.bolgeler.values(), key=lambda d: d.batarya)
    once = b.batarya
    g = sim.gorev_olustur(b.bolge, "ŞARJ", 3)
    assert sim.calisanlar[g["calisan_id"]].rol == "şarj"
    assert _bitene_kadar(sim, g["id"])["durum"] == "tamamlandı"
    assert b.batarya > once


def test_toplama_araci_azaltir(sim):
    b = max(sim.bolgeler.values(), key=lambda d: d.arac)
    once = b.mevcut
    g = sim.gorev_olustur(b.bolge, "TOPLAMA", 1)
    assert _bitene_kadar(sim, g["id"])["durum"] == "tamamlandı"
    assert b.mevcut == once - 1


def test_musait_calisan_yoksa_bekler_sonra_atanir(sim):
    # Müsait şarj ekibinden bir fazla görev: sonuncusu bekler
    musait = sum(1 for c in sim.calisanlar.values() if c.rol == "şarj" and c.durum == "müsait")
    ids = [sim.gorev_olustur(b % 5, "ŞARJ", 1)["id"] for b in range(musait + 1)]
    durumlar = [sim.gorev_json(i)["durum"] for i in ids]
    assert durumlar.count("atandı") == musait and durumlar[-1] == "bekliyor"
    bekleyen = ids[durumlar.index("bekliyor")]
    assert sim.gorev_json(bekleyen)["calisan_id"] is None
    assert any(o["tur"] == "UYARI" and o["gorev_id"] == bekleyen for o in sim.olaylar)
    # Mola biter ya da biri boşalır → bekleyen görev atanır ve tamamlanır
    assert _bitene_kadar(sim, bekleyen, 400)["durum"] == "tamamlandı"


def test_iptal_calisani_serbest_birakir(sim):
    g = sim.gorev_olustur(1, "TAKVİYE", 1)
    sim.ilerle(2)
    iptal = sim.gorev_guncelle(g["id"], durum="iptal")
    assert iptal["durum"] == "iptal"
    assert sim.calisan_json(g["calisan_id"])["durum"] == "müsait"
    assert sim.olaylar[-1]["tur"] == "GÖREV_İPTAL"
    with pytest.raises(SimHatasi) as h:
        sim.gorev_guncelle(g["id"], durum="iptal")
    assert h.value.kod == 409


def test_devretme(sim):
    g = sim.gorev_olustur(1, "TAKVİYE", 1)
    eski = g["calisan_id"]
    yeni = next(c.id for c in sim.calisanlar.values() if c.rol == "dağıtım" and c.durum == "müsait")
    d = sim.gorev_guncelle(g["id"], calisan_id=yeni)
    assert d["calisan_id"] == yeni and sim.calisan_json(eski)["durum"] == "müsait"
    assert sim.bildirimler_json(eski)[0]["baslik"] == "Görev devredildi"


@pytest.mark.parametrize("args, kod", [
    ((99, "TAKVİYE", 1), 404),
    ((1, "TAKVİYE", 11), 422),
    ((1, "ŞARJ", 16), 422),
    ((1, "ŞARJ", 1, 1), 400),       # 1 numara dağıtımcı
    ((1, "TAKVİYE", 1, 99), 404),
])
def test_gorev_dogrulama(sim, args, kod):
    with pytest.raises(SimHatasi) as h:
        sim.gorev_olustur(*args)
    assert h.value.kod == kod


def test_mesgul_calisana_gorev_verilmez(sim):
    g = sim.gorev_olustur(1, "TAKVİYE", 1)
    with pytest.raises(SimHatasi) as h:
        sim.gorev_olustur(2, "TAKVİYE", 1, g["calisan_id"])
    assert h.value.kod == 409


def test_olaylar_sonra_filtresi(sim):
    son = sim.son_olay_id
    sim.gorev_olustur(1, "TAKVİYE", 1)
    yeni = sim.olaylar_json(son)
    assert yeni and all(o["id"] > son for o in yeni)
    assert sim.olaylar_json(sim.son_olay_id) == []


def test_talep_araclari_ve_bataryayi_azaltir(veri, plan):
    sim = Simulasyon(veri, plan, talep=True)
    once = {b: (d.arac, d.batarya) for b, d in sim.bolgeler.items()}
    sim.ilerle(12 * 60)  # 06:00 → 18:00
    assert sim.durum_json()["saat_metni"] == "18:00"
    assert all(d.batarya < once[b][1] for b, d in sim.bolgeler.items() if once[b][0] > 0)
    # net akışı negatif olan bölge araç kaybeder
    b = min(sim.bolgeler.values(), key=lambda d: d.net_akis_orani)
    assert b.arac < once[b.bolge][0]


def test_gun_degisimi(sim):
    sim.ilerle(18 * 60 + 1)  # 06:00 → ertesi gün 00:01
    assert sim.gun_degisti and sim.tarih == date(2026, 12, 10)


def test_hiz_ve_kesirli_ilerleme(sim):
    sim.ayarla(hiz=0.5)
    sim.ilerle(0.5)
    assert sim.durum_json()["saat_metni"] == "06:00"
    sim.ilerle(0.5)
    assert sim.durum_json()["saat_metni"] == "06:01"
    with pytest.raises(SimHatasi):
        sim.ayarla(hiz=1000)


# --- Uç noktalar ----------------------------------------------------------------------
@pytest.fixture(scope="module")
def istemci():
    with TestClient(app) as c:
        for _ in range(240):
            if c.get("/simulasyon").status_code == 200:
                break
            time.sleep(0.5)
        c.post("/simulasyon", json={"duraklat": True})
        yield c


def test_uc_noktalar_gorev_akisi(istemci):
    s = istemci.get("/simulasyon").json()
    assert s["duraklatildi"] and len(s["bolgeler"]) == 5

    cs = istemci.get("/calisanlar").json()
    assert len(cs) == 7 and {"id", "ad", "rol", "konum", "durum"} <= cs[0].keys()

    oneri = istemci.get("/gorevler/oneri", params={"bolge": 3, "tur": "TAKVİYE"}).json()["oneri"]
    r = istemci.post("/gorevler", json={"bolge": 3, "tur": "TAKVİYE", "adet": 2})
    assert r.status_code == 201, r.text
    g = r.json()
    assert g["calisan_id"] == oneri["calisan_id"]
    assert [x["id"] for x in istemci.get("/gorevler", params={"durum": "aktif"}).json()] == [g["id"]]
    assert istemci.get("/gorevler", params={"durum": "tamamlanan"}).json() == []

    # Swagger'daki gibi: zamanı ileri sar → çalışan hareket eder, görev tamamlanır
    konum0 = istemci.get(f"/calisanlar/{g['calisan_id']}").json()["konum"]
    durum.sim.ilerle(3)
    assert istemci.get(f"/calisanlar/{g['calisan_id']}").json()["konum"] != konum0
    for _ in range(200):
        durum.sim.ilerle(1)
        if istemci.get(f"/gorevler/{g['id']}").json()["durum"] == "tamamlandı":
            break
    assert istemci.get(f"/gorevler/{g['id']}").json()["durum"] == "tamamlandı"
    bildirim = istemci.get(f"/calisanlar/{g['calisan_id']}/bildirimler").json()
    assert bildirim[0]["baslik"] == "Görev tamamlandı"

    son = istemci.get("/olaylar").json()[-1]
    assert son["tur"] == "GÖREV_TAMAMLANDI" and istemci.get("/olaylar", params={"sonra": son["id"]}).json() == []


def test_uc_noktalar_hatalar(istemci):
    assert istemci.post("/gorevler", json={"bolge": 3, "tur": "YIKAMA", "adet": 2}).status_code == 422
    assert istemci.post("/gorevler", json={"bolge": 42, "tur": "TAKVİYE", "adet": 2}).status_code == 404
    assert istemci.get("/gorevler/999").status_code == 404
    assert istemci.get("/gorevler", params={"durum": "uçuyor"}).status_code == 422
    assert istemci.patch("/gorevler/999", json={"durum": "iptal"}).status_code == 404
    assert istemci.post("/simulasyon", json={"hiz_carpani": 500}).status_code == 422


def test_plan_simulasyon_araclarini_icerir(istemci):
    s = istemci.get("/simulasyon").json()
    p = istemci.get("/plan", params={"tarih": s["tarih"]}).json()
    assert all(b["mevcut_arac"] is not None for b in p["bolgeler"])
    assert {b["bolge"]: b["mevcut_arac"] for b in p["bolgeler"]} == {b["bolge"]: b["mevcut_arac"] for b in s["bolgeler"]}
    baska = istemci.get("/plan", params={"tarih": "2026-06-01"}).json()
    assert all(b["mevcut_arac"] is None for b in baska["bolgeler"])


def test_hiz_ve_sifirlama(istemci):
    once = istemci.get("/simulasyon").json()
    s = istemci.post("/simulasyon", json={"hiz_carpani": 20}).json()
    assert s["hiz_carpani"] == 20
    s = istemci.post("/simulasyon", json={"sifirla": True}).json()
    assert s["hiz_carpani"] == 20 and s["duraklatildi"] and s["gorev_durumlari"] == {}
    assert s["saat_metni"] == f"{ayarlar.SIM_BASLANGIC_SAATI:02d}:00"
    assert s["son_olay_id"] > once["son_olay_id"]  # olay numaraları sıfırlanmaz


# --- Aşama 8: otomatik mod ---------------------------------------------------------------
def _acik_gorevler(sim):
    return [g for g in sim.gorevler.values() if g.durum not in ("tamamlandı", "iptal")]


def test_otomatik_ihtiyaclari_gorevlere_cevirir(sim):
    # Başlangıçta iki bölgede araç eksik; bir bölgenin bataryası sınırın altına çekilir
    dusuk = next(d for d in sim.bolgeler.values() if not d.eksik and d.mevcut)
    dusuk.batarya = ayarlar.SARJ_ESIGI
    ihtiyac = sim._ihtiyaclar()
    assert sum(tur == "TAKVİYE" for tur, _, _ in ihtiyac) == 2
    assert ("ŞARJ", dusuk.bolge, min(dusuk.mevcut, ayarlar.SARJ_KAPASITE)) in ihtiyac

    sim.otomatik_ayarla(True)
    gorevler = _acik_gorevler(sim)
    assert len(gorevler) == len(ihtiyac)
    assert all(g.kaynak == "otomatik" for g in gorevler)
    # Her eksik bölgeye eksik kadar takviye
    for g in gorevler:
        d = sim.bolgeler[g.bolge]
        if g.tur == "TAKVİYE":
            assert g.adet == min(d.eksik, ayarlar.KAMYONET_KAPASITE)


def test_otomatik_ayni_bolge_ve_tur_icin_ikinci_gorev_uretmez(sim):
    sim.otomatik_ayarla(True)
    ilk = len(sim.gorevler)
    for _ in range(3):
        sim._otomatik_adim()
    sim.ilerle(ayarlar.OTOMATIK_ARALIK_DK * 2)
    anahtarlar = [(g.bolge, g.tur) for g in _acik_gorevler(sim)]
    assert len(anahtarlar) == len(set(anahtarlar))
    assert len(sim.gorevler) == ilk


def test_otomatik_manuel_gorev_varsa_tekrar_acmaz(sim):
    tur, bolge, adet = sim._ihtiyaclar()[0]
    sim.gorev_olustur(bolge, tur, adet)
    assert (tur, bolge) not in {(t, b) for t, b, _ in sim._ihtiyaclar()}


def test_otomatik_en_yakin_musait_calisana_atar(sim):
    tur, bolge, adet = sim._ihtiyaclar()[0]
    beklenen = sim._musait_adaylar(tur, bolge)[0][1].id
    sim.otomatik_ayarla(True)
    g = next(g for g in sim.gorevler.values() if g.bolge == bolge and g.tur == tur)
    assert g.calisan_id == beklenen


def test_otomatik_gorevleri_tamamlar_ve_eksigi_kapatir(sim):
    eksikler = [d.bolge for d in sim.bolgeler.values() if d.eksik]
    assert eksikler
    sim.otomatik_ayarla(True)
    sim.ilerle(240)
    assert all(sim.bolgeler[b].eksik == 0 for b in eksikler)
    assert any(g.durum == "tamamlandı" and g.kaynak == "otomatik" for g in sim.gorevler.values())


def test_otomatik_kapaliyken_gorev_acmaz(sim):
    sim.ilerle(60)
    assert not any(g.kaynak == "otomatik" for g in sim.gorevler.values())
    sim.otomatik_ayarla(True)
    sim.otomatik_ayarla(False)
    n = len(sim.gorevler)
    for g in list(_acik_gorevler(sim)):
        sim.gorev_guncelle(g.id, durum="iptal")
    sim.ilerle(30)
    assert len(sim.gorevler) == n
    assert [o["baslik"] for o in sim.olaylar if o["tur"] == "SİMÜLASYON"][-2:] == ["Otomatik mod açıldı", "Otomatik mod kapandı"]


def test_otomatik_uc_noktasi(istemci):
    istemci.post("/simulasyon", json={"sifirla": True, "duraklat": True})
    r = istemci.post("/otomatik", json={"acik": True})
    assert r.status_code == 200 and r.json()["otomatik"] is True
    gorevler = istemci.get("/gorevler", params={"durum": "aktif,bekleyen"}).json()
    assert gorevler and all(g["kaynak"] == "otomatik" for g in gorevler)
    # Sıfırlamada otomatik mod korunur
    assert istemci.post("/simulasyon", json={"sifirla": True}).json()["otomatik"] is True
    assert istemci.post("/otomatik", json={"acik": False}).json()["otomatik"] is False
    assert istemci.post("/otomatik", json={}).status_code == 422


# --- Canlı mod: saha saati gerçek saate bağlı --------------------------------------------
def test_canli_ilerle_gercek_saate_yetisir(veri, plan):
    from datetime import datetime, timedelta
    bas = datetime.combine(TARIH, datetime.min.time()).replace(hour=14, minute=7)
    sim = Simulasyon(veri, plan, talep=False, baslangic=bas, canli=True)
    assert sim.durum_json()["saat_metni"] == "14:07" and sim.durum_json()["canli"] is True
    sim.canli_ilerle(bas + timedelta(minutes=5, seconds=40))
    assert sim.saat == bas + timedelta(minutes=5)
    sim.canli_ilerle(bas)  # geri gitmez
    assert sim.saat == bas + timedelta(minutes=5)
    # Uzun kesintide en fazla bir gün telafi edilir
    sim.canli_ilerle(bas + timedelta(days=3))
    assert sim.saat == bas + timedelta(days=3)


def test_hiz_secmek_sunum_moduna_gecirir(veri, plan):
    sim = Simulasyon(veri, plan, talep=False, canli=True)
    sim.ayarla(hiz=20)
    assert sim.canli is False and sim.hiz == 20


def test_canli_ve_sunum_modu_uc_noktasi(istemci):
    from app.plan import simdi
    s = istemci.post("/simulasyon", json={"canli": True, "duraklat": True}).json()
    an = simdi()
    assert s["canli"] is True and s["tarih"] == an.date().isoformat()
    assert abs((an - __import__("datetime").datetime.fromisoformat(s["saat"])).total_seconds()) <= 120

    s = istemci.post("/simulasyon", json={"hiz_carpani": 5}).json()
    assert s["canli"] is False and s["hiz_carpani"] == 5
    s = istemci.post("/simulasyon", json={"sifirla": True, "tarih": "2026-12-10"}).json()
    assert s["canli"] is False and s["tarih"] == "2026-12-10" and s["saat_metni"] == "06:00"

    assert istemci.post("/simulasyon", json={"canli": True, "hiz_carpani": 5}).status_code == 422
    s = istemci.post("/simulasyon", json={"canli": True}).json()
    assert s["canli"] is True and s["tarih"] == simdi().date().isoformat()
    assert istemci.post("/simulasyon", json={"sifirla": True, "tarih": "2026-12-10"}).status_code == 422
