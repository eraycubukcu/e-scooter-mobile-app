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

# --- Plan motoru -------------------------------------------------------------
GUNDUZ_BASLANGIC, GUNDUZ_BITIS = 8, 20   # "gündüz yağışlı saat" aralığı (dahil)
GUNDUZ_YAGIS_ESIGI_MM = 0.1              # saatlik yağış > 0.1 mm ise yağışlı saat
YOGUN_OLASILIK_ESIGI = 0.5               # lojistik model olasılığı ≥ 0.5 → yoğun saat
NET_AKIS_UYARI_ESIGI = 2                 # |beklenen net akış| ≥ 2 araç → dağıtım uyarısı
SOGUK_UYARI_C, SICAK_UYARI_C = 0.0, 35.0
RUZGAR_UYARI_KMH = 40.0

# --- Hava --------------------------------------------------------------------
KONYA_KONUM = (37.87, 32.48)
SAAT_DILIMI_ADI = "Europe/Istanbul"
SAAT_DILIMI_UTC_FARK = 3                 # Türkiye yaz saati uygulamıyor
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_ZAMAN_ASIMI_SN = 8
HAVA_ONBELLEK_SN = 30 * 60
HAVA_HATA_ONBELLEK_SN = 60

# --- Harita ----------------------------------------------------------------
# Tasarım paleti (mobil/src/tema.ts ile aynı)
KULLANIM_TIPI_RENK = {
    "Şehir içi / mahalle": "#2F7D4F",     # yeşil
    "Gezinti (park ve yurt)": "#2563EB",  # mavi
    "Kampüs / ulaşım": "#C56F05",         # turuncu
}
VARSAYILAN_RENK = "#5B6270"
