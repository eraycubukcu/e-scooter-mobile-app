"""FastAPI uygulaması ve uç noktalar."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .modeller import Modeller, modelleri_egit
from .veri import Veri, istasyon_listesi, veri_yukle

log = logging.getLogger("uvicorn.error")


class Durum:
    veri: Veri | None = None
    modeller: Modeller | None = None
    model_hatasi: str | None = None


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
