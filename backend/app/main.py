"""FastAPI uygulaması ve uç noktalar."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time as time_mod
from contextlib import asynccontextmanager

from datetime import date, datetime, time, timedelta

from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from . import ayarlar
from . import hava as hava_modul
from .haftalik import haftalik_simulasyon
from .hava import Senaryo
from .modeller import gecmis_test, Modeller, modelleri_egit
from .plan import bugun, plan_olustur, simdi, varsayimlar
from .saha import Saha, SahaHatasi
from .veri import Veri, istasyon_listesi, veri_yukle

log = logging.getLogger("uvicorn.error")


class Durum:
    veri: Veri | None = None
    modeller: Modeller | None = None
    model_hatasi: str | None = None
    senaryo: Senaryo | None = None
    saha: Saha | None = None
    basarim: dict | None = None  # geriye dönük test (modeller.gecmis_test)


durum = Durum()


def _tarih(tarih: date | None) -> date:
    """Varsayılan: yarın (Türkiye saatiyle)."""
    return tarih or bugun() + timedelta(days=1)


def _plan_hesapla(t: date, mevcut_arac: dict[int, int] | None = None, eksik_arac: dict[int, int] | None = None) -> dict:
    saatlik, kaynak = hava_modul.hava_getir(t, durum.senaryo, durum.veri.sehir_saatlik)
    return plan_olustur(t, saatlik, kaynak, durum.veri, durum.modeller, mevcut_arac, eksik_arac)


def _kayit_oku() -> dict | None:
    dosya = ayarlar.KAYIT_DOSYASI
    if not dosya.exists():
        return None
    try:
        return json.loads(dosya.read_text(encoding="utf-8"))
    except Exception:
        log.exception("Filo kaydı okunamadı: %s", dosya)
        return None


def _kaydet(saha: Saha | None) -> None:
    """Canlı filonun durumunu diske yazar (sunum modu kaydedilmez: canlı filo korunur)."""
    if saha is None or not saha.canli:
        return
    dosya = ayarlar.KAYIT_DOSYASI
    dosya.parent.mkdir(parents=True, exist_ok=True)
    gecici = dosya.with_suffix(".tmp")
    gecici.write_text(json.dumps(saha.kaydet(), ensure_ascii=False), encoding="utf-8")
    os.replace(gecici, dosya)


def _saha_kur(t: date | None = None, onceki: Saha | None = None, canli: bool | None = None,
              kayit: dict | None = None) -> Saha:
    """Canlı (varsayılan): kayıt varsa kaldığı yerden yüklenir (döngü gerçek saate yetiştirir), yoksa
    şu andan yeni filo kurulur. Sunum modu: verilen gün (varsayılan bugün) 06:00'dan hızlı akar.
    Olay numaraları her kurulumda artmaya devam eder ki uygulamanın yoklaması olay kaçırmasın."""
    if canli is None:
        canli = onceki.canli if onceki else True
    ortak = dict(hiz=onceki.hiz if onceki else ayarlar.SUNUM_VARSAYILAN_HIZ,
                 olay_baslangic_id=onceki.son_olay_id if onceki else 0)
    if canli and kayit is not None:
        gun = datetime.fromisoformat(kayit["saat"]).date()
        return Saha.yukle(durum.veri, _plan_hesapla(gun), kayit, canli=True, **ortak)
    if canli:
        # Yeni filo gece yarısından kurulur ve modelin talebiyle şu ana kadar işletilir:
        # açıldığında günün kiralamaları, boşalan/dolan istasyonlar ve arızalar hazır olur.
        an = simdi()
        saha = Saha(durum.veri, _plan_hesapla(an.date()), baslangic=datetime.combine(an.date(), time()), canli=True, **ortak)
        saha.canli_ilerle(an)
        return saha
    return Saha(durum.veri, _plan_hesapla(t or bugun()), canli=False, **ortak)


def _canli_saha(onceki: Saha | None = None) -> Saha:
    """Kayıtlı canlı filo (yoksa ya da bozuksa yeni filo)."""
    kayit = _kayit_oku()
    if kayit is not None:
        try:
            saha = _saha_kur(onceki=onceki, canli=True, kayit=kayit)
            log.info("Filo kaydı yüklendi (%s); gerçek saate yetişiyor", kayit["saat"])
            return saha
        except Exception:
            log.exception("Filo kaydı yüklenemedi; yeni filo kuruluyor")
    saha = _saha_kur(onceki=onceki, canli=True)
    _kaydet(saha)
    return saha


async def _saha_dongusu() -> None:
    """Canlı modda saati gerçek saate yetiştirir ve düzenli kaydeder; sunum modunda her gerçek
    saniyede `hiz` kadar dakika ilerletir."""
    son_kayit = 0.0
    while True:
        await asyncio.sleep(1)
        saha = durum.saha
        if saha is None:
            continue
        try:
            if not saha.duraklatildi:
                if saha.canli:
                    saha.canli_ilerle(simdi())
                else:
                    saha.ilerle(saha.hiz)
                if saha.gun_degisti:  # gece yarısı: yeni günün hedefleri (hava ağdan gelebilir → thread)
                    saha.plan_ayarla(await asyncio.to_thread(_plan_hesapla, saha.tarih))
            if saha.canli and time_mod.monotonic() - son_kayit >= ayarlar.KAYIT_ARALIGI_SN:
                await asyncio.to_thread(_kaydet, saha)
                son_kayit = time_mod.monotonic()
        except Exception:
            log.exception("Saha adımı başarısız")


async def _modelleri_arka_planda_egit() -> None:
    try:
        durum.modeller = await asyncio.to_thread(modelleri_egit, durum.veri)
        log.info("Modeller eğitildi (%.1f sn)", durum.modeller.egitim_suresi_sn)
    except Exception as hata:  # uygulama açık kalsın, /saglik hatayı göstersin
        durum.model_hatasi = f"{type(hata).__name__}: {hata}"
        log.exception("Model eğitimi başarısız")
        return
    try:
        durum.basarim = await asyncio.to_thread(gecmis_test, durum.veri)
    except Exception:
        log.exception("Geriye dönük test başarısız")
    try:
        durum.saha = await asyncio.to_thread(_canli_saha)
        log.info("Filo hazır: %s", durum.saha.durum_json()["saat"])
    except Exception:
        log.exception("Filo kurulamadı")


@asynccontextmanager
async def lifespan(app: FastAPI):
    durum.veri = veri_yukle()
    # Eğitim arka planda: sunucu hemen yanıt verir, /saglik model_yuklendi=false döner.
    # Filo modeller hazır olunca kurulur (kayıt varsa oradan).
    gorevler = [asyncio.create_task(_modelleri_arka_planda_egit()), asyncio.create_task(_saha_dongusu())]
    yield
    for g in gorevler:
        g.cancel()
    try:
        _kaydet(durum.saha)
    except Exception:
        log.exception("Filo kaydedilemedi")
    durum.saha = None


app = FastAPI(
    title="Konya Bisiklet Filosu Operasyon API",
    description="Gerçek hava ile talep tahmini, bölge planı, 118 istasyonluk bisiklet filosu ve saha ekibi.",
    version="0.1.0",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/saglik")
def saglik() -> dict:
    return {
        "durum": "hazır" if durum.modeller else ("hata" if durum.model_hatasi else "modeller eğitiliyor"),
        "model_yuklendi": durum.modeller is not None,
        "model_hatasi": durum.model_hatasi,
        "modeller": durum.modeller.ozet() if durum.modeller else None,
        "veri_tarih_araligi": durum.veri.tarih_araligi(),
        "bolge_sayisi": len(durum.veri.bolgeler),
        "istasyon_sayisi": len(durum.veri.istasyonlar),
        "varsayimlar": varsayimlar(),
    }


@app.get("/model/basarim")
def model_basarim() -> dict:
    """Bölge modelinin geriye dönük testi: son 90 gün eğitimden çıkarılıp tahmin edilir."""
    if durum.basarim is None:
        raise HTTPException(503, detail=durum.model_hatasi or "Geriye dönük test hesaplanıyor, birkaç saniye sonra tekrar deneyin.")
    return durum.basarim


@app.get("/bolgeler")
def bolgeler() -> list[dict]:
    return durum.veri.bolgeler


@app.get("/istasyonlar")
def istasyonlar(bolge: int | None = None) -> list[dict]:
    liste = istasyon_listesi(durum.veri.istasyonlar)
    if bolge is not None:
        liste = [i for i in liste if i["bolge"] == bolge]
    return liste


@app.get("/hava")
def hava(tarih: date | None = None) -> dict:
    t = _tarih(tarih)
    saatlik, kaynak = hava_modul.hava_getir(t, durum.senaryo, durum.veri.sehir_saatlik)
    return {
        "tarih": t.isoformat(),
        "kaynak": kaynak,
        "senaryo": durum.senaryo.model_dump(mode="json") if durum.senaryo else None,
        "ozet": hava_modul.hava_ozeti(saatlik),
        "saatlik": hava_modul.hava_saatlik_json(saatlik),
    }


@app.post("/hava/senaryo")
def senaryo_ayarla(senaryo: Senaryo) -> dict:
    """Örnek: {"sicaklik_max": 28, "yagis_baslangic": 15, "yagis_bitis": 17}"""
    durum.senaryo = senaryo
    _saha_hedeflerini_guncelle()
    return {"senaryo": senaryo.model_dump(mode="json")}


@app.delete("/hava/senaryo")
def senaryo_kaldir() -> dict:
    durum.senaryo = None
    _saha_hedeflerini_guncelle()
    return {"senaryo": None}


def _saha_hedeflerini_guncelle() -> None:
    """Senaryo değişince bugünün talebi ve istasyon hedefleri de değişir."""
    if durum.saha is None or durum.modeller is None:
        return
    try:
        durum.saha.plan_ayarla(_plan_hesapla(durum.saha.tarih))
    except Exception:
        log.exception("Saha hedefleri güncellenemedi")


@app.get("/plan")
def plan(tarih: date | None = None) -> dict:
    if durum.modeller is None:
        raise HTTPException(503, detail=durum.model_hatasi or "Modeller henüz eğitiliyor, birkaç saniye sonra tekrar deneyin.")
    t = _tarih(tarih)
    saha = durum.saha
    if saha is not None and t == saha.tarih:
        # Bugün: bölgelerdeki kiralanabilir bisiklet ve istasyon eksikleri plana eklenir
        ozet = saha.bolge_ozeti()
        p = _plan_hesapla(t, {b: o["mevcut"] for b, o in ozet.items()}, {b: o["eksik"] for b, o in ozet.items()})
        saha.plan_ayarla(p)
        return p
    return _plan_hesapla(t)


# --- Haftalık simülasyon ---------------------------------------------------------------------
class HaftalikIstek(BaseModel):
    model_config = ConfigDict(json_schema_extra={"examples": [
        {"filo": 40, "baslangic": None, "gun_sayisi": 7, "guvenlik_payi": 1.2, "arac_basina_gunluk_yolculuk": 5},
    ]})

    filo: int = Field(..., ge=1, le=1000, description="Toplam araç (bisiklet) sayısı")
    baslangic: date | None = Field(None, description="Boşsa yarın")
    gun_sayisi: int = Field(ayarlar.HAFTALIK_GUN_SAYISI, ge=1, le=ayarlar.HAFTALIK_EN_FAZLA_GUN)
    guvenlik_payi: float | None = Field(None, gt=0, le=5, description=f"Boşsa {ayarlar.GUVENLIK_PAYI}")
    arac_basina_gunluk_yolculuk: float | None = Field(
        None, gt=0, le=50, description=f"Boşsa {ayarlar.ARAC_BASINA_GUNLUK_YOLCULUK}")


@app.post("/simulasyon/haftalik", summary="Haftalık simülasyon")
def haftalik(istek: HaftalikIstek) -> dict:
    """Önümüzdeki günler için bölge ihtiyacını tahmin eder ve filoyu bölgelere dağıtır."""
    if durum.modeller is None:
        raise HTTPException(503, detail=durum.model_hatasi or "Modeller henüz eğitiliyor, birkaç saniye sonra tekrar deneyin.")
    bas = _tarih(istek.baslangic)
    gunler, kaynak = hava_modul.haftalik_hava_getir(bas, istek.gun_sayisi, bugun(), durum.veri.sehir_saatlik)
    return haftalik_simulasyon(
        gunler, kaynak, istek.filo,
        istek.guvenlik_payi or ayarlar.GUVENLIK_PAYI,
        istek.arac_basina_gunluk_yolculuk or ayarlar.ARAC_BASINA_GUNLUK_YOLCULUK,
        durum.veri, durum.modeller,
    )


# --- Bisiklet filosu ve saha ekibi ---------------------------------------------------------
GorevTuru = Literal["TAKVİYE", "TOPLAMA", "BAKIM"]


def _saha() -> Saha:
    if durum.saha is None:
        mesaj = durum.model_hatasi or "Filo, modeller eğitildikten sonra hazır olur; birkaç saniye sonra tekrar deneyin."
        raise HTTPException(503, detail=mesaj)
    return durum.saha


def _cagir(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except SahaHatasi as h:
        raise HTTPException(h.kod, detail=h.mesaj) from None


class GorevIstegi(BaseModel):
    istasyon: str = Field(description="İstasyon kodu, ör. KON 1011")
    tur: GorevTuru
    adet: int = Field(ge=1, le=15)
    calisan_id: int | None = Field(None, description="Boşsa en yakın müsait çalışan atanır")


class GorevGuncelleme(BaseModel):
    durum: Literal["iptal"] | None = None
    calisan_id: int | None = Field(None, description="Görevi başka bir müsait çalışana devret")


class SahaAyari(BaseModel):
    canli: bool | None = Field(None, description="true: kayıtlı canlı filoya döner (gerçek saat)")
    hiz_carpani: float | None = Field(None, description="Sunum modu: 1 gerçek saniye = kaç dakika (seçmek sunum moduna geçirir)")
    duraklat: bool | None = None
    sifirla: bool = Field(False, description="Filoyu baştan kurar (canlıda şu andan, sunumda 06:00'dan)")
    tarih: date | None = Field(None, description="Sunum modunda sıfırlarken gün (varsayılan bugün)")


@app.get("/saha")
def saha_durumu() -> dict:
    """Saat, filo özeti, bugünkü kiralamalar, bölge ve istasyon durumları."""
    return _saha().durum_json()


@app.post("/saha")
def saha_ayarla(ayar: SahaAyari) -> dict:
    """Örnek: {"hiz_carpani": 20} (sunum modu), {"canli": true}, {"duraklat": true}, {"sifirla": true}"""
    saha = _saha()
    if ayar.canli is True and ayar.hiz_carpani is not None:
        raise HTTPException(422, detail="Canlı modda hız seçilemez; hız seçmek sunum moduna geçirir.")
    if ayar.canli is not None:
        hedef_canli = ayar.canli
    else:
        hedef_canli = False if ayar.hiz_carpani is not None else saha.canli
    if ayar.tarih is not None and (hedef_canli or not ayar.sifirla):
        raise HTTPException(422, detail="Tarih yalnızca sunum modunda sıfırlarken seçilir: {\"sifirla\": true, \"tarih\": ...}")

    if saha.canli and not hedef_canli:
        _kaydet(saha)                                  # canlı filo diske; sunum ondan bağımsız akar
    yeni: Saha | None = None
    if ayar.sifirla:
        yeni = _cagir(_saha_kur, ayar.tarih, saha, hedef_canli)
        if hedef_canli:
            _kaydet(yeni)
    elif hedef_canli and not saha.canli:              # sunumdan kayıtlı canlı filoya dön
        yeni = _canli_saha(saha)
    elif not hedef_canli and saha.canli:
        saha.canli = False
    if yeni is not None:
        # Canlı filo hiçbir zaman duraklatılmış kalmaz (sunum günü sonunda durmuş olabilir)
        yeni.duraklatildi = saha.duraklatildi and not ayar.sifirla and not yeni.canli
        if saha.otomatik and not yeni.otomatik:
            yeni.otomatik_ayarla(True)
        durum.saha = saha = yeni
    _cagir(saha.ayarla, hiz=ayar.hiz_carpani, duraklat=ayar.duraklat)
    return saha.durum_json()


@app.get("/saha/istasyonlar/{kod}")
def istasyon_detay(kod: str) -> dict:
    """Canlı istasyon: bisikletler (numaralarıyla), yuva, hedef, bugünkü kiralamalar, önerilen görev adetleri."""
    return _cagir(_saha().istasyon_detay, kod)


@app.get("/calisanlar")
def calisanlar() -> list[dict]:
    return _saha().calisanlar_json()


@app.get("/calisanlar/{calisan_id}")
def calisan(calisan_id: int) -> dict:
    return _cagir(_saha().calisan_json, calisan_id)


@app.get("/calisanlar/{calisan_id}/bildirimler")
def calisan_bildirimleri(calisan_id: int) -> list[dict]:
    """Çalışanın telefonuna giden bildirimler, en yenisi önce."""
    return _cagir(_saha().bildirimler_json, calisan_id)


@app.get("/gorevler")
def gorevler(durum: str | None = None) -> list[dict]:
    """durum: aktif | bekleyen | tamamlanan ya da tekil durumlar (virgülle birden çok)."""
    return _cagir(_saha().gorevler_json, durum)


@app.get("/gorevler/oneri")
def gorev_onerisi(istasyon: str, tur: GorevTuru) -> dict:
    """Yeni görev formu: en yakın müsait çalışan (yoksa null) ve istasyon durumuna göre önerilen adet."""
    saha = _saha()
    detay = _cagir(saha.istasyon_detay, istasyon)
    return {"oneri": _cagir(saha.oneri, istasyon, tur), "onerilen_adet": detay["oneri"][tur]}


@app.get("/gorevler/{gorev_id}")
def gorev(gorev_id: int) -> dict:
    return _cagir(_saha().gorev_json, gorev_id)


class OtomatikAyari(BaseModel):
    acik: bool


@app.post("/otomatik")
def otomatik(ayar: OtomatikAyari) -> dict:
    """Otomatik mod: açıkken sistem her 5 dakikada istasyonları planla karşılaştırıp TAKVİYE / TOPLAMA /
    BAKIM görevi açar ve en yakın müsait çalışana atar. Örnek: {"acik": true}"""
    return _cagir(_saha().otomatik_ayarla, ayar.acik)


@app.post("/gorevler", status_code=201)
def gorev_olustur(istek: GorevIstegi) -> dict:
    """Örnek: {"istasyon": "KON 1011", "tur": "TAKVİYE", "adet": 2}"""
    return _cagir(_saha().gorev_olustur, istek.istasyon, istek.tur, istek.adet, istek.calisan_id)


@app.patch("/gorevler/{gorev_id}")
def gorev_guncelle(gorev_id: int, istek: GorevGuncelleme) -> dict:
    return _cagir(_saha().gorev_guncelle, gorev_id, durum=istek.durum, calisan_id=istek.calisan_id)


@app.get("/olaylar")
def olaylar(sonra: int = 0, calisan_id: int | None = None) -> list[dict]:
    """`sonra`dan büyük id'li olaylar (uygulama son gördüğü id ile yoklar)."""
    return _saha().olaylar_json(sonra, calisan_id)
