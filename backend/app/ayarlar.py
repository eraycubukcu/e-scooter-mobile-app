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
OPEN_METEO_EN_FAZLA_GUN = 16             # forecast_days üst sınırı

# --- Haftalık simülasyon (POST /simulasyon/haftalik) ---
HAFTALIK_GUN_SAYISI = 7
HAFTALIK_EN_FAZLA_GUN = 14
FILO_SINIRDA_ORANI = 0.9                 # filo ihtiyacın %90–100'ü → "sinirda", altı → "yetersiz"

# --- Harita ----------------------------------------------------------------
# Tasarım paleti (mobil/src/tema.ts ile aynı)
KULLANIM_TIPI_RENK = {
    "Şehir içi / mahalle": "#2F7D4F",     # yeşil
    "Gezinti (park ve yurt)": "#2563EB",  # mavi
    "Kampüs / ulaşım": "#C56F05",         # turuncu
}
VARSAYILAN_RENK = "#5B6270"

# Bölge modeli girdisi "açık istasyon": son kaç günde kullanılmış istasyonlar sayılır
AKTIF_ISTASYON_GUN = 30

# --- Bisiklet filosu ve saha ekibi -----------------------------------------------
# Veride istasyonların yuva sayısı ve filo büyüklüğü yok; aşağıdakiler varsayımdır.
FILO_BISIKLET = 240                      # ≈ istasyon başına 2 bisiklet (118 istasyon)
DEPO_YEDEK = 20                          # ilk kurulumda depoda bekleyen bisiklet (kamyonetler dahil)
YUVA_MIN, YUVA_MAX, YUVA_KAT = 3, 15, 2  # yuva = 3 + 2 × günlük ortalama kiralama (3…15)
ARIZA_OLASILIGI = 0.02                   # yolculuk sonunda arıza bildirimi olasılığı
BASLANGIC_ARIZALI = 2                    # ilk kurulumda bakım bekleyen bisiklet
YOLCULUK_SURE_SAPMA = 0.5                # süre ~ lognormal(medyan, σ)
YOLCULUK_MIN_DK = 3
YURUME_KM = 0.4                          # istasyon boşsa kullanıcı bu mesafedeki istasyona yürür

DEPO_KONUM = (37.8716, 32.4930)          # Alaaddin Tepesi yakını
KAYIT_DOSYASI = BACKEND_KLASORU / "durum" / "saha.json"   # canlı filo durumu (yeniden başlatmada sürer)
KAYIT_ARALIGI_SN = 30
CANLI_TELAFI_SINIRI_DK = 24 * 60        # kapalıyken geçen süre en fazla bu kadar telafi edilir

SUNUM_BASLANGIC_SAATI = 6                # sunum modunda "sabaha sar" bu saate döner
SUNUM_VARSAYILAN_HIZ = 5.0               # sunum modu: 1 gerçek saniye = 5 dakika
SUNUM_HIZ_ARALIGI = (0.5, 60.0)
TOHUM = 7

CALISAN_HIZ_KMH = 25
KAMYONET_KAPASITE = 10                   # dağıtım kamyoneti: bisiklet
KAMYONET_BASLANGIC_YUK = 2               # vardiya başında kamyonette
DEPO_ISLEM_DK = 8                        # depoda yükleme / boşaltma
GOREV_SABIT_DK = 4                       # istasyonda işe başlama
GOREV_BIRIM_DK = 1.5                     # bisiklet başına (takviye/toplama)
BAKIM_BIRIM_DK = 6                       # arızalı bisiklet başına onarım
MOLA_DK = 30
OLAY_SAKLAMA = 500
BILDIRIM_SAKLAMA = 50
DOLU_BOS_YUVA = 1                        # boş yuva ≤ 1 → istasyon dolu sayılır
OTOMATIK_ARALIK_DK = 5                   # otomatik mod istasyonları bu sıklıkla denetler
