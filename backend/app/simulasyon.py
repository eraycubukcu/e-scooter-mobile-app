"""Saha ekibi simülasyonu (plan.md 3.3): çalışanlar, görevler, bölge durumları ve olaylar.

Her şey bellekte tutulur. Zaman dakika dakika ilerler (`ilerle`); FastAPI tarafında bir
asyncio döngüsü her gerçek saniyede `hiz` kadar simülasyon dakikası ilerletir.
Uç noktalar eş zamanlı çağrılabildiği için tüm genel metotlar kilitlidir.
"""

from __future__ import annotations

import math
import random
import threading
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from . import ayarlar
from .veri import Veri

DAGITIM, SARJ = "dağıtım", "şarj"
GOREV_ROLU = {"TAKVİYE": DAGITIM, "TOPLAMA": DAGITIM, "ŞARJ": SARJ}
GOREV_ADI = {"TAKVİYE": "araç takviyesi", "TOPLAMA": "araç toplama", "ŞARJ": "batarya değişimi"}
AKTIF_DURUMLAR = ("atandı", "yolda", "uygulanıyor")
DURUM_GRUPLARI = {
    "aktif": AKTIF_DURUMLAR,
    "bekleyen": ("bekliyor",),
    "tamamlanan": ("tamamlandı", "iptal"),
}
GOREV_DURUMLARI = ("bekliyor", *AKTIF_DURUMLAR, "tamamlandı", "iptal")

# Ad, rol (4 dağıtım kamyoneti + 3 şarj ekibi)
EKIP = [
    ("Ahmet Yılmaz", DAGITIM),
    ("Elif Kaya", SARJ),
    ("Mehmet Demir", DAGITIM),
    ("Zeynep Çelik", SARJ),
    ("Mustafa Şahin", DAGITIM),
    ("Ayşe Arslan", DAGITIM),
    ("Emre Koç", SARJ),
]


class SimHatasi(Exception):
    """Kullanıcıya gösterilecek doğrulama hatası; `kod` HTTP durum kodu olarak kullanılır."""

    def __init__(self, mesaj: str, kod: int = 400):
        super().__init__(mesaj)
        self.mesaj, self.kod = mesaj, kod


def mesafe_km(a: tuple[float, float] | list[float], b: tuple[float, float] | list[float]) -> float:
    """Haversine mesafesi (km)."""
    r = 6371.0
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def _iso(t: datetime | None) -> str | None:
    return t.isoformat(timespec="minutes") if t else None


def _hhmm(t: datetime) -> str:
    return t.strftime("%H:%M")


@dataclass
class BolgeDurumu:
    bolge: int
    ad: str
    merkez: tuple[float, float]
    arac: float
    batarya: float
    gerekli: int = 0
    tahmin: float = 0.0
    hazir_saat: int = 12
    saat_payi: list[float] = field(default_factory=lambda: [1 / 24] * 24)
    ort_mesafe_km: float = 1.5
    net_akis_orani: float = 0.0
    eksik_uyarildi: bool = False
    sarj_uyarildi: bool = False

    @property
    def mevcut(self) -> int:
        return int(round(self.arac))

    @property
    def eksik(self) -> int:
        return max(0, self.gerekli - self.mevcut)

    def json(self) -> dict:
        return {
            "bolge": self.bolge,
            "mevcut_arac": self.mevcut,
            "gerekli_arac": self.gerekli,
            "eksik_arac": self.eksik,
            "birikim": max(0, self.mevcut - self.gerekli),
            "ort_batarya": round(self.batarya, 1),
            "hazir_olma_saati": self.hazir_saat,
        }


@dataclass
class Calisan:
    id: int
    ad: str
    rol: str
    konum: list[float]
    kapasite: int
    yuk: int                                  # dağıtım: kamyondaki araç; şarj: dolu batarya
    durum: str = "müsait"                     # müsait | yolda | görevde | mola
    aktif_gorev_id: int | None = None
    mola_bitis: datetime | None = None
    bildirimler: list[dict] = field(default_factory=list)


@dataclass
class Gorev:
    id: int
    tur: str
    bolge: int
    adet: int
    olusturma: datetime
    son_saat: datetime
    kaynak: str = "manuel"
    ilgili_uyari_id: str | None = None
    calisan_id: int | None = None
    durum: str = "bekliyor"
    asamalar: list[str] = field(default_factory=list)   # kalan duraklar: "depo" / "bolge"
    asama: str = "Çalışan bekleniyor"
    islem_bitis: datetime | None = None
    islem_suresi_dk: float = 0.0
    rota_km: float = 0.0
    atama: datetime | None = None
    bitis: datetime | None = None
    uygulanan: int | None = None


class Simulasyon:
    def __init__(self, veri: Veri, plan: dict, *, talep: bool = True, tohum: int = ayarlar.SIM_TOHUM,
                 hiz: float = ayarlar.SIM_VARSAYILAN_HIZ, olay_baslangic_id: int = 0,
                 baslangic: datetime | None = None, canli: bool = False):
        """`canli`: saha saati gerçek saate bağlıdır (`canli_ilerle`); değilse sunum modudur ve
        her gerçek saniyede `hiz` dakika ilerler. `baslangic` verilmezse günün 06:00'sı."""
        self.kilit = threading.RLock()
        self.veri = veri
        self.talep = talep          # testlerde kapatılır: kiralama/akış araç sayısını değiştirmesin
        self.rng = random.Random(tohum)
        self.tarih = date.fromisoformat(plan["tarih"])
        self.saat = baslangic or datetime.combine(self.tarih, time(ayarlar.SIM_BASLANGIC_SAATI))
        self.canli = canli
        self.hiz = hiz
        self.duraklatildi = False
        self.otomatik = False
        self.gun_degisti = False    # döngü bunu görünce yeni günün planını hesaplatır
        self._dakika_birikimi = 0.0
        self.olaylar: list[dict] = []
        self.son_olay_id = olay_baslangic_id
        self.gorevler: dict[int, Gorev] = {}
        self._sonraki_gorev_id = 1
        self.depo = ayarlar.DEPO_KONUM

        profiller = {int(p["bolge"]): p for p in veri.bolge_profilleri.to_dict("records")}
        self.bolgeler: dict[int, BolgeDurumu] = {}
        for b in plan["bolgeler"]:
            p = profiller[b["bolge"]]
            self.bolgeler[b["bolge"]] = BolgeDurumu(
                bolge=b["bolge"],
                ad=str(p["ornek_istasyon"]).split(" - ", 1)[-1],
                merkez=(float(b["merkez"][0]), float(b["merkez"][1])),
                arac=0.0,
                batarya=0.0,
                ort_mesafe_km=float(p["ort_mesafe_km"]),
                net_akis_orani=float(p["net_akis_orani"]),
            )
        self._plan_uygula(plan)
        self._baslangic_durumu()
        self._calisanlari_olustur()
        self._gunun_plani(plan)
        if canli:
            self._olay("SİMÜLASYON", "Saha takibi başladı",
                       f"{self.tarih.strftime('%d.%m.%Y')} {_hhmm(self.saat)} · {len(self.calisanlar)} çalışan sahada")
        else:
            self._olay("SİMÜLASYON", "Sunum modu: gün başladı",
                       f"{self.tarih.strftime('%d.%m.%Y')} {_hhmm(self.saat)} · saat hızlı akıyor · {len(self.calisanlar)} çalışan sahada")
        self._uyarilari_denetle()

    # --- Kurulum ----------------------------------------------------------------
    def _plan_uygula(self, plan: dict) -> None:
        is_gunu = int(plan.get("takvim", {}).get("is_gunu", 1))
        sp = self.veri.bolge_saat_profilleri
        for b in plan["bolgeler"]:
            d = self.bolgeler.get(b["bolge"])
            if d is None:
                continue
            d.gerekli = int(b["gerekli_arac"])
            d.tahmin = float(b["tahmin_kiralama"])
            d.hazir_saat = int(b["hazir_olma_saati"])
            satir = sp[(sp["bolge"] == d.bolge) & (sp["is_gunu"] == is_gunu)]
            if len(satir):
                d.saat_payi = [float(satir[str(h)].iloc[0]) for h in range(24)]

    def _baslangic_durumu(self) -> None:
        """Bölgelere plana yakın araç ve batarya verir; görev ihtiyacı doğsun diye
        talebi en yüksek iki bölge eksik, bir bölge düşük bataryayla başlar."""
        sirali = sorted(self.bolgeler.values(), key=lambda d: -d.tahmin)
        eksikler = {d.bolge for d in sirali[:2]}
        for d in sirali:
            if d.bolge in eksikler:
                d.arac = float(max(0, d.gerekli - 2))
            else:
                d.arac = float(d.gerekli + self.rng.choice([0, 0, 1]))
            d.batarya = round(self.rng.uniform(72, 94), 1)
        digerleri = [d for d in sirali if d.bolge not in eksikler]
        if digerleri:
            self.rng.choice(digerleri).batarya = 31.0

    def _calisanlari_olustur(self) -> None:
        sirali = sorted(self.bolgeler) or []
        self.calisanlar: dict[int, Calisan] = {}
        for i, (ad, rol) in enumerate(EKIP, start=1):
            if sirali:
                m = self._calisma_noktasi(sirali[(i - 1) % len(sirali)], i)
            else:
                m = self.depo
            konum = [m[0] + self.rng.gauss(0, 0.0012), m[1] + self.rng.gauss(0, 0.0015)]
            kapasite = ayarlar.KAMYONET_KAPASITE if rol == DAGITIM else ayarlar.SARJ_KAPASITE
            # Kamyonetler yarı dolu başlar: büyük takviyeler için önce depoya uğranır
            yuk = kapasite // 2 if rol == DAGITIM else kapasite
            self.calisanlar[i] = Calisan(i, ad, rol, konum, kapasite, yuk)
        # Biri molada başlar
        molada = self.calisanlar[len(EKIP) - 1]
        molada.durum = "mola"
        molada.mola_bitis = self.saat + timedelta(minutes=ayarlar.MOLA_DK)

    def _gunun_plani(self, plan: dict) -> None:
        """Vardiya başında her çalışana günün özeti gider."""
        sehir = plan.get("sehir", {})
        eksik = [d for d in self.bolgeler.values() if d.eksik]
        dusuk = [d for d in self.bolgeler.values() if d.batarya < ayarlar.SARJ_ESIGI + ayarlar.BATARYA_UYARI_PAYI]
        for c in self.calisanlar.values():
            yakin = min(self.bolgeler.values(), key=lambda d: mesafe_km(c.konum, d.merkez))
            if c.rol == DAGITIM:
                is_ = f"Takviye bekleyen: {', '.join(f'B{d.bolge}' for d in eksik)}." if eksik else "Şu an takviye bekleyen bölge yok."
            else:
                is_ = f"Bataryası düşük: {', '.join(f'B{d.bolge}' for d in dusuk)}." if dusuk else "Şu an bataryası düşük bölge yok."
            mola = f" Molan {_hhmm(c.mola_bitis)}’de bitiyor." if c.mola_bitis else ""
            self._bildir(c, "Günün planı",
                         f"Bugün {plan.get('gun_tipi', '')}: ≈{round(sehir.get('toplam_tahmin', 0))} kiralama, "
                         f"{sehir.get('toplam_arac', 0)} araç bekleniyor. Başlangıç: Bölge {yakin.bolge} yakını. {is_}{mola}")

    # --- Olay ve bildirim ---------------------------------------------------------
    def _olay(self, tur: str, baslik: str, mesaj: str, *, calisan_id: int | None = None,
              gorev_id: int | None = None, bolge: int | None = None) -> dict:
        self.son_olay_id += 1
        olay = {"id": self.son_olay_id, "zaman": _iso(self.saat), "tur": tur, "baslik": baslik,
                "mesaj": mesaj, "calisan_id": calisan_id, "gorev_id": gorev_id, "bolge": bolge}
        self.olaylar.append(olay)
        del self.olaylar[:-ayarlar.OLAY_SAKLAMA]
        return olay

    def _bildir(self, c: Calisan, baslik: str, mesaj: str, gorev_id: int | None = None) -> None:
        """Çalışanın telefonuna gidecek bildirim ("çalışan gözünden" ekranı)."""
        c.bildirimler.append({"id": len(c.bildirimler) + 1, "zaman": _iso(self.saat), "baslik": baslik,
                              "mesaj": mesaj, "gorev_id": gorev_id})
        del c.bildirimler[:-ayarlar.BILDIRIM_SAKLAMA]

    # --- Görev işlemleri ------------------------------------------------------------
    def _rota(self, c: Calisan, g: Gorev) -> list[str]:
        if g.tur == "TAKVİYE":
            depo = c.yuk < g.adet
        elif g.tur == "TOPLAMA":
            depo = c.kapasite - c.yuk < g.adet
        else:
            depo = c.yuk < g.adet
        return ["depo", "bolge"] if depo else ["bolge"]

    def _calisma_noktasi(self, bolge: int, calisan_id: int | None) -> tuple[float, float]:
        """Bölge merkezinin ~0,8 km güneyinde, çalışana özgü bir yay üzerinde nokta: haritada
        işaretçiler bölge rozetinin (merkezde) ve birbirinin üstüne binmesin."""
        m = self.bolgeler[bolge].merkez
        if calisan_id is None:
            return m
        sira = (calisan_id - 1) - (len(EKIP) - 1) / 2          # -3 … 3
        return (m[0] - 0.0075 + 0.00015 * sira * sira, m[1] + 0.0042 * sira)

    def _hedef(self, g: Gorev) -> tuple[float, float]:
        if g.asamalar and g.asamalar[0] == "depo":
            return self.depo
        return self._calisma_noktasi(g.bolge, g.calisan_id)

    def _kalan_km(self, c: Calisan, g: Gorev) -> float:
        if g.durum not in ("atandı", "yolda") or not g.asamalar:
            return 0.0
        km = mesafe_km(c.konum, self._hedef(g))
        if g.asamalar[0] == "depo":
            km += mesafe_km(self.depo, self._calisma_noktasi(g.bolge, g.calisan_id))
        return km

    def _ata(self, g: Gorev, c: Calisan) -> None:
        g.calisan_id, g.durum, g.atama = c.id, "atandı", self.saat
        g.asamalar = self._rota(c, g)
        g.rota_km = 0.0
        g.rota_km = self._kalan_km(c, g)
        g.asama = "Depoya gidiyor" if g.asamalar[0] == "depo" else "Bölgeye gidiyor"
        c.durum, c.aktif_gorev_id = "yolda", g.id
        d = self.bolgeler[g.bolge]
        ek = ""
        if g.asamalar[0] == "depo":
            ek = {"TAKVİYE": f" Önce depodan {g.adet} araç al.", "TOPLAMA": " Önce depoda kamyoneti boşalt.",
                  "ŞARJ": " Önce depodan dolu batarya al."}[g.tur]
        self._bildir(c, f"Yeni görev: Bölge {g.bolge}",
                     f"{g.adet} {GOREV_ADI[g.tur]} · {d.ad} çevresi. {_hhmm(g.son_saat)}’a kadar tamamla.{ek}", g.id)
        oto = " · otomatik" if g.kaynak == "otomatik" else ""
        self._olay("GÖREV_ATANDI", f"Görev atandı: {c.ad}",
                   f"Bölge {g.bolge}: {g.adet} {GOREV_ADI[g.tur]} · son {_hhmm(g.son_saat)} · {g.rota_km:.1f} km".replace(".", ",") + oto,
                   calisan_id=c.id, gorev_id=g.id, bolge=g.bolge)

    def _musait_adaylar(self, tur: str, bolge: int) -> list[tuple[float, Calisan]]:
        hedef = self.bolgeler[bolge].merkez
        adaylar = [(mesafe_km(c.konum, hedef), c) for c in self.calisanlar.values()
                   if c.rol == GOREV_ROLU[tur] and c.durum == "müsait"]
        return sorted(adaylar, key=lambda x: x[0])

    def _bekleyenleri_ata(self) -> None:
        bekleyen = [g for g in self.gorevler.values() if g.durum == "bekliyor"]
        bekleyen.sort(key=lambda g: (g.son_saat, -g.adet, g.id))
        for g in bekleyen:
            adaylar = self._musait_adaylar(g.tur, g.bolge)
            if adaylar:
                self._ata(g, adaylar[0][1])

    def _uygula(self, g: Gorev, c: Calisan) -> None:
        d = self.bolgeler[g.bolge]
        if g.tur == "TAKVİYE":
            n = min(g.adet, c.yuk)
            if n:
                d.batarya = (d.batarya * d.arac + 100 * n) / (d.arac + n)
                d.arac += n
            c.yuk -= n
        elif g.tur == "TOPLAMA":
            n = max(0, min(g.adet, int(d.arac), c.kapasite - c.yuk))
            d.arac -= n
            c.yuk += n
        else:  # ŞARJ: değişen araçlar ortalamadaki bataryadan %100'e çıkar
            n = max(0, min(g.adet, c.yuk, math.ceil(d.arac)))
            if n and d.arac > 0:
                d.batarya = min(100.0, d.batarya + n * (100 - d.batarya) / max(d.arac, n))
            c.yuk -= n
        g.uygulanan = n

    def _tamamla(self, g: Gorev, c: Calisan) -> None:
        self._uygula(g, c)
        g.durum, g.bitis, g.asama, g.islem_bitis = "tamamlandı", self.saat, "Tamamlandı", None
        c.durum, c.aktif_gorev_id = "müsait", None
        d = self.bolgeler[g.bolge]
        eksik_not = f" (istenen {g.adet})" if g.uygulanan != g.adet else ""
        if g.tur == "ŞARJ":
            sonuc = f"{g.uygulanan} batarya değişti{eksik_not}, ort. batarya %{d.batarya:.0f}"
        else:
            fiil = "eklendi" if g.tur == "TAKVİYE" else "toplandı"
            sonuc = f"{g.uygulanan} araç {fiil}{eksik_not}, bölgede {d.mevcut}/{d.gerekli} araç"
        gec = " · son saatten sonra" if self.saat > g.son_saat else ""
        self._olay("GÖREV_TAMAMLANDI", f"Görev tamamlandı: Bölge {g.bolge}",
                   f"{c.ad}: {sonuc}{gec}", calisan_id=c.id, gorev_id=g.id, bolge=g.bolge)
        self._bildir(c, "Görev tamamlandı", f"Bölge {g.bolge}: {sonuc}. Yeni görev için müsaitsin.", g.id)

    # --- Zaman adımı ----------------------------------------------------------------
    def _adim(self) -> None:
        onceki = self.saat
        self.saat += timedelta(minutes=1)
        if self.saat.date() != onceki.date():
            self.tarih = self.saat.date()
            self.gun_degisti = True

        if self.talep:
            self._talep_adimi(onceki.hour)

        for c in self.calisanlar.values():
            if c.durum == "mola" and c.mola_bitis and self.saat >= c.mola_bitis:
                c.durum, c.mola_bitis = "müsait", None
                self._olay("ÇALIŞAN_MÜSAİT", f"{c.ad} müsait", "Moladan döndü, görev alabilir.", calisan_id=c.id)

        for g in list(self.gorevler.values()):
            if g.durum in AKTIF_DURUMLAR:
                self._gorev_adimi(g, self.calisanlar[g.calisan_id])

        self._bekleyenleri_ata()
        self._uyarilari_denetle()
        if self.otomatik and self.saat.minute % ayarlar.OTOMATIK_ARALIK_DK == 0:
            self._otomatik_adim()

    # --- Otomatik mod -------------------------------------------------------------
    def _ihtiyaclar(self) -> list[tuple[str, int, int]]:
        """Planla bölge durumunu karşılaştırır: (tür, bölge, adet) listesi, öncelik sırasıyla.
        Aynı bölge ve tür için açık görev varsa ihtiyaç üretilmez (tekrar engeli)."""
        acik = {(g.bolge, g.tur) for g in self.gorevler.values() if g.durum in AKTIF_DURUMLAR or g.durum == "bekliyor"}
        sarj_siniri = ayarlar.SARJ_ESIGI + ayarlar.BATARYA_UYARI_PAYI
        liste: list[tuple[int, int, str, int, int]] = []   # (son saat, -adet, tür, bölge, adet)
        for d in self.bolgeler.values():
            adaylar: list[tuple[str, int]] = []
            if d.eksik > 0:
                adaylar.append(("TAKVİYE", min(d.eksik, ayarlar.KAMYONET_KAPASITE)))
            birikim = d.mevcut - d.gerekli
            if birikim > ayarlar.BIRIKIM_ESIGI:
                adaylar.append(("TOPLAMA", min(birikim, ayarlar.KAMYONET_KAPASITE)))
            if d.batarya < sarj_siniri and d.mevcut > 0:
                adaylar.append(("ŞARJ", min(d.mevcut, ayarlar.SARJ_KAPASITE)))
            for tur, adet in adaylar:
                if (d.bolge, tur) not in acik:
                    liste.append((d.hazir_saat, -adet, tur, d.bolge, adet))
        liste.sort()
        return [(tur, bolge, adet) for _, _, tur, bolge, adet in liste]

    def _otomatik_adim(self) -> int:
        """İhtiyaçlar için görev açar; en yakın müsait çalışana atanır, yoksa bekler. Açılan görev sayısı."""
        ihtiyaclar = self._ihtiyaclar()
        for tur, bolge, adet in ihtiyaclar:
            self.gorev_olustur(bolge, tur, adet, kaynak="otomatik", ilgili_uyari_id=f"otomatik-{bolge}-{tur}")
        return len(ihtiyaclar)

    def _talep_adimi(self, saat: int) -> None:
        for d in self.bolgeler.values():
            oran = d.tahmin * d.saat_payi[saat] / 60          # bu dakikadaki beklenen kiralama
            if oran <= 0:
                continue
            if d.arac > 0:
                tuketim = oran * d.ort_mesafe_km / ayarlar.BATARYA_MENZIL_KM * 100
                d.batarya = max(0.0, d.batarya - tuketim / max(d.arac, 1.0))
            d.arac = max(0.0, d.arac + d.net_akis_orani * oran)

    def _gorev_adimi(self, g: Gorev, c: Calisan) -> None:
        if g.durum == "atandı":
            g.durum = "yolda"
        if g.islem_bitis is not None:                         # depoda ya da bölgede çalışıyor
            if self.saat < g.islem_bitis:
                return
            g.islem_bitis = None
            if g.asamalar[0] == "depo":
                if g.tur == "TOPLAMA":
                    c.yuk = 0
                else:
                    c.yuk = c.kapasite
                g.asamalar.pop(0)
                g.durum, g.asama, c.durum = "yolda", "Bölgeye gidiyor", "yolda"
            else:
                self._tamamla(g, c)
            return

        hedef = self._hedef(g)
        adim_km = ayarlar.CALISAN_HIZ_KMH / 60
        kalan = mesafe_km(c.konum, hedef)
        if kalan > adim_km:
            k = adim_km / kalan
            c.konum = [c.konum[0] + (hedef[0] - c.konum[0]) * k, c.konum[1] + (hedef[1] - c.konum[1]) * k]
            return

        c.konum = [hedef[0], hedef[1]]
        c.durum = "görevde"
        if g.asamalar[0] == "depo":
            g.islem_suresi_dk = ayarlar.DEPO_ISLEM_DK
            g.asama = "Depoda boşaltıyor" if g.tur == "TOPLAMA" else "Depoda yükleniyor"
        else:
            g.durum = "uygulanıyor"
            g.islem_suresi_dk = ayarlar.GOREV_SABIT_DK + g.adet * ayarlar.GOREV_BIRIM_DK
            g.asama = "Bölgede çalışıyor"
        g.islem_bitis = self.saat + timedelta(minutes=math.ceil(g.islem_suresi_dk))

    def _uyarilari_denetle(self) -> None:
        sarj_siniri = ayarlar.SARJ_ESIGI + ayarlar.BATARYA_UYARI_PAYI
        for d in self.bolgeler.values():
            if d.eksik and not d.eksik_uyarildi:
                sure = (f"{d.hazir_saat:02d}:00’a kadar takviye gerekli" if self.saat.hour < d.hazir_saat
                        else f"hazır olma saati ({d.hazir_saat:02d}:00) geçti, hemen takviye gerekli")
                self._olay("UYARI", f"Bölge {d.bolge}: {d.eksik} araç eksik",
                           f"{d.mevcut}/{d.gerekli} araç var; {sure}.", bolge=d.bolge)
            d.eksik_uyarildi = d.eksik > 0
            dusuk = d.batarya < sarj_siniri and d.mevcut > 0
            if dusuk and not d.sarj_uyarildi:
                self._olay("UYARI", f"Bölge {d.bolge}: batarya düşük",
                           f"Ortalama batarya %{d.batarya:.0f}; batarya değişimi planlayın.", bolge=d.bolge)
            d.sarj_uyarildi = dusuk

    # --- Genel arayüz (kilitli) -------------------------------------------------------
    def ilerle(self, dakika: float) -> None:
        with self.kilit:
            self._dakika_birikimi += dakika
            while self._dakika_birikimi >= 1:
                self._dakika_birikimi -= 1
                self._adim()

    def canli_ilerle(self, simdi: datetime) -> None:
        """Canlı mod: saha saatini gerçek saate yetiştirir (dakika dakika)."""
        with self.kilit:
            fark = int((simdi - self.saat).total_seconds() // 60)
            if fark > ayarlar.CANLI_TELAFI_SINIRI_DK:  # uzun kesinti: aradaki günleri oynatma
                self.saat = simdi - timedelta(minutes=ayarlar.CANLI_TELAFI_SINIRI_DK)
                fark = ayarlar.CANLI_TELAFI_SINIRI_DK
            for _ in range(max(0, fark)):
                self._adim()

    def plan_ayarla(self, plan: dict) -> None:
        """Yeni plan (senaryo ya da gün değişimi): hedefler güncellenir, sahadaki durum korunur."""
        with self.kilit:
            if date.fromisoformat(plan["tarih"]) == self.tarih:
                self._plan_uygula(plan)
                self.gun_degisti = False

    def ayarla(self, *, hiz: float | None = None, duraklat: bool | None = None) -> None:
        with self.kilit:
            if hiz is not None:
                lo, hi = ayarlar.SIM_HIZ_ARALIGI
                if not lo <= hiz <= hi:
                    raise SimHatasi(f"Hız çarpanı {lo:g}–{hi:g} arasında olmalı.", 422)
                self.hiz = float(hiz)
                self.canli = False   # hız seçmek sunum moduna geçirir
            if duraklat is not None:
                self.duraklatildi = bool(duraklat)

    def otomatik_ayarla(self, acik: bool) -> dict:
        with self.kilit:
            if acik == self.otomatik:
                return self.durum_json()
            self.otomatik = acik
            if acik:
                self._olay("SİMÜLASYON", "Otomatik mod açıldı",
                           f"Sistem her {ayarlar.OTOMATIK_ARALIK_DK} dakikada plan ile bölgeleri karşılaştırıp "
                           "görev açıyor ve en yakın müsait çalışana atıyor.")
                self._otomatik_adim()
            else:
                self._olay("SİMÜLASYON", "Otomatik mod kapandı", "Açık görevler sürüyor; yeni görevleri yönetici oluşturacak.")
            return self.durum_json()

    def mevcut_araclar(self) -> dict[int, int]:
        with self.kilit:
            return {b: d.mevcut for b, d in self.bolgeler.items()}

    def gorev_olustur(self, bolge: int, tur: str, adet: int, calisan_id: int | None = None,
                      kaynak: str = "manuel", ilgili_uyari_id: str | None = None) -> dict:
        with self.kilit:
            if bolge not in self.bolgeler:
                raise SimHatasi(f"Bölge {bolge} yok.", 404)
            if tur not in GOREV_ROLU:
                raise SimHatasi(f"Görev türü {', '.join(GOREV_ROLU)} olmalı.", 422)
            sinir = ayarlar.SARJ_KAPASITE if tur == "ŞARJ" else ayarlar.KAMYONET_KAPASITE
            if not 1 <= adet <= sinir:
                raise SimHatasi(f"{tur} için adet 1–{sinir} arasında olmalı.", 422)
            calisan = None
            if calisan_id is not None:
                calisan = self._calisan(calisan_id)
                if calisan.rol != GOREV_ROLU[tur]:
                    raise SimHatasi(f"{calisan.ad} {calisan.rol} ekibinde; {tur} görevi {GOREV_ROLU[tur]} ekibine verilir.")
                if calisan.durum != "müsait":
                    raise SimHatasi(f"{calisan.ad} şu an {calisan.durum}; başka bir çalışan seçin ya da boş bırakın.", 409)

            d = self.bolgeler[bolge]
            son = datetime.combine(self.saat.date(), time(d.hazir_saat))
            if son <= self.saat:  # bugünün hazır olma saati geçtiyse bir saat süre ver
                son = self.saat.replace(second=0, microsecond=0) + timedelta(hours=1)
            g = Gorev(self._sonraki_gorev_id, tur, bolge, int(adet), self.saat, son, kaynak, ilgili_uyari_id)
            self._sonraki_gorev_id += 1
            self.gorevler[g.id] = g

            if calisan is None:
                adaylar = self._musait_adaylar(tur, bolge)
                calisan = adaylar[0][1] if adaylar else None
            if calisan:
                self._ata(g, calisan)
            else:
                self._olay("UYARI", f"Görev bekliyor: Bölge {bolge}",
                           f"{adet} {GOREV_ADI[tur]} için müsait {GOREV_ROLU[tur]} çalışanı yok; ilk boşalan atanacak.",
                           gorev_id=g.id, bolge=bolge)
            return self._gorev_json(g)

    def gorev_guncelle(self, gorev_id: int, *, durum: str | None = None, calisan_id: int | None = None) -> dict:
        with self.kilit:
            g = self.gorevler.get(gorev_id)
            if g is None:
                raise SimHatasi(f"Görev {gorev_id} yok.", 404)
            if g.durum in ("tamamlandı", "iptal"):
                raise SimHatasi(f"Görev {gorev_id} zaten {g.durum}.", 409)
            if durum is not None and durum != "iptal":
                raise SimHatasi("Elle yalnızca 'iptal' durumuna geçilebilir; diğer durumları simülasyon yönetir.", 422)

            if durum == "iptal":
                self._serbest_birak(g, "Görev iptal edildi", f"Bölge {g.bolge}: {g.adet} {GOREV_ADI[g.tur]} iptal edildi.")
                g.durum, g.bitis, g.asama, g.islem_bitis = "iptal", self.saat, "İptal edildi", None
                self._olay("GÖREV_İPTAL", f"Görev iptal: Bölge {g.bolge}", f"{g.adet} {GOREV_ADI[g.tur]} iptal edildi.",
                           calisan_id=g.calisan_id, gorev_id=g.id, bolge=g.bolge)
            elif calisan_id is not None and calisan_id != g.calisan_id:
                yeni = self._calisan(calisan_id)
                if yeni.rol != GOREV_ROLU[g.tur]:
                    raise SimHatasi(f"{yeni.ad} {yeni.rol} ekibinde; bu görev {GOREV_ROLU[g.tur]} ekibine verilir.")
                if yeni.durum != "müsait":
                    raise SimHatasi(f"{yeni.ad} şu an {yeni.durum}.", 409)
                self._serbest_birak(g, "Görev devredildi", f"Bölge {g.bolge} görevi {yeni.ad}’a devredildi.")
                g.islem_bitis = None
                self._ata(g, yeni)
            return self._gorev_json(g)

    def _serbest_birak(self, g: Gorev, baslik: str, mesaj: str) -> None:
        if g.calisan_id is None or g.durum not in AKTIF_DURUMLAR:
            return
        c = self.calisanlar[g.calisan_id]
        c.durum, c.aktif_gorev_id = "müsait", None
        self._bildir(c, baslik, mesaj, g.id)

    def _calisan(self, calisan_id: int) -> Calisan:
        c = self.calisanlar.get(calisan_id)
        if c is None:
            raise SimHatasi(f"Çalışan {calisan_id} yok.", 404)
        return c

    def oneri(self, bolge: int, tur: str) -> dict | None:
        """Yeni görev formu için en yakın müsait çalışan."""
        with self.kilit:
            if bolge not in self.bolgeler:
                raise SimHatasi(f"Bölge {bolge} yok.", 404)
            if tur not in GOREV_ROLU:
                raise SimHatasi(f"Görev türü {', '.join(GOREV_ROLU)} olmalı.", 422)
            adaylar = self._musait_adaylar(tur, bolge)
            if not adaylar:
                return None
            km, c = adaylar[0]
            return {"calisan_id": c.id, "ad": c.ad, "mesafe_km": round(km, 2),
                    "varis_dk": round(km / ayarlar.CALISAN_HIZ_KMH * 60)}

    # --- JSON ------------------------------------------------------------------------
    def _gorev_json(self, g: Gorev) -> dict:
        c = self.calisanlar.get(g.calisan_id) if g.calisan_id else None
        kalan = self._kalan_km(c, g) if c else 0.0
        if g.durum == "tamamlandı":
            ilerleme = 1.0
        elif g.durum in ("bekliyor", "iptal") or not c:
            ilerleme = 0.0
        else:
            yol = 1 - kalan / g.rota_km if g.rota_km > 0 else 1.0
            ilerleme = 0.85 * max(0.0, min(1.0, yol))
            if g.durum == "uygulanıyor" and g.islem_bitis and g.islem_suresi_dk:
                kalan_dk = (g.islem_bitis - self.saat).total_seconds() / 60
                ilerleme = 0.85 + 0.15 * max(0.0, min(1.0, 1 - kalan_dk / g.islem_suresi_dk))
        eta = None
        if g.durum in AKTIF_DURUMLAR and c:
            eta_dk = kalan / ayarlar.CALISAN_HIZ_KMH * 60
            if g.islem_bitis:
                eta_dk += max(0.0, (g.islem_bitis - self.saat).total_seconds() / 60)
            if g.asamalar and g.asamalar[0] == "depo" and not g.islem_bitis:
                eta_dk += ayarlar.DEPO_ISLEM_DK
            if g.durum != "uygulanıyor":
                eta_dk += ayarlar.GOREV_SABIT_DK + g.adet * ayarlar.GOREV_BIRIM_DK
            eta = _iso(self.saat + timedelta(minutes=math.ceil(eta_dk)))
        return {
            "id": g.id, "tur": g.tur, "bolge": g.bolge, "adet": g.adet, "durum": g.durum, "asama": g.asama,
            "calisan_id": g.calisan_id, "calisan_ad": c.ad if c else None,
            "olusturma": _iso(g.olusturma), "atama": _iso(g.atama), "son_saat": _iso(g.son_saat),
            "bitis": _iso(g.bitis), "tahmini_bitis": eta,
            "gecikiyor": g.durum not in ("tamamlandı", "iptal") and self.saat > g.son_saat,
            "kaynak": g.kaynak, "ilgili_uyari_id": g.ilgili_uyari_id,
            "depo_ugragi": bool(g.asamalar and g.asamalar[0] == "depo"),
            "ilerleme": round(ilerleme, 3), "kalan_km": round(kalan, 2), "uygulanan": g.uygulanan,
        }

    def _calisan_json(self, c: Calisan) -> dict:
        g = self.gorevler.get(c.aktif_gorev_id) if c.aktif_gorev_id else None
        hedef = list(self._hedef(g)) if g and g.durum in ("atandı", "yolda") and g.islem_bitis is None else None
        return {
            "id": c.id, "ad": c.ad, "rol": c.rol, "konum": [round(c.konum[0], 6), round(c.konum[1], 6)],
            "durum": c.durum, "kapasite": c.kapasite, "yuk": c.yuk,
            "aktif_gorev_id": c.aktif_gorev_id,
            "aktif_gorev": self._gorev_json(g) if g else None,
            "hedef": hedef,
            "kalan_km": round(self._kalan_km(c, g), 2) if g else None,
            "mola_bitis": _iso(c.mola_bitis),
            "bildirim_sayisi": len(c.bildirimler),
        }

    def calisanlar_json(self) -> list[dict]:
        with self.kilit:
            return [self._calisan_json(c) for c in self.calisanlar.values()]

    def calisan_json(self, calisan_id: int) -> dict:
        with self.kilit:
            return self._calisan_json(self._calisan(calisan_id))

    def bildirimler_json(self, calisan_id: int) -> list[dict]:
        with self.kilit:
            return list(reversed(self._calisan(calisan_id).bildirimler))

    def gorevler_json(self, durum: str | None = None) -> list[dict]:
        with self.kilit:
            secili = None
            if durum:
                secili = set()
                for parca in durum.split(","):
                    parca = parca.strip()
                    if parca in DURUM_GRUPLARI:
                        secili.update(DURUM_GRUPLARI[parca])
                    elif parca in GOREV_DURUMLARI:
                        secili.add(parca)
                    else:
                        raise SimHatasi(f"Bilinmeyen durum '{parca}'. Geçerli: {', '.join([*DURUM_GRUPLARI, *GOREV_DURUMLARI])}", 422)
            liste = [g for g in self.gorevler.values() if secili is None or g.durum in secili]
            liste.sort(key=lambda g: (g.durum in ("tamamlandı", "iptal"), -(g.bitis or g.olusturma).timestamp()
                                      if g.durum in ("tamamlandı", "iptal") else g.son_saat.timestamp(), g.id))
            return [self._gorev_json(g) for g in liste]

    def gorev_json(self, gorev_id: int) -> dict:
        with self.kilit:
            g = self.gorevler.get(gorev_id)
            if g is None:
                raise SimHatasi(f"Görev {gorev_id} yok.", 404)
            return self._gorev_json(g)

    def olaylar_json(self, sonra: int = 0, calisan_id: int | None = None) -> list[dict]:
        with self.kilit:
            return [o for o in self.olaylar if o["id"] > sonra and (calisan_id is None or o["calisan_id"] == calisan_id)]

    def durum_json(self) -> dict:
        with self.kilit:
            say = lambda liste, alan: {k: sum(1 for x in liste if getattr(x, alan) == k) for k in sorted({getattr(x, alan) for x in liste})}  # noqa: E731
            return {
                "tarih": self.tarih.isoformat(),
                "saat": _iso(self.saat),
                "saat_metni": _hhmm(self.saat),
                "canli": self.canli,
                "hiz_carpani": self.hiz,
                "duraklatildi": self.duraklatildi,
                "otomatik": self.otomatik,
                "depo": list(self.depo),
                "son_olay_id": self.son_olay_id,
                "calisan_durumlari": say(list(self.calisanlar.values()), "durum"),
                "gorev_durumlari": say(list(self.gorevler.values()), "durum"),
                "bolgeler": [d.json() for d in sorted(self.bolgeler.values(), key=lambda d: d.bolge)],
            }
