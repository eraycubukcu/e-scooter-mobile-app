"""Bisiklet filosu: istasyonlar, yolculuklar, görevler, otomatik mod, kayıt ve uç noktalar."""

import json
import time
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import ayarlar, hava
from app.main import app, durum
from app.plan import plan_olustur
from app.saha import Saha, SahaHatasi, _paylastir

GUN = date(2026, 6, 3)


@pytest.fixture(scope="module")
def plan(veri, modeller):
    yaz = hava.senaryodan_saatlik(hava.Senaryo(sicaklik_max=26, sicaklik_min=14, ruzgar_kmh=8, nem=40))
    return plan_olustur(GUN, yaz, "test", veri, modeller)


@pytest.fixture
def saha(veri, plan):
    return Saha(veri, plan, talep=False)


def _filo_sayimi(s: Saha) -> int:
    istasyonda = sum(len(i.bisikletler) for i in s.istasyonlar.values())
    yolda = sum(1 for b in s.bisikletler.values() if b.durum == "yolculukta")
    kamyonet = sum(len(c.kasa) for c in s.calisanlar.values())
    return istasyonda + yolda + kamyonet + len(s.depo)


# --- Kurulum ----------------------------------------------------------------------------
def test_paylastir_toplami_ve_sinirlari_korur():
    p = _paylastir(10, {"a": 5, "b": 3, "c": 2}, {"a": 4, "b": 10, "c": 10})
    assert sum(p.values()) == 10 and p["a"] == 4
    assert _paylastir(100, {"a": 1, "b": 1}, {"a": 2, "b": 3}) == {"a": 2, "b": 3}


def test_ilk_kurulum(saha, plan):
    assert len(saha.istasyonlar) == 118
    assert len(saha.bisikletler) == ayarlar.FILO_BISIKLET == _filo_sayimi(saha)
    for s in saha.istasyonlar.values():
        assert ayarlar.YUVA_MIN <= s.yuva <= ayarlar.YUVA_MAX
        assert 0 < len(s.bisikletler) < s.yuva
        assert s.hedef <= s.yuva - 1
    # İstasyon hedefleri bölgenin gerekli bisiklet sayısını paylaştırır
    for b in plan["bolgeler"]:
        hedef = sum(s.hedef for s in saha.istasyonlar.values() if s.bolge == b["bolge"])
        assert hedef == b["gerekli_arac"]
    assert sum(1 for b in saha.bisikletler.values() if b.arizali) == ayarlar.BASLANGIC_ARIZALI
    d = saha.durum_json()
    assert d["filo"]["toplam"] == ayarlar.FILO_BISIKLET and len(d["istasyonlar"]) == 118 and len(d["bolgeler"]) == 5


def test_gun_boyu_yolculuk_filoyu_korur(veri, plan):
    s = Saha(veri, plan, tohum=3)
    s.ilerle(16 * 60)  # 06:00 → 22:00
    d = s.durum_json()
    assert d["bugun"]["kiralama"] > 0 and sum(d["bugun"]["saatlik"]) == d["bugun"]["kiralama"]
    assert _filo_sayimi(s) == ayarlar.FILO_BISIKLET
    assert sum(i.bugun_kiralama for i in s.istasyonlar.values()) == d["bugun"]["kiralama"]
    for i in s.istasyonlar.values():
        assert len(i.bisikletler) <= i.yuva
    # Model tahminiyle aynı büyüklükte (06–22 arası günlük talebin büyük kısmı)
    assert 0.4 * plan["sehir"]["toplam_tahmin"] < d["bugun"]["kiralama"] + d["bugun"]["karsilanamayan"] < 1.5 * plan["sehir"]["toplam_tahmin"]


def test_sunum_gun_sonunda_durur(veri, plan):
    s = Saha(veri, plan, baslangic=datetime.combine(GUN, datetime.min.time()).replace(hour=23, minute=50))
    s.ilerle(30)
    assert s.saat.strftime("%H:%M") == "23:59" and s.duraklatildi and s.tarih == GUN
    assert s.olaylar[-1]["baslik"] == "Sunum günü bitti"


def test_gece_yarisi_sayaclar_sifirlanir(veri, plan):
    s = Saha(veri, plan, talep=False, canli=True, baslangic=datetime.combine(GUN, datetime.min.time()).replace(hour=23, minute=50))
    s.saatlik_kiralama[23] = 5
    s.canli_ilerle(s.saat + timedelta(minutes=15))
    assert s.tarih == GUN + timedelta(days=1) and s.gun_degisti and sum(s.saatlik_kiralama) == 0


# --- Görevler ------------------------------------------------------------------------------
def _bekle(s: Saha, gorev_id: int, dakika: int = 240) -> dict:
    for _ in range(dakika):
        s.ilerle(1)
        if s.gorevler[gorev_id].durum == "tamamlandı":
            break
    return s.gorev_json(gorev_id)


def test_takviye_istasyona_bisiklet_birakir(saha):
    ist = min(saha.istasyonlar.values(), key=lambda i: len(i.bisikletler))
    once = len(ist.bisikletler)
    adet = min(2, ist.yuva - once - 1)
    g = saha.gorev_olustur(ist.kod, "TAKVİYE", adet)
    assert g["durum"] == "atandı" and g["calisan_id"] is not None
    c = saha.calisanlar[g["calisan_id"]]
    assert c.rol == "dağıtım"
    son = _bekle(saha, g["id"])
    assert son["durum"] == "tamamlandı" and son["uygulanan"] == adet
    assert len(ist.bisikletler) == once + adet and c.durum == "müsait"
    assert _filo_sayimi(saha) == ayarlar.FILO_BISIKLET
    turler = [o["tur"] for o in saha.olaylar if o["gorev_id"] == g["id"]]
    assert turler == ["GÖREV_ATANDI", "GÖREV_TAMAMLANDI"]


def test_takviye_kamyonet_bossa_depoya_ugrar(saha):
    ist = next(iter(saha.istasyonlar.values()))
    for c in saha.calisanlar.values():   # kamyonetleri depoya boşalt
        for bid in c.kasa:
            saha.bisikletler[bid].durum = "depoda"
        saha.depo.extend(c.kasa)
        c.kasa.clear()
    g = saha.gorev_olustur(ist.kod, "TAKVİYE", 1)
    assert g["depo_ugragi"] and g["asama"] == "Depoya gidiyor"
    assert _bekle(saha, g["id"])["uygulanan"] == 1


def test_toplama_ve_bakim(saha):
    ist = max(saha.istasyonlar.values(), key=lambda i: len(i.bisikletler))
    bid = ist.bisikletler[0]
    saha.bisikletler[bid].arizali = True
    g = saha.gorev_olustur(ist.kod, "BAKIM", 1)
    assert saha.calisanlar[g["calisan_id"]].rol == "bakım"
    assert _bekle(saha, g["id"])["uygulanan"] == 1 and not saha.bisikletler[bid].arizali

    once = len(ist.bisikletler)
    g = saha.gorev_olustur(ist.kod, "TOPLAMA", 2)
    assert _bekle(saha, g["id"])["uygulanan"] == 2 and len(ist.bisikletler) == once - 2
    assert _filo_sayimi(saha) == ayarlar.FILO_BISIKLET


def test_gorev_dogrulama_ve_iptal(saha):
    kod = next(iter(saha.istasyonlar))
    with pytest.raises(SahaHatasi) as h:
        saha.gorev_olustur("KON 0000", "TAKVİYE", 1)
    assert h.value.kod == 404
    with pytest.raises(SahaHatasi):
        saha.gorev_olustur(kod, "TAKVİYE", 1, calisan_id=2)  # Elif bakım ekibinde
    with pytest.raises(SahaHatasi):
        saha.gorev_olustur(kod, "TAKVİYE", ayarlar.KAMYONET_KAPASITE + 1)
    saglam = next(i for i in saha.istasyonlar.values() if not saha._arizali(i))
    with pytest.raises(SahaHatasi) as h:
        saha.gorev_olustur(saglam.kod, "BAKIM", 1)  # arızalı bisiklet yok
    assert h.value.kod == 409
    g = saha.gorev_olustur(kod, "TAKVİYE", 1)
    c = saha.calisanlar[g["calisan_id"]]
    assert saha.gorev_guncelle(g["id"], durum="iptal")["durum"] == "iptal" and c.durum == "müsait"
    with pytest.raises(SahaHatasi):
        saha.gorev_guncelle(g["id"], durum="iptal")


def test_musait_calisan_yoksa_bekler_sonra_atanir(saha):
    kodlar = list(saha.istasyonlar)
    bakimcilar = [c for c in saha.calisanlar.values() if c.rol == "bakım"]
    for i, k in enumerate(kodlar[: len(bakimcilar) + 1]):
        saha.bisikletler[saha.istasyonlar[k].bisikletler[0]].arizali = True
    gorevler = [saha.gorev_olustur(k, "BAKIM", 1) for k in kodlar[: len(bakimcilar) + 1]]
    bekleyen = [g for g in gorevler if g["durum"] == "bekliyor"]
    assert bekleyen
    assert _bekle(saha, bekleyen[-1]["id"], 400)["durum"] == "tamamlandı"


# --- Otomatik mod -----------------------------------------------------------------------------
def test_otomatik_mod_eksikleri_gorur_ve_tekrar_acmaz(saha):
    ist = next(i for i in saha.istasyonlar.values() if i.hedef >= 2)
    for bid in list(ist.bisikletler):        # istasyonu boşalt
        ist.bisikletler.remove(bid)
        saha.bisikletler[bid].durum = "depoda"
        saha.depo.append(bid)
    ihtiyac = saha._ihtiyaclar()
    assert ("TAKVİYE", ist.kod, ist.hedef) in ihtiyac
    saha.otomatik_ayarla(True)
    acik = [g for g in saha.gorevler.values() if g.istasyon == ist.kod and g.tur == "TAKVİYE"]
    assert len(acik) == 1 and acik[0].kaynak == "otomatik"
    assert all((t, k) != ("TAKVİYE", ist.kod) for t, k, _ in saha._ihtiyaclar())
    saha.ilerle(ayarlar.OTOMATIK_ARALIK_DK * 2)
    assert len([g for g in saha.gorevler.values() if g.istasyon == ist.kod and g.tur == "TAKVİYE"]) == 1


# --- Kayıt -----------------------------------------------------------------------------------------
def test_kayit_ve_yukleme(veri, plan):
    s = Saha(veri, plan, tohum=5)
    s.ilerle(180)
    kod = next(iter(s.istasyonlar))
    g = s.gorev_olustur(kod, "TAKVİYE", 1)
    s.ilerle(2)
    k = json.loads(json.dumps(s.kaydet()))
    y = Saha.yukle(veri, plan, k, tohum=5)
    assert y.saat == s.saat and y.durum_json()["filo"] == s.durum_json()["filo"]
    assert y.gorev_json(g["id"]) == s.gorev_json(g["id"])
    assert [i.bisikletler for i in y.istasyonlar.values()] == [i.bisikletler for i in s.istasyonlar.values()]
    y.ilerle(240)  # yüklenen filo çalışmaya devam eder
    assert _filo_sayimi(y) == ayarlar.FILO_BISIKLET
    with pytest.raises(ValueError):
        Saha.yukle(veri, plan, {**k, "surum": 99})


def test_canli_telafi_siniri(veri, plan):
    bas = datetime.combine(GUN, datetime.min.time()).replace(hour=8)
    s = Saha(veri, plan, talep=False, baslangic=bas, canli=True)
    s.canli_ilerle(bas + timedelta(days=3))
    assert s.saat == bas + timedelta(days=3)


# --- Uç noktalar ---------------------------------------------------------------------------------
@pytest.fixture(scope="module")
def istemci():
    if ayarlar.KAYIT_DOSYASI.exists():
        ayarlar.KAYIT_DOSYASI.unlink()
    with TestClient(app) as c:
        for _ in range(240):
            if c.get("/saglik").json()["model_yuklendi"] and durum.saha is not None:
                break
            time.sleep(0.5)
        c.post("/saha", json={"duraklat": True})
        assert c.get("/model/basarim").json()["gun"] == 90
        durum.saha.talep = False
        yield c
    durum.senaryo = None


def test_saha_uc_noktasi(istemci):
    d = istemci.get("/saha").json()
    assert d["canli"] is True and d["filo"]["toplam"] == ayarlar.FILO_BISIKLET and len(d["istasyonlar"]) == 118
    assert ayarlar.KAYIT_DOSYASI.exists()  # ilk kurulumda kaydedildi
    kod = d["istasyonlar"][0]["kod"]
    det = istemci.get(f"/saha/istasyonlar/{kod}").json()
    assert det["kod"] == kod and len(det["bisikletler"]) == det["bisiklet"] + det["arizali"]
    assert set(det["oneri"]) == {"TAKVİYE", "TOPLAMA", "BAKIM"}
    assert istemci.get("/saha/istasyonlar/YOK").status_code == 404


def test_gorev_uc_noktalari(istemci):
    kod = istemci.get("/saha").json()["istasyonlar"][5]["kod"]
    o = istemci.get("/gorevler/oneri", params={"istasyon": kod, "tur": "TAKVİYE"}).json()
    assert o["onerilen_adet"] >= 1 and (o["oneri"] is None or o["oneri"]["calisan_id"])
    r = istemci.post("/gorevler", json={"istasyon": kod, "tur": "TAKVİYE", "adet": 1})
    assert r.status_code == 201 and r.json()["istasyon"] == kod
    gid = r.json()["id"]
    assert any(g["id"] == gid for g in istemci.get("/gorevler", params={"durum": "aktif"}).json())
    assert istemci.patch(f"/gorevler/{gid}", json={"durum": "iptal"}).json()["durum"] == "iptal"
    assert istemci.post("/gorevler", json={"istasyon": kod, "tur": "ŞARJ", "adet": 1}).status_code == 422
    assert istemci.post("/gorevler", json={"istasyon": "YOK", "tur": "TAKVİYE", "adet": 1}).status_code == 404
    olaylar = istemci.get("/olaylar", params={"sonra": 0}).json()
    assert any(o["gorev_id"] == gid and o["tur"] == "GÖREV_İPTAL" for o in olaylar)


def test_plan_bugun_filo_eksiklerini_icerir(istemci):
    s = durum.saha
    p = istemci.get("/plan", params={"tarih": s.tarih.isoformat()}).json()
    ozet = s.bolge_ozeti()
    assert {b["bolge"]: b["mevcut_arac"] for b in p["bolgeler"]} == {b: o["mevcut"] for b, o in ozet.items()}
    assert {b["bolge"]: b["eksik_arac"] for b in p["bolgeler"]} == {b: o["eksik"] for b, o in ozet.items()}


def test_sunum_modu_ve_canliya_donus(istemci):
    canli_saat = istemci.get("/saha").json()["saat"]
    d = istemci.post("/saha", json={"hiz_carpani": 20}).json()
    assert d["canli"] is False and d["hiz_carpani"] == 20
    kayit_saati = json.loads(ayarlar.KAYIT_DOSYASI.read_text(encoding="utf-8"))["saat"][:16]
    d = istemci.post("/saha", json={"sifirla": True, "tarih": "2026-06-03"}).json()
    assert d["saat"] == "2026-06-03T06:00" and d["canli"] is False
    durum.saha.ilerle(30)
    # Sunum modu canlı kaydı değiştirmez
    assert json.loads(ayarlar.KAYIT_DOSYASI.read_text(encoding="utf-8"))["saat"][:16] == kayit_saati
    d = istemci.post("/saha", json={"canli": True}).json()
    assert d["canli"] is True and d["saat"] >= canli_saat[:16]
    assert istemci.post("/saha", json={"canli": True, "hiz_carpani": 5}).status_code == 422
    assert istemci.post("/saha", json={"tarih": "2026-06-01"}).status_code == 422


def test_otomatik_uc_noktasi(istemci):
    assert istemci.post("/otomatik", json={"acik": True}).json()["otomatik"] is True
    assert istemci.post("/otomatik", json={"acik": False}).json()["otomatik"] is False


def test_sunumdan_canliya_donunce_duraklatma_tasinmaz(istemci):
    istemci.post("/saha", json={"hiz_carpani": 5})
    istemci.post("/saha", json={"duraklat": True})
    d = istemci.post("/saha", json={"canli": True}).json()
    assert d["canli"] is True and d["duraklatildi"] is False
