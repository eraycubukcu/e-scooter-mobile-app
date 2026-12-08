"""FastAPI uygulaması ve uç noktalar."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from datetime import date, timedelta

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import hava as hava_modul
from .hava import Senaryo
from .modeller import Modeller, modelleri_egit
from .plan import bugun, plan_olustur, varsayimlar
from .veri import Veri, istasyon_listesi, veri_yukle

log = logging.getLogger("uvicorn.error")


class Durum:
    veri: Veri | None = None
    modeller: Modeller | None = None
    model_hatasi: str | None = None
    senaryo: Senaryo | None = None


durum = Durum()


async def _modelleri_arka_planda_egit() -> None:
    try:
        durum.modeller = await asyncio.to_thread(modelleri_egit, durum.veri)
        log.info("Modeller eğitildi (%.1f sn)", durum.modeller.egitim_suresi_sn)
    except Exception as hata:  # uygulama açık kalsın, /saglik hatayı göstersin
        durum.model_hatasi = f"{type(hata).__name__}: {hata}"
        log.exception("Model eğitimi başarısız")


@asynccontextmanager
async def lifespan(app: FastAPI):
    durum.veri = veri_yukle()
    # Eğitim arka planda: sunucu hemen yanıt verir, /saglik model_yuklendi=false döner.
    gorev = asyncio.create_task(_modelleri_arka_planda_egit())
    yield
    gorev.cancel()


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


def _tarih(tarih: date | None) -> date:
    """Varsayılan: yarın (Türkiye saatiyle)."""
    return tarih or bugun() + timedelta(days=1)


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
    return {"senaryo": senaryo.model_dump(mode="json")}


@app.delete("/hava/senaryo")
def senaryo_kaldir() -> dict:
    durum.senaryo = None
    return {"senaryo": None}


@app.get("/plan")
def plan(tarih: date | None = None) -> dict:
    if durum.modeller is None:
        raise HTTPException(503, detail=durum.model_hatasi or "Modeller henüz eğitiliyor, birkaç saniye sonra tekrar deneyin.")
    t = _tarih(tarih)
    saatlik, kaynak = hava_modul.hava_getir(t, durum.senaryo, durum.veri.sehir_saatlik)
    return plan_olustur(t, saatlik, kaynak, durum.veri, durum.modeller)
