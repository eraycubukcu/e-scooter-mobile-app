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
