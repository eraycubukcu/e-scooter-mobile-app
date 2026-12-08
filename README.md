# Konya Mikromobilite Operasyon Uygulaması

Konya kiralık bisiklet verisiyle eğitilen talep modellerini kullanan e-scooter operasyon uygulaması. Ayrıntılı plan için: [plan.md](plan.md).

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

### Saha ekibi simülasyonu

Modeller eğitilince bellekte bir simülasyon başlar: varsayılan olarak yarının planı, saat 06:00,
7 çalışan (4 dağıtım kamyoneti, 3 şarj ekibi). Talebi en yüksek iki bölge eksik araçla, bir
bölge düşük bataryayla başlar. 1 gerçek saniye = 1 simülasyon dakikası.

Swagger'dan (`/docs`) denemek için:

1. `POST /simulasyon` → `{"hiz_carpani": 20}` (hızlandır)
2. `POST /gorevler` → `{"bolge": 3, "tur": "TAKVİYE", "adet": 2}` (en yakın müsait çalışan atanır)
3. `GET /calisanlar` ile konumun değiştiğini, `GET /gorevler/1` ile ilerlemeyi izle
4. `GET /olaylar?sonra=0` ve `GET /calisanlar/{id}/bildirimler` ile olayları ve çalışana giden bildirimleri gör

`POST /simulasyon` → `{"sifirla": true}` simülasyonu baştan kurar; `/plan` simülasyon günü için
bölgelerdeki anlık araç sayısını (`mevcut_arac`, `eksik_arac`) da döndürür.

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
4. Windows güvenlik duvarı 8000 portuna izin vermeli. Okul ağı cihazları engellerse:
   `npx expo start --tunnel` ve backend için `ngrok http 8000`.

Kontroller: `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`
