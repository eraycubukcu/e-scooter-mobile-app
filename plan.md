# Konya Mikromobilite Operasyon Uygulaması: Plan

Konya kiralık bisiklet verisiyle geliştirilen talep tahmin modellerini, e-scooter operasyonu için bir **mobil takip ve görevlendirme uygulamasına** dönüştürme planı.

Uygulamada şunlar olacak:

- Konya haritası üzerinde bölgeler, tahmini talep ve gereken araç sayısı
- Hava durumu
- Sahte (simüle edilmiş) çalışanlar
- Çalışanlara "şu bölgeye x araç takviyesi" gibi görevler gönderme ve bildirim
- Görevleri kendisi üretip atayan **otomatik mod**

> **Analiz deposu:** Veri hazırlığı, modeller ve karar kuralları ayrı depodaki `01–05` notebook'larında. Bu depo, o çalışmanın çıktılarını kullanan uygulama tarafıdır.

---

## 1. Genel mimari

```
┌──────────────────────────── BACKEND (Python, FastAPI) ────────────────────────────┐
│  Açılışta: parquet/csv dosyalarını oku → 3 modeli eğit (≈10 sn)                     │
│  Plan motoru   : hava tahmini → bölge planı + uyarılar   (notebook 5'in mantığı)     │
│  Simülasyon    : sahte çalışanlar, görevler, hareket, otomatik atama (bellekte)       │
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
| Bildirim | Uygulama içi simülasyon + yerel bildirim | Sahte çalışanlar uygulama içinde; gerçek push altyapısı gerekmiyor |
| Veritabanı | Yok (bellekte durum) | Demo için yeterli; ileride SQLite eklenebilir |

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
│   │   └── ayarlar.py          # varsayımlar (araç/yolculuk, batarya …)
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
| `simulasyon.py` | Çalışan ve görev durumları, zaman adımı, otomatik atama, olay kaydı | Yeni |
| `ayarlar.py` | Varsayımlar: `ARAC_BASINA_GUNLUK_YOLCULUK = 5`, `GUVENLIK_PAYI = 1.2`, `BATARYA_MENZIL_KM = 40`, `SARJ_ESIGI = 20`, `SABAH_BATARYA = 95`, `HAZIRLIK_SURESI_SAAT = 2` | Notebook 5, bölüm 1 |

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
| POST | `/gorevler` | Manuel görev oluştur: `{bolge, tur, adet, calisan_id?}` |
| PATCH | `/gorevler/{id}` | Durum değiştir / iptal |
| POST | `/otomatik` | `{acik: true/false}`: otomatik mod |
| GET | `/simulasyon` | Simülasyon saati, hız, otomatik mod durumu |
| POST | `/simulasyon` | `{hiz_carpani?, duraklat?, sifirla?}`: demo kontrolü |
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
    "gun_sonu_ort_batarya": 80.9,
    "gun_ici_sarj_degisimi": 0,
    "beklenen_net_akis": -1
  }],
  "uyarilar": [{
    "id": "u12", "tur": "DAĞITIM", "bolge": 3, "oncelik": 2,
    "mesaj": "Bölge 3'e 15:00'a kadar 2 araç takviyesi"
  }]
}
```

`mevcut_arac` ve `eksik_arac` notebook 5'te yoktu; bunlar simülasyondan gelir (bkz. 3.3).

### 3.3 Simülasyon modeli (bellekte, veritabanı gerekmez)

**Çalışan**

```
id, ad, rol ("dağıtım" | "şarj"),
konum [lat, lon], durum ("müsait" | "yolda" | "görevde" | "mola"),
kapasite (dağıtım kamyoneti: 10 araç / şarj ekibi: 15 batarya),
aktif_gorev_id, bildirimler[]
```

- Açılışta 6–8 çalışan oluşturulur: Türkçe isimler, bölge merkezlerine yakın rastgele konumlar.
- Bir **depo** noktası tanımlanır (ör. şehir merkezine yakın). Toplanan araçlar buraya döner, takviye araçları buradan çıkar.

**Görev**

```
id, tur ("TAKVİYE" | "TOPLAMA" | "ŞARJ"), bolge, adet, calisan_id,
durum ("bekliyor" → "atandı" → "yolda" → "uygulanıyor" → "tamamlandı" | "iptal"),
olusturma, son_saat (= bölgenin hazir_olma_saati), kaynak ("manuel" | "otomatik"),
ilgili_uyari_id
```

**Bölge durumu**

- Her bölgede `mevcut_arac` ve `ort_batarya` tutulur.
- Gün başında bölgelere plana göre yaklaşık değerler verilir. Bazı bölgeler kasıtlı olarak eksik başlatılır ki görev ihtiyacı doğsun.
- Her zaman adımında:
  - Bölgenin saat profiline göre "kiralama" olur. Mevcut araç ve batarya düşer; `net_akis_orani`na göre bazı araçlar başka bölgelere geçer.
  - Tamamlanan görevler araç sayısını veya bataryayı günceller.

**Zaman adımı**

- `asyncio` arka plan döngüsü (FastAPI `lifespan` içinde başlatılır).
- 1 gerçek saniye = `hiz_carpani` simülasyon dakikası (varsayılan 1 sn = 1 dk; demo için 5× veya 20×).
- Çalışan hedefe 25 km/sa hızla düz çizgide ilerler. Haversine mesafesi ve adım süresinden yeni konum hesaplanır.
- Hedefe varınca görev `uygulanıyor` olur, birkaç simülasyon dakikası sonra `tamamlandı`.

**Otomatik mod mantığı** (her 5 simülasyon dakikasında)

1. Plan ile bölge durumu karşılaştırılır:
   - `eksik_arac > 0` → **TAKVİYE**
   - Birikim (mevcut − gerekli) > eşik → **TOPLAMA**
   - `ort_batarya < SARJ_ESIGI + 10` → **ŞARJ**
2. Aynı bölge ve tür için açık görev varsa yenisi üretilmez (tekrar engeli).
3. Öncelik: son saati en yakın, eksiği en büyük olan önce.
4. Atama: rolü uyan, `müsait` çalışanlar arasından **en yakın** olan. Müsait çalışan yoksa görev `bekliyor` kalır.
5. Her adım bir olay olarak kaydedilir.

**Manuel mod:** Görevleri yönetici oluşturur. Çalışan seçilmezse sistem en yakın müsait çalışanı önerir.

**Olay**

```
{ id (artan sayı), zaman, tur ("GÖREV_ATANDI" | "GÖREV_TAMAMLANDI" | "UYARI" | "ÇALIŞAN_MÜSAİT"),
  baslik, mesaj, calisan_id?, gorev_id?, bolge? }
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
- **Bölge merkezinde rozet:** "3/5 araç".
- **Çalışan işaretçileri:** Rolüne göre simge, durumuna göre renk. Yolda olanlar hedefe ince bir çizgiyle bağlı.
- **Bölgeye dokununca** alttan `BolgePaneli` açılır: tahmin, gerekli/mevcut araç, tepe saat, batarya, net akış, **"Görev oluştur"** butonu.

**2. Plan ve uyarılar**
- Şehir saatlik tahmin grafiği; yoğun saatler kırmızı.
- Uyarı kartları, türüne göre renkli (YOĞUN, HAVA, ŞARJ, DAĞITIM). Karta dokununca "Görev oluştur".
- Bölge tablosu.
- **Senaryo butonu:** "Yarın 24 °C ve güneşli olsaydı?" ya da "Yarın yağmur yağsaydı?" Sunumda canlı demo için.

**3. Görevler**
- Sekmeler: Aktif / Bekleyen / Tamamlanan.
- Görev kartı: tür, bölge, adet, çalışan, son saat, ilerleme çubuğu.
- **Otomatik mod anahtarı** en üstte. Açıkken "Sistem görevleri otomatik oluşturuyor" bandı görünür.
- **Yeni görev formu:** Bölge, tür, adet, çalışan. Çalışan seçilmezse en yakın müsait çalışan önerilir.

**4. Çalışanlar**
- Liste: ad, rol, durum, aktif görev, hedefe kalan mesafe.
- **Çalışana dokununca "çalışan gözünden" ekran:** O çalışana gelen bildirimler, yani bir telefon bildirim ekranı taklidi. "Bildirim yolladım, çalışana şu gitti" kısmı sunumda böyle gösterilir.

**5. Ayarlar**
- **API adresi** (ör. `http://192.168.1.34:8000`) ve "Bağlantıyı test et" butonu.
- Simülasyon hızı (1×, 5×, 20×), duraklat ve sıfırla.
- Plan tarihi (bugün / yarın).
- Varsayımlar (salt okunur): araç başına yolculuk, menzil, şarj eşiği.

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
- **Simülasyon:** Görev oluştur, zamanı ileri sar; görev tamamlanmış ve bölgedeki araç sayısı artmış olmalı.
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

1. **Harita:** Yarının hava tahmini ve bölge planı. "Model yarın 29 kiralama bekliyor, 11 araç öneriyor."
2. **Senaryo:** "Yarın 24 °C ve güneşli olsaydı?" Bölgeler büyür, yoğun saat uyarıları çıkar.
3. **Manuel görev:** Kampüs bölgesine 3 araç takviyesi. Telefonda bildirim düşer, çalışan haritada hareket eder.
4. **Çalışan gözünden:** Çalışanın aldığı bildirim.
5. **Otomatik mod:** Sistem görevleri kendisi üretiyor ve atıyor.
6. **Kapanış:** Analiz deposundaki geriye dönük test sonucu: "Aynı araç sayısıyla karşılanan talep %81'den %90'a çıktı, atıl kapasite %36'dan %28'e indi."

---

## 8. Varsayımlar ve sınırlılıklar

- Talep modelleri **bisiklet verisiyle** eğitildi; scooter talebi için vekil olarak kullanılıyor.
- Batarya, araç başına günlük yolculuk ve şarj eşiği **varsayımdır** (`ayarlar.py`).
- Çalışanlar, konumları ve hareketleri **simülasyondur**; gerçek GPS veya push altyapısı yok.
- Sonuçlar yalnızca Konya için geçerli.

## 9. Sonraki adımlar (isteğe bağlı)

- SQLite ile görev geçmişinin kalıcı tutulması
- Gerçek push bildirimi (Expo Push) ile ikinci bir "çalışan" telefonuna bildirim
- Yönetici / çalışan girişi (iki ayrı rol)
- Backend'in bulutta (Render / Railway) yayınlanması
