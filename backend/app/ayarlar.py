"""Uygulama genelindeki varsayımlar ve yollar (notebook 5, bölüm 1)."""

from pathlib import Path

# --- Yollar ---------------------------------------------------------------
BACKEND_KLASORU = Path(__file__).resolve().parent.parent
VERI_KLASORU = BACKEND_KLASORU / "veri"

SEHIR_SAATLIK_DOSYA = "konya_sehir_saatlik.parquet"
BOLGE_GUNLUK_DOSYA = "konya_bolge_gunluk.parquet"
ISTASYON_OZET_DOSYA = "konya_istasyon_ozet.parquet"
BOLGE_PROFIL_DOSYA = "bolge_profilleri.csv"
BOLGE_SAAT_PROFIL_DOSYA = "bolge_saat_profilleri.csv"

# --- Operasyon varsayımları -------------------------------------------------
ARAC_BASINA_GUNLUK_YOLCULUK = 5
GUVENLIK_PAYI = 1.2
BATARYA_MENZIL_KM = 40
SARJ_ESIGI = 20
SABAH_BATARYA = 95
HAZIRLIK_SURESI_SAAT = 2

# --- Model hiperparametreleri (kaydedilen joblib dosyalarıyla aynı) ---------
POLINOM_DERECESI = 8
RF_AGAC_SAYISI = 300
RF_MIN_YAPRAK = 3
RF_RASTGELE_DURUM = 42
YOGUN_SAAT_ESIGI = 7  # saatlik kiralama > 7 ise "yoğun saat"

# --- Harita ----------------------------------------------------------------
KULLANIM_TIPI_RENK = {
    "Şehir içi / mahalle": "#2e7d32",   # yeşil
    "Gezinti (park ve yurt)": "#1565c0",  # mavi
    "Kampüs / ulaşım": "#ef6c00",       # turuncu
}
VARSAYILAN_RENK = "#757575"
