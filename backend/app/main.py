"""FastAPI uygulaması ve uç noktalar."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from datetime import date, timedelta

from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import hava as hava_modul
from .hava import Senaryo
from .modeller import Modeller, modelleri_egit
from .plan import bugun, plan_olustur, simdi, varsayimlar
from .simulasyon import SimHatasi, Simulasyon
from .veri import Veri, istasyon_listesi, veri_yukle

log = logging.getLogger("uvicorn.error")


class Durum:
    veri: Veri | None = None
    modeller: Modeller | None = None
    model_hatasi: str | None = None
    senaryo: Senaryo | None = None
    sim: Simulasyon | None = None


durum = Durum()


def _tarih(tarih: date | None) -> date:
    """Varsayılan: yarın (Türkiye saatiyle)."""
    return tarih or bugun() + timedelta(days=1)


def _plan_hesapla(t: date, mevcut_arac: dict[int, int] | None = None) -> dict:
    saatlik, kaynak = hava_modul.hava_getir(t, durum.senaryo, durum.veri.sehir_saatlik)
    return plan_olustur(t, saatlik, kaynak, durum.veri, durum.modeller, mevcut_arac)


def _simulasyon_kur(t: date | None = None, onceki: Simulasyon | None = None, canli: bool | None = None) -> Simulasyon:
    """Saha durumunu kurar. Canlı (varsayılan): bugün, şu anki saatten başlar ve gerçek saatle akar.
    Sunum modu: verilen gün (varsayılan bugün) 06:00'dan başlar, `hiz` ile hızlı akar.
    Olay numaraları sıfırlamada da artar ki uygulamanın yoklaması olay kaçırmasın."""
    if canli is None:
        canli = onceki.canli if onceki else True
    if canli:
        an = simdi()
        gun, baslangic = an.date(), an
    else:
        gun, baslangic = t or bugun(), None
    return Simulasyon(
        durum.veri, _plan_hesapla(gun),
        hiz=onceki.hiz if onceki else 1.0,
        olay_baslangic_id=onceki.son_olay_id if onceki else 0,
        baslangic=baslangic, canli=canli,
    )


async def _simulasyon_dongusu() -> None:
    """Canlı modda saha saatini gerçek saate yetiştirir; sunum modunda her gerçek saniyede
    `hiz` kadar dakika ilerletir."""
    while True:
        await asyncio.sleep(1)
        sim = durum.sim
        if sim is None or sim.duraklatildi:
            continue
        try:
            if sim.canli:
                sim.canli_ilerle(simdi())
            else:
                sim.ilerle(sim.hiz)
            if sim.gun_degisti:  # gece yarısı: yeni günün hedefleri (hava ağdan gelebilir → thread)
                sim.plan_ayarla(await asyncio.to_thread(_plan_hesapla, sim.tarih))
        except Exception:
            log.exception("Simülasyon adımı başarısız")


async def _modelleri_arka_planda_egit() -> None:
    try:
        durum.modeller = await asyncio.to_thread(modelleri_egit, durum.veri)
        log.info("Modeller eğitildi (%.1f sn)", durum.modeller.egitim_suresi_sn)
    except Exception as hata:  # uygulama açık kalsın, /saglik hatayı göstersin
        durum.model_hatasi = f"{type(hata).__name__}: {hata}"
        log.exception("Model eğitimi başarısız")
        return
    try:
        durum.sim = await asyncio.to_thread(_simulasyon_kur)
        log.info("Simülasyon başladı: %s", durum.sim.durum_json()["saat"])
    except Exception:
        log.exception("Simülasyon başlatılamadı")


@asynccontextmanager
async def lifespan(app: FastAPI):
    durum.veri = veri_yukle()
    # Eğitim arka planda: sunucu hemen yanıt verir, /saglik model_yuklendi=false döner.
    # Simülasyon modeller hazır olunca kurulur.
    gorevler = [asyncio.create_task(_modelleri_arka_planda_egit()), asyncio.create_task(_simulasyon_dongusu())]
    yield
    for g in gorevler:
        g.cancel()
    durum.sim = None


app = FastAPI(
    title="Konya Mikromobilite Operasyon API",
    description="Talep tahmini, bölge planı ve saha ekibi simülasyonu.",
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
    _sim_hedeflerini_guncelle()
    return {"senaryo": senaryo.model_dump(mode="json")}


@app.delete("/hava/senaryo")
def senaryo_kaldir() -> dict:
    durum.senaryo = None
    _sim_hedeflerini_guncelle()
    return {"senaryo": None}


def _sim_hedeflerini_guncelle() -> None:
    """Senaryo değişince simülasyon gününün talep ve araç hedefleri de değişir."""
    if durum.sim is None or durum.modeller is None:
        return
    try:
        durum.sim.plan_ayarla(_plan_hesapla(durum.sim.tarih))
    except Exception:
        log.exception("Simülasyon hedefleri güncellenemedi")


@app.get("/plan")
def plan(tarih: date | None = None) -> dict:
    if durum.modeller is None:
        raise HTTPException(503, detail=durum.model_hatasi or "Modeller henüz eğitiliyor, birkaç saniye sonra tekrar deneyin.")
    t = _tarih(tarih)
    sim = durum.sim
    if sim is not None and t == sim.tarih:
        # Simülasyon günü: bölgelerdeki anlık araç sayısı plana eklenir (eksik araç uyarıları)
        p = _plan_hesapla(t, sim.mevcut_araclar())
        sim.plan_ayarla(p)
        return p
    return _plan_hesapla(t)


# --- Saha ekibi simülasyonu ----------------------------------------------------------
def _sim() -> Simulasyon:
    if durum.sim is None:
        mesaj = durum.model_hatasi or "Simülasyon, modeller eğitildikten sonra başlar; birkaç saniye sonra tekrar deneyin."
        raise HTTPException(503, detail=mesaj)
    return durum.sim


def _cagir(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except SimHatasi as h:
        raise HTTPException(h.kod, detail=h.mesaj) from None


class GorevIstegi(BaseModel):
    bolge: int
    tur: Literal["TAKVİYE", "TOPLAMA", "ŞARJ"]
    adet: int = Field(ge=1, le=15)
    calisan_id: int | None = Field(None, description="Boşsa en yakın müsait çalışan atanır")
    ilgili_uyari_id: str | None = None


class GorevGuncelleme(BaseModel):
    durum: Literal["iptal"] | None = None
    calisan_id: int | None = Field(None, description="Görevi başka bir müsait çalışana devret")


class SimulasyonAyari(BaseModel):
    canli: bool | None = Field(None, description="true: saha gerçek saatle akar (şu andan yeniden kurulur); "
                                                 "false: sunum modu (hızlı saat)")
    hiz_carpani: float | None = Field(None, description="Sunum modu: 1 gerçek saniye = kaç dakika (seçmek sunum moduna geçirir)")
    duraklat: bool | None = None
    sifirla: bool = False
    tarih: date | None = Field(None, description="Sunum modunda sıfırlarken gün (varsayılan bugün)")


@app.get("/simulasyon")
def simulasyon() -> dict:
    return _sim().durum_json()


@app.post("/simulasyon")
def simulasyon_ayarla(ayar: SimulasyonAyari) -> dict:
    """Örnek: {"hiz_carpani": 20} (sunum modu), {"canli": true}, {"duraklat": true}, {"sifirla": true}"""
    sim = _sim()
    canliya_don = ayar.canli is True and not sim.canli   # sunum saati ileride olabilir: şu andan yeniden kur
    if ayar.canli is True and ayar.hiz_carpani is not None:
        raise HTTPException(422, detail="Canlı modda hız seçilemez; hız seçmek sunum moduna geçirir.")
    if ayar.canli is False and not ayar.sifirla:
        sim.canli = False
    if ayar.tarih is not None and (ayar.canli or (ayar.canli is None and sim.canli)):
        raise HTTPException(422, detail="Canlı mod her zaman bugünü gösterir; tarih yalnızca sunum modunda seçilir.")
    if ayar.sifirla or canliya_don:
        yeni = _cagir(_simulasyon_kur, ayar.tarih, sim, ayar.canli)
        yeni.duraklatildi = sim.duraklatildi
        if sim.otomatik:
            yeni.otomatik_ayarla(True)
        durum.sim = sim = yeni
    elif ayar.tarih is not None:
        raise HTTPException(422, detail="Tarih yalnızca sıfırlarken değiştirilebilir: {\"sifirla\": true, \"tarih\": ...}")
    _cagir(sim.ayarla, hiz=ayar.hiz_carpani, duraklat=ayar.duraklat)
    return sim.durum_json()


@app.get("/calisanlar")
def calisanlar() -> list[dict]:
    return _sim().calisanlar_json()


@app.get("/calisanlar/{calisan_id}")
def calisan(calisan_id: int) -> dict:
    return _cagir(_sim().calisan_json, calisan_id)


@app.get("/calisanlar/{calisan_id}/bildirimler")
def calisan_bildirimleri(calisan_id: int) -> list[dict]:
    """Çalışanın telefonuna giden bildirimler, en yenisi önce."""
    return _cagir(_sim().bildirimler_json, calisan_id)


@app.get("/gorevler")
def gorevler(durum: str | None = None) -> list[dict]:
    """durum: aktif | bekleyen | tamamlanan ya da tekil durumlar (virgülle birden çok)."""
    return _cagir(_sim().gorevler_json, durum)


@app.get("/gorevler/oneri")
def gorev_onerisi(bolge: int, tur: Literal["TAKVİYE", "TOPLAMA", "ŞARJ"]) -> dict:
    """Yeni görev formu: bu iş için en yakın müsait çalışan (yoksa null)."""
    return {"oneri": _cagir(_sim().oneri, bolge, tur)}


@app.get("/gorevler/{gorev_id}")
def gorev(gorev_id: int) -> dict:
    return _cagir(_sim().gorev_json, gorev_id)


class OtomatikAyari(BaseModel):
    acik: bool


@app.post("/otomatik")
def otomatik(ayar: OtomatikAyari) -> dict:
    """Otomatik mod: açıkken sistem her 5 simülasyon dakikasında plan ile bölge durumunu karşılaştırıp
    TAKVİYE / TOPLAMA / ŞARJ görevi açar ve en yakın müsait çalışana atar. Örnek: {"acik": true}"""
    return _cagir(_sim().otomatik_ayarla, ayar.acik)


@app.post("/gorevler", status_code=201)
def gorev_olustur(istek: GorevIstegi) -> dict:
    """Örnek: {"bolge": 3, "tur": "TAKVİYE", "adet": 2}"""
    return _cagir(_sim().gorev_olustur, istek.bolge, istek.tur, istek.adet, istek.calisan_id,
                  ilgili_uyari_id=istek.ilgili_uyari_id)


@app.patch("/gorevler/{gorev_id}")
def gorev_guncelle(gorev_id: int, istek: GorevGuncelleme) -> dict:
    return _cagir(_sim().gorev_guncelle, gorev_id, durum=istek.durum, calisan_id=istek.calisan_id)


@app.get("/olaylar")
def olaylar(sonra: int = 0, calisan_id: int | None = None) -> list[dict]:
    """`sonra`dan büyük id'li olaylar (uygulama son gördüğü id ile yoklar)."""
    return _sim().olaylar_json(sonra, calisan_id)
