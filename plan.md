# Konya Bisiklet Filosu Operasyon Uygulaması: Plan

Konya kiralık bisiklet verisiyle geliştirilen talep tahmin modellerini, Konya bisiklet filosu için bir **mobil takip ve görevlendirme uygulamasına** dönüştürme planı. Uygulama yarının gerçek hava tahminiyle plan yapar; filo gerçek saatle akar.

Uygulamada şunlar olacak:

- Konya haritası üzerinde 118 istasyon, 5 bölge, tahmini talep ve gereken bisiklet sayısı
- Gerçek hava tahmini (Open-Meteo)
- Numaralı 240 bisiklet, yuvalar, yolculuklar ve arızalar; durum dosyaya kaydedilir
- Saha çalışanları (veri olmadığı için uygulamanın ürettiği)
- Çalışanlara "şu istasyona x bisiklet takviyesi" gibi görevler gönderme ve bildirim
- Görevleri kendisi üretip atayan **otomatik mod**

> **Analiz deposu:** Veri hazırlığı, modeller ve karar kuralları ayrı depodaki `01–05` notebook'larında. Bu depo, o çalışmanın çıktılarını kullanan uygulama tarafıdır.

---

## 1. Genel mimari

```
┌──────────────────────────── BACKEND (Python, FastAPI) ────────────────────────────┐
│  Açılışta: parquet/csv dosyalarını oku → 3 modeli eğit (≈10 sn)                     │
│  Plan motoru   : hava tahmini → bölge planı + uyarılar   (notebook 5'in mantığı)     │
│  Saha (filo)   : istasyonlar, bisikletler, çalışanlar, görevler, otomatik atama       │
│  Olay akışı    : "görev atandı / tamamlandı / yeni uyarı" olayları                    │
└───────────────────────────────┬───────────────────────────────────────────────────┘
                                │ REST (JSON), uygulama birkaç saniyede bir sorar
┌───────────────────────────────▼─────────── MOBİL (Expo / React Native) ──────────┐
│  Harita · Plan & Uyarılar · Görevler · Çalışanlar · Ayarlar                          │
│  Yeni olay gelince → telefonda yerel bildirim                                        │
└────────────────────────────────────────────────────────────────────────────────────┘
```

**Teknoloji kararları**

| Konu | Karar | Gerekçe |
|---|---|---|
| Mobil | React Native / Expo | React bilgisi kullanılabilir; Expo Go ile telefonda anında açılır; iOS ve Android tek kod |
| Backend | Python / FastAPI | Modeller ve plan mantığı zaten Python'da; otomatik API belgesi (`/docs`) |
| Bildirim | Olay akışı + yerel bildirim | Çalışanlar uygulama içinde; gerçek push altyapısı gerekmiyor |
| Veritabanı | Yok; filo durumu JSON dosyasına kaydedilir (`backend/durum/saha.json`) | Sunucu yeniden açılınca filo kaldığı yerden sürer |

**Neden modeller açılışta yeniden eğitilsin?** Colab'da kaydedilen `.joblib` dosyaları, bilgisayardaki scikit-learn sürümü farklıysa açılmayabilir. Parquet dosyalarından yeniden eğitmek yaklaşık 10 saniye sürer ve sürüm sorununu tamamen ortadan kaldırır.

---

## 2. Klasör yapısı

```
konya-mikromobilite-app/
├── README.md
├── plan.md
├── .gitignore
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py             # FastAPI uygulaması, uç noktalar
│   │   ├── veri.py             # dosyaları okuma, bölge poligonları
│   │   ├── modeller.py         # 3 modeli eğitme (notebook 5, bölüm 2)
│   │   ├── hava.py             # Open-Meteo + yedek senaryo
│   │   ├── plan.py             # bölge planı + uyarılar (notebook 5, bölüm 5)
│   │   ├── simulasyon.py       # çalışanlar, görevler, hareket, otomatik mod
│   │   └── ayarlar.py          # varsayımlar (filo, yuva, çalışan, görev süreleri …)
│   ├── veri/                   # analiz çıktıları buraya kopyalanır (.gitignore'da)
│   ├── tests/
│   │   ├── test_plan.py
│   │   └── test_simulasyon.py
│   └── requirements.txt
└── mobil/                      # Expo projesi
    ├── App.tsx
    ├── app.json
    └── src/
        ├── api.ts              # tüm backend çağrıları
        ├── baglam.tsx          # global durum (API adresi, plan, olaylar)
        ├── bildirim.ts         # yerel bildirimler
        ├── tipler.ts           # TypeScript tipleri (Bolge, Gorev, Calisan, Olay …)
        ├── ekranlar/
        │   ├── HaritaEkrani.tsx
        │   ├── PlanEkrani.tsx
        │   ├── GorevlerEkrani.tsx
        │   ├── CalisanlarEkrani.tsx
        │   └── AyarlarEkrani.tsx
        └── bilesenler/
            ├── HavaKarti.tsx
            ├── BolgePaneli.tsx
            ├── GorevKarti.tsx
            ├── GorevFormu.tsx
            ├── UyariKarti.tsx
            └── SaatGrafigi.tsx
```

**`backend/veri/` klasörüne analiz deposunun Drive çıktılarından kopyalanacak dosyalar:**

| Dosya | Hangi notebook üretiyor | Ne için |
|---|---|---|
| `konya_sehir_saatlik.parquet` | 02 | Şehir saatlik modeli ve yoğun saat modeli |
| `konya_bolge_gunluk.parquet` | 02 | Bölge × gün modeli |
| `konya_istasyon_ozet.parquet` | 02 + 03 | İstasyonlar, bölgeler, profil kümeleri |
| `bolge_profilleri.csv` | 05 | Ortalama mesafe, net akış, kullanım tipi, tepe saat |
| `bolge_saat_profilleri.csv` | 05 | Bölgelerin saat profilleri (iş günü / tatil) |

**`.gitignore` içeriği:** `backend/veri/`, `__pycache__/`, `.venv/`, `node_modules/`, `.expo/`, `*.parquet`, `.env`

---

## 3. Backend

### 3.1 Modüller

| Modül | Ne yapar | Kaynak |
|---|---|---|
| `veri.py` | Dosyaları okur. `bolge` ve `profil_kume` sütunları float geliyor, **int'e çevrilmeli**. Her bölge için istasyon koordinatlarından **dış bükey zarf** (convex hull, `shapely`) hesaplar; haritada bölge sınırı olarak çizilir | Yeni |
| `modeller.py` | Polinomal regresyon (şehir, derece 8), Random Forest (bölge), lojistik regresyon (yoğun saat, `class_weight="balanced"`) | Notebook 5, bölüm 2 |
| `hava.py` | Open-Meteo'dan 24 saatlik tahmin. Ulaşılamazsa `senaryodan_saatlik` | Notebook 5, bölüm 4 |
| `plan.py` | `plan_olustur(tarih, hava)` → bölge planı, saatlik tahmin, uyarılar | Notebook 5, bölüm 5 |
| `saha.py` | İstasyon ve bisiklet durumu, talep, çalışanlar, görevler, otomatik atama, olay kaydı, kayıt/yükleme | Yeni |
| `ayarlar.py` | Varsayımlar: `ARAC_BASINA_GUNLUK_YOLCULUK = 5`, `GUVENLIK_PAYI = 1.2`, `HAZIRLIK_SURESI_SAAT = 2`, `FILO_BISIKLET = 240`, `KAMYONET_KAPASITE = 10`, `ARIZA_OLASILIGI = 0.02` | Notebook 5, bölüm 1 |

**İpucu:** Notebook 5'teki fonksiyonlar (`zaman_ozellik`, `saatlik_ozellik`, `okul_donemi`, `araliklar`, `senaryodan_saatlik`) neredeyse olduğu gibi taşınabilir. Global değişkenleri fonksiyon parametresi yapmak yeterli.

### 3.2 Uç noktalar (API)

| Metot | Yol | Döndürdüğü |
|---|---|---|
| GET | `/saglik` | `{durum, model_yuklendi, veri_tarih_araligi}` |
| GET | `/hava?tarih=` | 24 saatlik sıcaklık, yağış, rüzgar + kaynak (Open-Meteo / senaryo) |
| POST | `/hava/senaryo` | Elle senaryo ("yarın 28 °C, 15–17 arası yağmur"), sunumda demo için |
| DELETE | `/hava/senaryo` | Senaryoyu kaldır, gerçek tahmine dön |
| GET | `/plan?tarih=` | Bölge planı + şehir saatlik tahmini + uyarılar |
| GET | `/bolgeler` | Bölge merkezleri, poligonlar, kullanım tipi, renk |
| GET | `/istasyonlar` | İstasyon noktaları (ad, koordinat, bölge, küme) |
| GET | `/calisanlar` | Sahte çalışanlar ve anlık durumları |
| GET | `/calisanlar/{id}/bildirimler` | Bir çalışana gelen bildirimler ("çalışan gözünden" ekranı) |
| GET | `/gorevler?durum=` | Görev listesi |
| POST | `/gorevler` | Manuel görev oluştur: `{istasyon, tur, adet, calisan_id?}` |
| GET | `/gorevler/oneri?istasyon=&tur=` | En yakın uygun çalışan ve önerilen adet |
| PATCH | `/gorevler/{id}` | Durum değiştir / iptal |
| POST | `/otomatik` | `{acik: true/false}`: otomatik mod |
| GET | `/saha` | Saha saati, filo özeti, bugünkü kiralamalar, istasyon ve bölge durumları |
| POST | `/saha` | `{canli?, hiz_carpani?, duraklat?, sifirla?, tarih?}`: canlı / sunum modu |
| GET | `/saha/istasyonlar/{kod}` | İstasyondaki bisikletler, hedef, bugünkü ve beklenen kiralama |
| GET | `/model/basarim` | Son 90 günde geriye dönük test: model ve ortalama hatası |
| GET | `/olaylar?sonra=<id>` | Verilen id'den sonraki olaylar (uygulama bunları bildirime çevirir) |

**`/plan` örnek yanıtı**

```json
{
  "tarih": "2026-12-09",
  "gun_tipi": "iş günü",
  "hava_kaynagi": "Open-Meteo",
  "sehir": {
    "toplam_tahmin": 29,
    "yogun_saatler": [],
    "saatlik": [{ "saat": 0, "tahmin": 0.4, "yogun_olasilik": 0.02 }]
  },
  "bolgeler": [{
    "bolge": 3,
    "kullanim_tipi": "Kampüs / ulaşım",
    "ornek_istasyon": "KON 1096 - Tramvay Kampüs Giriş Durağı Yürüyüş Yolu",
    "merkez": [37.97, 32.51],
    "tahmin_kiralama": 9.2,
    "gerekli_arac": 3,
    "mevcut_arac": 1,
    "eksik_arac": 2,
    "tepe_saat": 17,
    "hazir_olma_saati": 15,
    "beklenen_net_akis": -1
  }],
  "uyarilar": [{
    "id": "u12", "tur": "DAĞITIM", "bolge": 3, "oncelik": 2,
    "mesaj": "Bölge 3'e 15:00'a kadar 2 araç takviyesi"
  }]
}
```

`mevcut_arac` ve `eksik_arac` notebook 5'te yoktu; bunlar bugünün planında sahadaki filodan gelir (bkz. 3.3).

### 3.3 Saha modeli (`saha.py`)

**Filo**
- 118 gerçek istasyon. Yuva sayısı istasyonun günlük kiralamasından türetilir (3–15); veride yuva sayısı yok.
- 240 numaralı bisiklet (KNY-001 …): istasyonda, yolculukta, kamyonette, depoda ya da arızalı.
- Talep: bölge tahmini × saat payı × istasyon payı (Poisson). Bisiklet yoksa kullanıcı 400 m içindeki istasyona yürür; orada da yoksa talep "karşılanamadı" sayılır.
- Yolculuk süresi lognormal; varış istasyonu verideki dönüş oranına ve mesafeye göre seçilir. Yolculukların %2'sinde bisiklet arızalanır.

**Çalışan:** 4 dağıtım (kamyonet, 10 bisiklet) ve 3 bakım teknisyeni. Durum: müsait, yolda, görevde, mola.

**Görev**

```
id, tur ("TAKVİYE" | "TOPLAMA" | "BAKIM"), istasyon, adet, calisan_id,
durum ("bekliyor" → "atandı" → "yolda" → "uygulanıyor" → "tamamlandı" | "iptal"),
olusturma, son_saat (= bölgenin hazir_olma_saati), kaynak ("manuel" | "otomatik")
```

Yapılacak iş yoksa görev açılmaz (arızalı bisiklet yoksa bakım, boş yuva yoksa takviye).

**Zaman**
- **Canlı mod (varsayılan):** saha gerçek saatle akar. Durum 30 saniyede bir ve kapanışta dosyaya yazılır; açılışta aradaki süre modelin talebiyle işletilerek gerçek saate yetişilir (en fazla 24 saat).
- **Sunum modu (Ayarlar):** plan günü 06:00'dan hızlı oynatılır (1 sn = 1, 5 ya da 20 dk) ve gün sonunda durur. Canlı filoyu değiştirmez.
- Çalışan hedefe 25 km/sa hızla düz çizgide ilerler.

**Otomatik mod** (her 5 dakikada)
1. İstasyonlar planla karşılaştırılır: hedefin altındaysa **TAKVİYE**, doluysa **TOPLAMA**, arızalı bisiklet varsa **BAKIM**.
2. Aynı istasyon ve tür için açık görev varsa yenisi üretilmez.
3. Öncelik: son saati en yakın, eksiği en büyük olan önce.
4. Atama: rolü uyan müsait çalışanlar arasından en yakını. Yoksa görev `bekliyor` kalır.

**Olay**

```
{ id (artan sayı), zaman, tur ("SİSTEM" | "UYARI" | "GÖREV_ATANDI" | "GÖREV_TAMAMLANDI" | "GÖREV_İPTAL" | "ÇALIŞAN_MÜSAİT"),
  baslik, mesaj, calisan_id?, gorev_id?, bolge?, istasyon? }
```

Uygulama `/olaylar?sonra=<son_görülen_id>` ile sorar. Böylece hiçbir olay kaçmaz ve WebSocket gerekmez.

### 3.4 Backend kütüphaneleri

`fastapi`, `uvicorn[standard]`, `pandas`, `pyarrow`, `numpy`, `scikit-learn`, `shapely`, `holidays`, `requests`; test için `pytest`, `httpx`

**Çalıştırma**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

`--host 0.0.0.0` önemli, yoksa telefon bağlanamaz. API belgesi: `http://localhost:8000/docs`

---

## 4. Mobil uygulama (Expo)

### 4.1 Kütüphaneler

| Amaç | Kütüphane |
|---|---|
| Proje | `npx create-expo-app mobil --template blank-typescript` |
| Gezinme | `@react-navigation/native`, `@react-navigation/bottom-tabs`, `react-native-screens`, `react-native-safe-area-context` |
| Harita | `react-native-maps` (Expo Go'da çalışır) |
| Bildirim | `expo-notifications` (yerel bildirimler Expo Go'da çalışır) |
| Ayar saklama | `@react-native-async-storage/async-storage` (API adresi) |
| Veri çekme | `fetch` + `setInterval` (ek kütüphane gerekmez) |
| Grafik | Saatlik çubuk grafik `View`'larla çizilebilir; istersen `react-native-svg` |
| İkonlar | `@expo/vector-icons` (Expo ile hazır gelir) |

Expo paketlerini sürüm uyumu için `npx expo install <paket>` ile kur.

### 4.2 Ekranlar

**1. Harita (ana ekran)**
- Konya merkezli `MapView` (başlangıç ≈ 37.90, 32.49, yakınlaştırma şehir ölçeğinde).
- **Üstte hava kartı:** Anlık sıcaklık, simge, günlük min/maks, yağış, plan tarihi.
- **Bölge poligonları:** Kullanım tipine göre renkli (şehir içi yeşil, gezinti mavi, kampüs turuncu). Eksik araç varsa kırmızı kenarlık.
- **İstasyon noktaları:** boş kırmızı, az turuncu, dengede yeşil, dolu mavi.
- **Bölge merkezinde rozet:** hedef bisiklet sayısı, eksikse "B1 · −2". Yakınlaşınca gizlenir.
- **Çalışan işaretçileri:** Rolüne göre simge, durumuna göre renk. Yolda olanlar hedefe ince bir çizgiyle bağlı.
- **Bölgeye dokununca** `BolgePaneli`: tahmin, bugünkü kiralama, hedef, hazır olma saati, **"Görev oluştur"**.
- **İstasyona dokununca** `IstasyonPaneli`: yuvadaki bisikletler (numaralarıyla), hedef, bugünkü ve beklenen kiralama, kaçan talep.

**2. Plan ve uyarılar**
- Şehir saatlik tahmin grafiği; yoğun saatler kırmızı.
- Uyarı kartları, türüne göre renkli (YOĞUN, HAVA, DAĞITIM). Karta dokununca "Görev oluştur".
- Bölge tablosu.
- Bugün seçiliyse saatlik grafikte gerçekleşen kiralamalar.
- **Model geçmişte ne kadar isabetli?** kartı: son 90 günün geriye dönük testi.
- **Senaryo butonu:** "Yarın 24 °C ve güneşli olsaydı?" ya da "Yarın yağmur yağsaydı?" Sunumda canlı demo için.

**3. Görevler**
- Sekmeler: Aktif / Bekleyen / Tamamlanan.
- Filo özeti (istasyonda, yolculukta, arızalı, yedek).
- Görev kartı: tür, istasyon, adet, çalışan, son saat, ilerleme çubuğu.
- **Otomatik mod anahtarı** en üstte. Açıkken "Sistem görevleri otomatik oluşturuyor" bandı görünür.
- **Yeni görev formu:** İstasyon (ihtiyacı olanlar önerilir), tür, adet, çalışan. Çalışan seçilmezse en yakın müsait çalışan önerilir.

**4. Çalışanlar**
- Liste: ad, rol, durum, aktif görev, hedefe kalan mesafe.
- **Çalışana dokununca "çalışan gözünden" ekran:** O çalışana gelen bildirimler, yani bir telefon bildirim ekranı taklidi. "Bildirim yolladım, çalışana şu gitti" kısmı sunumda böyle gösterilir.

**5. Ayarlar**
- **API adresi** (ör. `http://192.168.1.34:8000`) ve "Bağlantıyı test et" butonu.
- **Sunum modu:** plan gününü hızlı oynatma (1×, 5×, 20×), duraklat, sabaha sar.
- Plan tarihi (bugün / yarın).
- Varsayımlar (salt okunur): filo, yuva aralığı, kamyonet kapasitesi, arıza olasılığı.

### 4.3 Veri akışı ve bildirimler

- `baglam.tsx` (React Context): API adresi, plan, bölgeler, çalışanlar, görevler, son olay id'si.
- **Yoklama aralıkları:**
  - Çalışanlar ve görevler: 3 saniyede bir
  - Olaylar: 3 saniyede bir
  - Plan ve hava: açılışta, tarih/senaryo değişince ve 10 dakikada bir
- Yeni olay geldiğinde: `Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null })`
- Uygulama açıkken de bildirim görünsün diye `Notifications.setNotificationHandler` ayarlanır.
- İlk açılışta bildirim izni istenir (`requestPermissionsAsync`).
- Backend'e ulaşılamazsa uygulama çökmemeli, "Bağlantı yok" bandı göstermeli.

### 4.4 Telefonda çalıştırma

1. Bilgisayar ve telefon **aynı Wi-Fi'da** olmalı.
2. Backend `--host 0.0.0.0` ile çalışmalı. Windows güvenlik duvarı 8000 portuna izin vermeli.
3. Telefona **Expo Go** kurulur. `cd mobil && npx expo start` ile çıkan QR okutulur.
4. Ayarlar ekranına bilgisayarın yerel IP adresi girilir (`ipconfig` / `ifconfig`).

**Okul ağı cihazların birbirini görmesini engellerse:**
- Uygulama tarafı için `npx expo start --tunnel`
- Backend için `ngrok http 8000`
- Ya da backend'i Render veya Railway gibi ücretsiz bir servise yüklemek

---

## Haftalık simülasyon

Kullanıcı elindeki filoyu girer; sistem önümüzdeki 7 günün bölge ihtiyacını tahmin edip filoyu bölgelere dağıtır.

**Uç nokta:** `POST /simulasyon/haftalik` — `{filo (1–1000), baslangic? (boşsa yarın), gun_sayisi? (7, en fazla 14), guvenlik_payi?, arac_basina_gunluk_yolculuk?}`. Boş bırakılan varsayımlar `ayarlar.py`'den gelir.

**Hesap (`haftalik.py`, her gün için):**
1. **Hava:** Open-Meteo'dan `forecast_days` ile saatlik tahmin (30 dk önbellek). Günlük özellikler plan motorundaki `gunluk_hava` ile, yani eğitimle aynı yöntemle üretilir (`gunduz_yagisli_saat`: 08–20 arası > 0.1 mm). Ulaşılamazsa her gün için iklim ortalaması senaryosu; yanıtta `hava_kaynagi: "senaryo"`.
2. **Takvim ve tahmin:** `zaman_ozellik`, `bolge_tahminleri` (Random Forest, son 30 günde aktif istasyon) ve yoğun saatler için lojistik model; plan motorundaki fonksiyonlar kullanılır.
3. **Gerekli araç:** `ceil(tahmin × güvenlik payı ÷ araç başına günlük yolculuk)`, en az 0.
4. **Dağıtım:** İhtiyaç ≤ filo ise her bölge ihtiyacını alır, artan depoda kalır. Değilse ihtiyacı olan her bölge önce 1 araç alır; kalan araçlar ihtiyaçla orantılı, en büyük kalan yöntemiyle dağıtılır ve toplam tam olarak filoya eşit olur.
5. **Çıktılar:** bölge başına atanan, eksik, kapasite, karşılanan kiralama, kullanım oranı, kullanılacak araç, tepe ve hazır olma saati. Gün durumu: `yeterli` (ihtiyaç ≤ filo), `sinirda` (filo ihtiyacın %90–100'ü), `yetersiz` (< %90). Hafta özeti: toplam tahmin, ortalama karşılanan talep, yetersiz gün sayısı, en yoğun gün ve eksiksiz bir hafta için en küçük filo (günlük ihtiyaçların en büyüğü).

**Mobil:** Plan ile Görevler arasında "Simülasyon" sekmesi. Filo girişi (son değer saklanır, "Gelişmiş" altında güvenlik payı ve yolculuk sayısı), hafta özeti, 7 günlük takvim şeridi (durum rengi ve etiketi) ve seçili günün havası, özeti ve bölge kartları. Bölge kartına dokununca haritada o bölge açılır.

---

## 5. Yol haritası

| Aşama | İş | Bitti sayılması için |
|---|---|---|
| **1. Backend iskeleti** | `veri.py`, `modeller.py`, `/saglik`, `/bolgeler`, `/istasyonlar` | `localhost:8000/docs` açılıyor, bölgeler JSON olarak geliyor |
| **2. Plan motoru** | `hava.py`, `plan.py`, `/hava`, `/plan`, senaryo | Notebook 5 ile aynı tarih ve hava için **aynı sayılar** çıkıyor |
| **3. Mobil iskelet** | Expo projesi, sekmeler, Ayarlar, API bağlantısı | Telefonda `/saglik` yanıtı görünüyor |
| **4. Harita ekranı** | Poligonlar, rozetler, hava kartı, bölge paneli | Konya haritasında bölgeler ve tahminler görünüyor |
| **5. Simülasyon** | Çalışanlar, görevler, zaman döngüsü, `/gorevler`, `/calisanlar`, `/olaylar` | Swagger'dan görev oluşturunca çalışan hareket ediyor ve görev tamamlanıyor |
| **6. Görev ve çalışan ekranları** | Liste, form, çalışanlar haritada hareket ediyor | Uygulamadan görev atanıp haritada izlenebiliyor |
| **7. Bildirimler** | Olay yoklama, yerel bildirim, çalışan gözünden ekran | Görev atanınca telefonda bildirim çıkıyor |
| **8. Otomatik mod** | Görev üretme, en yakın çalışana atama | Anahtar açılınca sistem kendi kendine görev açıp kapatıyor |
| **9. Cila ve sunum** | Plan ekranı, senaryo butonu, ikonlar, hata mesajları | Sunum akışı baştan sona sorunsuz |

Her aşamadan sonra commit atılır; örnek mesaj: `Aşama 2: plan motoru ve /plan uç noktası`.

---

## 6. Test planı

**Backend (`pytest`)**
- **Plan motoru:** Notebook 5'in ürettiği `plan_YYYYMMDD.json` ile aynı tarih ve hava için aynı sonuç.
- **Saha:** Görev oluştur, zamanı ileri sar; görev tamamlanmış ve istasyondaki bisiklet sayısı artmış olmalı. Kaydedilen filo aynı şekilde geri yüklenmeli.
- **Otomatik mod:** Aynı bölge ve tür için ikinci görev üretilmemeli.
- **Uç durumlar:**
  - Open-Meteo'ya ulaşılamaması (yedek senaryo devreye girmeli)
  - Müsait çalışan olmaması (görev `bekliyor` kalmalı)
  - Negatif tahmin (sıfıra kırpılmalı)
  - −12 °C gibi aşırı hava (polinomal model veri aralığının dışında; tahmin sıfırla makul bir üst sınır arasında tutulmalı)

**Mobil**
- Backend kapalıyken uygulama çökmemeli, "Bağlantı yok" göstermeli.
- Yanlış API adresi girilince "Bağlantıyı test et" anlamlı bir hata vermeli.
- Bildirim izni reddedilirse uygulama yine çalışmalı; olaylar uygulama içinde görünmeli.

---

## 7. Sunum akışı (5–7 dk demo)

1. **Harita:** Yarının gerçek hava tahmini ve bölge planı. "Model yarın şu kadar kiralama bekliyor, bölgelere şu kadar bisiklet öneriyor." İstasyon renkleri filonun şu anki durumunu gösterir.
2. **Senaryo:** Plan ekranında "24 °C güneşli". Tahmin ve hedefler büyür, yoğun saat ve dağıtım uyarıları çıkar.
3. **Manuel görev:** Uyarıdaki "Görev oluştur" ile bölgenin en çok ihtiyacı olan istasyona takviye. Bildirim düşer, çalışan haritada yola çıkar.
4. **Çalışan gözünden:** Çalışanlar ekranında çalışana dokun; telefonuna giden bildirimler.
5. **Otomatik mod:** Ayarlar → Sunum modu (plan günü 06:00'dan hızlı akar), Görevler → Otomatik mod. Sistem gün boyu görev açıp kapatır; gün sonunda "Sunum günü bitti" özeti çıkar.
6. **Kapanış:** Plan ekranının altındaki "Model geçmişte ne kadar isabetli?" kartı: modelin görmediği son 90 günde günlük talebi ortalamadan belirgin şekilde daha isabetli bildiği.

Sunumdan sonra Ayarlar'dan sunum modu kapatılır; canlı filo kaldığı yerden devam eder.

---

## 8. Varsayımlar ve sınırlılıklar

- Talep modelleri Konya bisiklet verisiyle eğitildi; uygulama da bisiklet filosu olarak kuruldu.
- Yuva sayıları, 240 bisikletlik filo, arıza olasılığı ve görev süreleri **varsayımdır** (`ayarlar.py`); veride yok.
- Çalışanlar, konumları ve hareketleri uygulamanın ürettiği veridir; gerçek GPS veya push altyapısı yok.
- Bisikletlerin konumları gerçek değil; modelin talebine göre işletilen filo durumudur.
- Sonuçlar yalnızca Konya için geçerli.

## 9. Sonraki adımlar (isteğe bağlı)

- Bisiklet geçmişi ve günlük tahmin–gerçekleşen raporu
- Gerçek push bildirimi (Expo Push) ile ikinci bir "çalışan" telefonuna bildirim
- Yönetici / çalışan girişi (iki ayrı rol)
- Backend'in bulutta (Render / Railway) yayınlanması
