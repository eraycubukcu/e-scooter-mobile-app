# Konya Bisiklet Filosu Operasyon Uygulaması

Konya kiralık bisiklet verisiyle eğitilen talep modelleri ve gerçek hava tahminiyle 118 istasyonluk
bir bisiklet filosunu yöneten operasyon uygulaması. Ayrıntılı plan için: [plan.md](plan.md).

## Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

API belgesi: http://localhost:8000/docs

`backend/veri/` klasörüne şu analiz çıktıları konmalıdır (git'e eklenmez):
`konya_sehir_saatlik.parquet`, `konya_bolge_gunluk.parquet`, `konya_istasyon_ozet.parquet`,
`bolge_profilleri.csv`, `bolge_saat_profilleri.csv`.

Modeller her açılışta parquet dosyalarından yeniden eğitilir (≈1 sn). `veri/modeller/*.joblib`
dosyaları scikit-learn 1.6.1 ile kaydedildiği için kullanılmaz; yeniden eğitilen modeller aynı
tahminleri üretir.

Testler: `cd backend && python -m pytest`

### Bisiklet filosu ve saha ekibi

Modeller eğitilince filo kurulur: 118 gerçek istasyon (yuva sayısı istasyonun günlük kullanımına
göre 3–15), numaralı 240 bisiklet (`KNY-001`…), depo ve 7 çalışan (4 dağıtım kamyoneti, 3 bakım
teknisyeni). Veride yuva ve filo büyüklüğü olmadığı için bunlar varsayımdır (`app/ayarlar.py`).

- **Talep modelden gelir:** bölgenin günlük tahmini (Random Forest, gerçek hava) × bölgenin saat
  profili × istasyonun bölgedeki kullanım payı. Varış istasyonu istasyonun dönüş oranına ve
  uzaklığa göre seçilir; böylece boşalan ve dolan istasyonlar kendiliğinden oluşur. İstasyonda
  bisiklet yoksa kullanıcı 400 m içindeki istasyona yürür, orada da yoksa talep **karşılanamadı**
  sayılır. Yolculukların %2'sinde bisiklet arıza bildirimiyle kiralamaya kapanır.
- **İstasyon hedefleri plandan:** bölgenin gerekli bisiklet sayısı istasyonlara kullanım payına
  göre dağıtılır. Hedefin altındaki istasyon "az" ya da "boş", yuvaları dolmak üzere olan "dolu" görünür.
- **Görevler istasyona verilir:** TAKVİYE (depodan/kamyonetten bisiklet bırak), TOPLAMA (fazla
  bisikleti kamyonete al), BAKIM (arızalı bisikleti yerinde onar). Kamyonette yeterli bisiklet
  ya da yer yoksa önce depoya uğranır.
- **Kalıcı:** canlı filo 30 sn'de bir ve kapanırken `backend/durum/saha.json`'a yazılır (git'e
  eklenmez). Sunucu yeniden açılınca kaldığı yerden yüklenir ve aradaki süreyi (en çok 24 saat)
  modelin talebiyle işleterek gerçek saate yetişir. İlk kurulumda filo gece yarısından şu ana
  kadar işletilir; günün kiralamaları açılışta hazırdır.
- **Sunum modu** saati hızlandırır (`{"hiz_carpani": 20}`: 1 sn = 20 dk). Canlı filoyu bozmaz:
  sunuma geçerken canlı durum kaydedilir, `{"canli": true}` kayıtlı filoya döner ve gerçek saate
  yetişir. Uygulamada: Ayarlar → Saha saati → Sunum modu.

Swagger'dan (`/docs`) denemek için:

1. `GET /saha` → filo özeti, bugünkü kiralamalar, bölge ve istasyon durumları
2. `GET /saha/istasyonlar/KON 1011` → istasyondaki bisikletler (numaralarıyla) ve önerilen görev adetleri
3. `POST /gorevler` → `{"istasyon": "KON 1011", "tur": "TAKVİYE", "adet": 2}` (en yakın müsait çalışan atanır)
4. `GET /calisanlar`, `GET /gorevler/1`, `GET /olaylar?sonra=0` ve `GET /calisanlar/{id}/bildirimler` ile izle

`POST /saha` → `{"sifirla": true}` filoyu baştan kurar (sunum modunda günün 06:00'sından). `/plan`
bugün için bölgelerdeki kiralanabilir bisikleti (`mevcut_arac`) ve istasyon hedeflerinin açığını
(`eksik_arac`) da döndürür.

**Otomatik mod** (`POST /otomatik` → `{"acik": true}`, uygulamada Görevler ekranındaki anahtar):
sistem her 5 dakikada istasyonları planla karşılaştırır. Hedefin altındaki istasyona TAKVİYE,
arızalı bisikleti olana BAKIM, yuvaları dolmak üzere olana TOPLAMA görevi açar. Aynı istasyon ve
tür için açık görev varsa yenisini açmaz. Görevler son saati en yakın olandan başlayarak rolü
uyan en yakın müsait çalışana atanır; müsait çalışan yoksa `bekliyor` kalır.

## Mobil (Expo SDK 58)

```bash
cd mobil
npm install
npx expo start
```

1. Telefona **Expo Go** kurun; telefon ve bilgisayar aynı Wi-Fi'da olmalı.
2. Terminaldeki QR kodu okutun.
3. Uygulama varsayılan olarak Expo sunucusunun IP'sindeki `:8000` portunu dener. Olmazsa
   **Ayarlar** sekmesine bilgisayarın IP adresini girin (`ipconfig`), ör. `http://192.168.1.34:8000`,
   ve "Bağlantıyı test et"e basın.
4. Windows güvenlik duvarı 8000 portuna izin vermeli.

**Ağ cihazları engelliyorsa ya da iPhone'da Safari'den açmak için:** `npx expo start --tunnel ngrok`
çalıştırın ve verilen `https://….exp.direct` adresini tarayıcıda açın. Geliştirme sunucusu
`/api` isteklerini bilgisayardaki backend'e iletir (`metro.config.js`), bu yüzden tek adres yeter.
Bilgisayarda `npx expo start --web` ile `http://localhost:8081` de açılır. Web'de harita Leaflet +
OpenStreetMap ile çizilir; telefon bildirimleri yerine olaylar uygulama içi bantta görünür.

Kontroller: `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`
