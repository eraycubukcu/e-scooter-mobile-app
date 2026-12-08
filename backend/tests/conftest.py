"""Ortak test verileri: veri bir kez okunur, modeller bir kez eğitilir."""

import pytest

from app.modeller import modelleri_egit
from app.veri import veri_yukle


@pytest.fixture(scope="session")
def veri():
    return veri_yukle()


@pytest.fixture(scope="session")
def modeller(veri):
    return modelleri_egit(veri)


@pytest.fixture(scope="session", autouse=True)
def ag_yok():
    """Testler ağa çıkmasın (simülasyon kurulumu da plan hesaplıyor): Open-Meteo ulaşılamaz."""
    from app import hava

    def _hata(tarih):
        raise ConnectionError("test: ağ yok")

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(hava, "open_meteo_saatlik", _hata)
        hava.onbellegi_temizle()
        yield
    hava.onbellegi_temizle()
