"""Bisiklet filosu ve saha ekibi: 118 gerçek istasyon, numaralı bisikletler, yolculuklar, görevler.

Talep modelden gelir: bölgenin günlük tahmini (Random Forest, gerçek hava) × bölgenin saat profili ×
istasyonun bölgedeki kullanım payı = istasyondan dakika başına beklenen kalkış. Varış istasyonu
istasyonun dönüş oranı ve uzaklığa göre seçilir; böylece boşalan ve dolan istasyonlar kendiliğinden
oluşur. Bisiklet yoksa talep "karşılanamadı" sayılır.

Zaman dakika dakika ilerler (`ilerle` / `canli_ilerle`). Uç noktalar eş zamanlı çağrılabildiği için
genel metotlar kilitlidir. `kaydet()` / `Saha.yukle()` durumu JSON'a yazar ve geri okur.
"""

from __future__ import annotations

import math
import random
import threading
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from . import ayarlar
from .veri import Veri

KAYIT_SURUMU = 1

DAGITIM, BAKIM = "dağıtım", "bakım"
GOREV_ROLU = {"TAKVİYE": DAGITIM, "TOPLAMA": DAGITIM, "BAKIM": BAKIM}
GOREV_ADI = {"TAKVİYE": "bisiklet takviyesi", "TOPLAMA": "bisiklet toplama", "BAKIM": "arıza bakımı"}
AKTIF_DURUMLAR = ("atandı", "yolda", "uygulanıyor")
DURUM_GRUPLARI = {
    "aktif": AKTIF_DURUMLAR,
    "bekleyen": ("bekliyor",),
    "tamamlanan": ("tamamlandı", "iptal"),
}
GOREV_DURUMLARI = ("bekliyor", *AKTIF_DURUMLAR, "tamamlandı", "iptal")

# Ad, rol (4 dağıtım kamyoneti + 3 bakım teknisyeni)
EKIP = [
    ("Ahmet Yılmaz", DAGITIM),
    ("Elif Kaya", BAKIM),
    ("Mehmet Demir", DAGITIM),
    ("Zeynep Çelik", BAKIM),
    ("Mustafa Şahin", DAGITIM),
    ("Ayşe Arslan", DAGITIM),
    ("Emre Koç", BAKIM),
]


class SahaHatasi(Exception):
    """Kullanıcıya gösterilecek doğrulama hatası; `kod` HTTP durum kodu olarak kullanılır."""

    def __init__(self, mesaj: str, kod: int = 400):
        super().__init__(mesaj)
        self.mesaj, self.kod = mesaj, kod


def mesafe_km(a, b) -> float:
    """Haversine mesafesi (km)."""
    r = 6371.0
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def _iso(t: datetime | None) -> str | None:
    return t.isoformat(timespec="minutes") if t else None


def _dt(s: str | None) -> datetime | None:
    return datetime.fromisoformat(s) if s else None


def _hhmm(t: datetime) -> str:
    return t.strftime("%H:%M")


def kisa_ad(ad: str) -> str:
    """"KON 1011 - Kültür Park Yürüyüş Alanı" → "Kültür Park Yürüyüş Alanı"."""
    return ad.split(" - ", 1)[-1].strip()


def _paylastir(toplam: int, agirliklar: dict[str, float], ust: dict[str, int]) -> dict[str, int]:
    """`toplam`ı ağırlıklara göre tam sayılara böler (en büyük kalan), her anahtar `ust` ile sınırlı."""
    sonuc = {k: 0 for k in agirliklar}
    kalan = toplam
    while kalan > 0:
        acik = {k: w for k, w in agirliklar.items() if sonuc[k] < ust[k] and w > 0}
        if not acik:
            break
        t = sum(acik.values())
        paylar = {k: kalan * w / t for k, w in acik.items()}
        verilen = 0
        for k, p in paylar.items():
            n = min(int(p), ust[k] - sonuc[k])
            sonuc[k] += n
            verilen += n
        if verilen == 0:  # kalanlar küçük: en büyük kesirlilere birer birer
            for k in sorted(acik, key=lambda k: (-(paylar[k] - int(paylar[k])), k))[:kalan]:
                sonuc[k] += 1
                verilen += 1
        kalan -= verilen
    return sonuc


# --- Durum nesneleri --------------------------------------------------------------------
@dataclass
class Istasyon:
    kod: str
    ad: str
    bolge: int
    konum: tuple[float, float]
    yuva: int
    pay: float                 # bölgedeki talep payı (günlük ortalama kiralamadan)
    gunluk_ort: float
    donus_orani: float
    sure_medyan: float
    mesafe_medyan: float
    bisikletler: list[str] = field(default_factory=list)   # yuvadaki bisikletler (arızalılar dahil)
    hedef: int = 0             # bugünün planına göre bulunması gereken kiralanabilir bisiklet
    bugun_kiralama: int = 0
    bugun_karsilanamayan: int = 0
    bos_uyarildi: bool = False
    dolu_uyarildi: bool = False


@dataclass
class Bisiklet:
    id: str
    durum: str = "istasyonda"       # istasyonda | yolculukta | kamyonette | depoda
    istasyon: str | None = None
    arizali: bool = False
    varis: datetime | None = None   # yolculuktaysa
    hedef_istasyon: str | None = None
    yolculuk_sayisi: int = 0


@dataclass
class BolgePlani:
    bolge: int
    ad: str
    merkez: tuple[float, float]
    tahmin: float = 0.0
    gerekli: int = 0
    hazir_saat: int = 12
    saat_payi: list[float] = field(default_factory=lambda: [1 / 24] * 24)


@dataclass
class Calisan:
    id: int
    ad: str
    rol: str
    konum: list[float]
    kapasite: int                                   # dağıtım: kamyonet; bakım: 0
    kasa: list[str] = field(default_factory=list)   # kamyonetteki bisikletler
    durum: str = "müsait"                           # müsait | yolda | görevde | mola
    aktif_gorev_id: int | None = None
    mola_bitis: datetime | None = None
    bildirimler: list[dict] = field(default_factory=list)


@dataclass
class Gorev:
    id: int
    tur: str
    istasyon: str
    bolge: int
    adet: int
    olusturma: datetime
    son_saat: datetime
    kaynak: str = "manuel"
    calisan_id: int | None = None
    durum: str = "bekliyor"
    asamalar: list[str] = field(default_factory=list)   # kalan duraklar: "depo" / "istasyon"
    asama: str = "Çalışan bekleniyor"
    islem_bitis: datetime | None = None
    islem_suresi_dk: float = 0.0
    rota_km: float = 0.0
    atama: datetime | None = None
    bitis: datetime | None = None
    uygulanan: int | None = None


# --- Saha ---------------------------------------------------------------------------------
class Saha:
    def __init__(self, veri: Veri, plan: dict, *, talep: bool = True, tohum: int = ayarlar.TOHUM,
                 hiz: float = ayarlar.SUNUM_VARSAYILAN_HIZ, olay_baslangic_id: int = 0,
                 baslangic: datetime | None = None, canli: bool = False, kayit: dict | None = None):
        """`canli`: saat gerçek saate bağlı (`canli_ilerle`); değilse sunum modudur ve her gerçek
        saniyede `hiz` dakika ilerler. `kayit` verilirse durum oradan yüklenir (bkz. `kaydet`)."""
        self.kilit = threading.RLock()
        self.veri = veri
        self.talep = talep          # testlerde kapatılır: yolculuklar bisiklet sayılarını değiştirmesin
        self.rng = random.Random(tohum)
        self.tarih = date.fromisoformat(plan["tarih"])
        self.saat = baslangic or datetime.combine(self.tarih, time(ayarlar.SUNUM_BASLANGIC_SAATI))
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
        self.depo_konum = ayarlar.DEPO_KONUM
        self.depo: list[str] = []
        self.bisikletler: dict[str, Bisiklet] = {}
        self.saatlik_kiralama = [0] * 24       # bugün gerçekleşen, saat saat
        self.bugun_karsilanamayan = 0

        self._istasyonlari_kur()
        self.bolgeler: dict[int, BolgePlani] = {}
        profiller = {int(p["bolge"]): p for p in veri.bolge_profilleri.to_dict("records")}
        for b in plan["bolgeler"]:
            p = profiller[b["bolge"]]
            self.bolgeler[b["bolge"]] = BolgePlani(b["bolge"], kisa_ad(str(p["ornek_istasyon"])),
                                                   (float(b["merkez"][0]), float(b["merkez"][1])))
        self._plan_uygula(plan)

        if kayit is not None:
            self._yukle(kayit)
            return
        self._filoyu_kur()
        self._calisanlari_olustur()
        self._gunun_plani(plan)
        n_ist = sum(1 for s in self.istasyonlar.values() if s.bisikletler)
        if canli:
            self._olay("SİSTEM", "Filo takibi başladı",
                       f"{len(self.bisikletler)} bisiklet · {n_ist} istasyonda · {len(self.calisanlar)} çalışan sahada")
        else:
            self._olay("SİSTEM", "Sunum modu: gün başladı",
                       f"{self.tarih.strftime('%d.%m.%Y')} {_hhmm(self.saat)} · saat hızlı akıyor · {len(self.bisikletler)} bisiklet")
        self._uyarilari_denetle()

    # --- Kurulum -------------------------------------------------------------------------
    def _istasyonlari_kur(self) -> None:
        df = self.veri.istasyonlar
        df = df[df["bolge"].notna()]
        toplam = {int(b): float(t) for b, t in df.groupby("bolge")["gunluk_ort"].sum().items()}
        self.istasyonlar: dict[str, Istasyon] = {}
        for r in df.itertuples(index=False):
            yuva = int(min(ayarlar.YUVA_MAX, max(ayarlar.YUVA_MIN, ayarlar.YUVA_MIN + round(ayarlar.YUVA_KAT * r.gunluk_ort))))
            self.istasyonlar[r.istasyon_kod] = Istasyon(
                kod=r.istasyon_kod, ad=kisa_ad(r.ad), bolge=int(r.bolge), konum=(float(r.enlem), float(r.boylam)),
                yuva=yuva, pay=float(r.gunluk_ort) / max(toplam[int(r.bolge)], 1e-9), gunluk_ort=float(r.gunluk_ort),
                donus_orani=float(r.donus_orani), sure_medyan=float(r.sure_medyan),
                mesafe_medyan=max(0.3, float(r.mesafe_medyan)),
            )
        # Varış seçimi için: her istasyondan diğerlerine ağırlık (popülerlik × uzaklıkla azalma)
        self._varis: dict[str, tuple[list[str], list[float]]] = {}
        self._yakinlar: dict[str, list[str]] = {}
        for s in self.istasyonlar.values():
            digerleri = [t for t in self.istasyonlar.values() if t.kod != s.kod]
            mesafeler = {t.kod: mesafe_km(s.konum, t.konum) for t in digerleri}
            self._varis[s.kod] = ([t.kod for t in digerleri],
                                  [t.gunluk_ort * math.exp(-mesafeler[t.kod] / s.mesafe_medyan) + 1e-6 for t in digerleri])
            self._yakinlar[s.kod] = sorted(mesafeler, key=mesafeler.get)

    def _plan_uygula(self, plan: dict) -> None:
        """Bölge hedefleri plandan; istasyon hedefleri bölgenin gerekli bisikletinin paylara bölünmesi."""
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
            ist = {s.kod: s for s in self.istasyonlar.values() if s.bolge == d.bolge}
            hedefler = _paylastir(d.gerekli, {k: s.pay for k, s in ist.items()}, {k: s.yuva - 1 for k, s in ist.items()})
            for k, n in hedefler.items():
                ist[k].hedef = n

    def _filoyu_kur(self) -> None:
        """İlk kurulum: önce istasyon hedefleri, kalan bisikletler kullanım payına göre; bir kısmı depoda."""
        n = ayarlar.FILO_BISIKLET
        for i in range(1, n + 1):
            self.bisikletler[f"KNY-{i:03d}"] = Bisiklet(f"KNY-{i:03d}")
        sirali = list(self.bisikletler)
        self.rng.shuffle(sirali)
        sahada = n - ayarlar.DEPO_YEDEK
        # Her istasyona en az 1 (ya da hedefi kadar), kalan bisikletler kullanım payına göre
        dagilim = {s.kod: min(max(s.hedef, 1), s.yuva - ayarlar.DOLU_BOS_YUVA - 1) for s in self.istasyonlar.values()}
        kalan = sahada - sum(dagilim.values())
        ek = _paylastir(max(0, kalan), {s.kod: s.gunluk_ort for s in self.istasyonlar.values()},
                        {s.kod: max(0, s.yuva - ayarlar.DOLU_BOS_YUVA - 1 - dagilim[s.kod]) for s in self.istasyonlar.values()})
        it = iter(sirali)
        for kod, s in sorted(self.istasyonlar.items(), key=lambda x: -x[1].hedef):
            for _ in range(dagilim[kod] + ek[kod]):
                bid = next(it, None)
                if bid is None:
                    break
                b = self.bisikletler[bid]
                b.durum, b.istasyon = "istasyonda", kod
                s.bisikletler.append(b.id)
        for bid in it:
            self.bisikletler[bid].durum = "depoda"
            self.depo.append(bid)
        # Bakım bekleyen birkaç bisiklet: hedefi olmayan istasyonlardan
        adaylar = [b for b in self.bisikletler.values() if b.istasyon and self.istasyonlar[b.istasyon].hedef == 0]
        for b in self.rng.sample(adaylar, min(ayarlar.BASLANGIC_ARIZALI, len(adaylar))):
            b.arizali = True

    def _calisanlari_olustur(self) -> None:
        # Başlangıçta her çalışan bir bölgenin en işlek istasyonunun yanında
        merkezler = []
        for d in sorted(self.bolgeler.values(), key=lambda d: -d.tahmin):
            ist = max((s for s in self.istasyonlar.values() if s.bolge == d.bolge), key=lambda s: s.gunluk_ort)
            merkezler.append(ist.kod)
        self.calisanlar: dict[int, Calisan] = {}
        for i, (ad, rol) in enumerate(EKIP, start=1):
            m = self._calisma_noktasi(merkezler[(i - 1) % len(merkezler)], i) if merkezler else self.depo_konum
            konum = [m[0] + self.rng.gauss(0, 0.0006), m[1] + self.rng.gauss(0, 0.0008)]
            kapasite = ayarlar.KAMYONET_KAPASITE if rol == DAGITIM else 0
            c = Calisan(i, ad, rol, konum, kapasite)
            if rol == DAGITIM:  # kamyonetler depodan birkaç bisikletle çıkar
                for _ in range(min(ayarlar.KAMYONET_BASLANGIC_YUK, len(self.depo))):
                    bid = self.depo.pop()
                    self.bisikletler[bid].durum = "kamyonette"
                    c.kasa.append(bid)
            self.calisanlar[i] = c
        molada = self.calisanlar[len(EKIP) - 1]
        molada.durum = "mola"
        molada.mola_bitis = self.saat + timedelta(minutes=ayarlar.MOLA_DK)

    def _gunun_plani(self, plan: dict) -> None:
        """Vardiya başında her çalışana günün özeti gider."""
        sehir = plan.get("sehir", {})
        bos = [s for s in self.istasyonlar.values() if s.hedef and self._kiralanabilir(s) < s.hedef]
        ariza = [s for s in self.istasyonlar.values() if self._arizali(s)]
        for c in self.calisanlar.values():
            if c.rol == DAGITIM:
                is_ = (f"Takviye bekleyen istasyon: {len(bos)} (ör. {bos[0].ad})." if bos
                       else "Şu an takviye bekleyen istasyon yok.")
            else:
                is_ = (f"Arıza bildirimi olan istasyon: {len(ariza)} (ör. {ariza[0].ad})." if ariza
                       else "Şu an arıza bildirimi yok.")
            mola = f" Molan {_hhmm(c.mola_bitis)}’de bitiyor." if c.mola_bitis else ""
            self._bildir(c, "Günün planı",
                         f"Bugün {plan.get('gun_tipi', '')}: model ≈{round(sehir.get('toplam_tahmin', 0))} kiralama bekliyor. {is_}{mola}")

    # --- Yardımcılar ------------------------------------------------------------------------
    def _kiralanabilir(self, s: Istasyon) -> int:
        return sum(1 for b in s.bisikletler if not self.bisikletler[b].arizali)

    def _arizali(self, s: Istasyon) -> int:
        return sum(1 for b in s.bisikletler if self.bisikletler[b].arizali)

    def _bos_yuva(self, s: Istasyon) -> int:
        return s.yuva - len(s.bisikletler)

    def _istasyon_durumu(self, s: Istasyon) -> str:
        k = self._kiralanabilir(s)
        if self._bos_yuva(s) <= ayarlar.DOLU_BOS_YUVA:
            return "dolu"
        if k == 0:
            return "boş"
        if k < s.hedef:
            return "az"
        return "dengede"

    def _olay(self, tur: str, baslik: str, mesaj: str, *, calisan_id: int | None = None,
              gorev_id: int | None = None, bolge: int | None = None, istasyon: str | None = None) -> dict:
        self.son_olay_id += 1
        olay = {"id": self.son_olay_id, "zaman": _iso(self.saat), "tur": tur, "baslik": baslik, "mesaj": mesaj,
                "calisan_id": calisan_id, "gorev_id": gorev_id, "bolge": bolge, "istasyon": istasyon}
        self.olaylar.append(olay)
        del self.olaylar[:-ayarlar.OLAY_SAKLAMA]
        return olay

    def _bildir(self, c: Calisan, baslik: str, mesaj: str, gorev_id: int | None = None) -> None:
        """Çalışanın telefonuna giden bildirim ("çalışan gözünden" ekranı)."""
        c.bildirimler.append({"id": (c.bildirimler[-1]["id"] + 1) if c.bildirimler else 1, "zaman": _iso(self.saat),
                              "baslik": baslik, "mesaj": mesaj, "gorev_id": gorev_id})
        del c.bildirimler[:-ayarlar.BILDIRIM_SAKLAMA]

    # --- Yolculuklar -------------------------------------------------------------------------
    def _poisson(self, oran: float) -> int:
        if oran <= 0:
            return 0
        esik, k, p = math.exp(-oran), 0, 1.0
        while True:
            p *= self.rng.random()
            if p <= esik:
                return k
            k += 1

    def _talep_adimi(self, saat: int) -> None:
        for s in self.istasyonlar.values():
            d = self.bolgeler[s.bolge]
            for _ in range(self._poisson(d.tahmin * d.saat_payi[saat] * s.pay / 60)):
                kalkis = s if self._kiralanabilir(s) else self._yakin_dolu(s)
                if kalkis is None:   # yakında da bisiklet yok: talep kaybolur
                    s.bugun_karsilanamayan += 1
                    self.bugun_karsilanamayan += 1
                    continue
                uygun = [b for b in kalkis.bisikletler if not self.bisikletler[b].arizali]
                self._yolculuk_baslat(kalkis, self.bisikletler[self.rng.choice(uygun)], saat)

    def _yakin_dolu(self, s: Istasyon) -> Istasyon | None:
        """Yürüme mesafesindeki (YURUME_KM) en yakın, kiralanabilir bisikleti olan istasyon."""
        for kod in self._yakinlar[s.kod]:
            t = self.istasyonlar[kod]
            if mesafe_km(s.konum, t.konum) > ayarlar.YURUME_KM:
                return None
            if self._kiralanabilir(t):
                return t
        return None

    def _yolculuk_baslat(self, s: Istasyon, b: Bisiklet, saat: int) -> None:
        s.bisikletler.remove(b.id)
        s.bugun_kiralama += 1
        self.saatlik_kiralama[saat] += 1
        if self.rng.random() < s.donus_orani:
            varis = s.kod
        else:
            kodlar, agirlik = self._varis[s.kod]
            varis = self.rng.choices(kodlar, agirlik)[0]
        sure = max(ayarlar.YOLCULUK_MIN_DK, self.rng.lognormvariate(math.log(s.sure_medyan), ayarlar.YOLCULUK_SURE_SAPMA))
        b.durum, b.istasyon, b.hedef_istasyon = "yolculukta", None, varis
        b.varis = self.saat + timedelta(minutes=round(sure))
        b.yolculuk_sayisi += 1

    def _varislar(self) -> None:
        for b in self.bisikletler.values():
            if b.durum != "yolculukta" or b.varis is None or b.varis > self.saat:
                continue
            hedef = self.istasyonlar[b.hedef_istasyon]
            if self._bos_yuva(hedef) <= 0:  # dolu: kullanıcı en yakın boş yuvalı istasyona bırakır
                hedef = next((self.istasyonlar[k] for k in self._yakinlar[hedef.kod]
                              if self._bos_yuva(self.istasyonlar[k]) > 0), hedef)
            hedef.bisikletler.append(b.id)
            b.durum, b.istasyon, b.varis, b.hedef_istasyon = "istasyonda", hedef.kod, None, None
            if self.rng.random() < ayarlar.ARIZA_OLASILIGI:
                b.arizali = True
                self._olay("UYARI", f"Arıza bildirimi: {b.id}",
                           f"{hedef.ad} istasyonunda; kullanıcı arıza bildirdi, bisiklet kiralamaya kapandı.",
                           bolge=hedef.bolge, istasyon=hedef.kod)

    # --- Görev işlemleri -------------------------------------------------------------------------
    def _rota(self, c: Calisan, g: Gorev) -> list[str]:
        if g.tur == "TAKVİYE":
            depo = len(c.kasa) < g.adet
        elif g.tur == "TOPLAMA":
            depo = c.kapasite - len(c.kasa) < g.adet
        else:
            depo = False
        return ["depo", "istasyon"] if depo else ["istasyon"]

    def _calisma_noktasi(self, kod: str, calisan_id: int | None) -> tuple[float, float]:
        """İstasyonun ~120 m güneyinde, çalışana özgü nokta: işaretçiler üst üste binmesin."""
        m = self.istasyonlar[kod].konum
        if calisan_id is None:
            return m
        sira = (calisan_id - 1) - (len(EKIP) - 1) / 2          # -3 … 3
        return (m[0] - 0.0011, m[1] + 0.0007 * sira)

    def _hedef(self, g: Gorev) -> tuple[float, float]:
        if g.asamalar and g.asamalar[0] == "depo":
            return self.depo_konum
        return self._calisma_noktasi(g.istasyon, g.calisan_id)

    def _kalan_km(self, c: Calisan, g: Gorev) -> float:
        if g.durum not in ("atandı", "yolda") or not g.asamalar:
            return 0.0
        km = mesafe_km(c.konum, self._hedef(g))
        if g.asamalar[0] == "depo":
            km += mesafe_km(self.depo_konum, self._calisma_noktasi(g.istasyon, g.calisan_id))
        return km

    def _ata(self, g: Gorev, c: Calisan) -> None:
        g.calisan_id, g.durum, g.atama = c.id, "atandı", self.saat
        g.asamalar = self._rota(c, g)
        g.rota_km = 0.0
        g.rota_km = self._kalan_km(c, g)
        g.asama = "Depoya gidiyor" if g.asamalar[0] == "depo" else "İstasyona gidiyor"
        c.durum, c.aktif_gorev_id = "yolda", g.id
        s = self.istasyonlar[g.istasyon]
        ek = ""
        if g.asamalar[0] == "depo":
            ek = f" Önce depodan {g.adet} bisiklet al." if g.tur == "TAKVİYE" else " Önce depoda kamyoneti boşalt."
        self._bildir(c, f"Yeni görev: {s.ad}",
                     f"{g.adet} {GOREV_ADI[g.tur]} · {s.kod}. {_hhmm(g.son_saat)}’a kadar tamamla.{ek}", g.id)
        oto = " · otomatik" if g.kaynak == "otomatik" else ""
        self._olay("GÖREV_ATANDI", f"Görev atandı: {c.ad}",
                   f"{s.ad}: {g.adet} {GOREV_ADI[g.tur]} · son {_hhmm(g.son_saat)} · {g.rota_km:.1f} km".replace(".", ",") + oto,
                   calisan_id=c.id, gorev_id=g.id, bolge=g.bolge, istasyon=g.istasyon)

    def _musait_adaylar(self, tur: str, kod: str) -> list[tuple[float, Calisan]]:
        hedef = self.istasyonlar[kod].konum
        adaylar = [(mesafe_km(c.konum, hedef), c) for c in self.calisanlar.values()
                   if c.rol == GOREV_ROLU[tur] and c.durum == "müsait"]
        return sorted(adaylar, key=lambda x: x[0])

    def _bekleyenleri_ata(self) -> None:
        bekleyen = sorted((g for g in self.gorevler.values() if g.durum == "bekliyor"),
                          key=lambda g: (g.son_saat, -g.adet, g.id))
        for g in bekleyen:
            adaylar = self._musait_adaylar(g.tur, g.istasyon)
            if adaylar:
                self._ata(g, adaylar[0][1])

    def _uygula(self, g: Gorev, c: Calisan) -> None:
        s = self.istasyonlar[g.istasyon]
        n = 0
        if g.tur == "TAKVİYE":
            n = max(0, min(g.adet, len(c.kasa), self._bos_yuva(s)))
            for _ in range(n):
                b = self.bisikletler[c.kasa.pop()]
                b.durum, b.istasyon = "istasyonda", s.kod
                s.bisikletler.append(b.id)
        elif g.tur == "TOPLAMA":
            # Önce arızalılar, sonra fazla sağlam bisikletler toplanır
            sirali = sorted(s.bisikletler, key=lambda bid: not self.bisikletler[bid].arizali)
            n = max(0, min(g.adet, len(sirali), c.kapasite - len(c.kasa)))
            for bid in sirali[:n]:
                s.bisikletler.remove(bid)
                b = self.bisikletler[bid]
                b.durum, b.istasyon = "kamyonette", None
                c.kasa.append(bid)
        else:  # BAKIM: istasyondaki arızalı bisikletler yerinde onarılır
            arizalilar = [bid for bid in s.bisikletler if self.bisikletler[bid].arizali]
            for bid in arizalilar[:g.adet]:
                self.bisikletler[bid].arizali = False
                n += 1
        g.uygulanan = n

    def _tamamla(self, g: Gorev, c: Calisan) -> None:
        self._uygula(g, c)
        g.durum, g.bitis, g.asama, g.islem_bitis = "tamamlandı", self.saat, "Tamamlandı", None
        c.durum, c.aktif_gorev_id = "müsait", None
        s = self.istasyonlar[g.istasyon]
        eksik_not = f" (istenen {g.adet})" if g.uygulanan != g.adet else ""
        if g.tur == "BAKIM":
            sonuc = f"{g.uygulanan} bisiklet onarıldı{eksik_not}"
        else:
            fiil = "bırakıldı" if g.tur == "TAKVİYE" else "toplandı"
            sonuc = f"{g.uygulanan} bisiklet {fiil}{eksik_not}, istasyonda {self._kiralanabilir(s)}/{s.yuva}"
        gec = " · son saatten sonra" if self.saat > g.son_saat else ""
        self._olay("GÖREV_TAMAMLANDI", f"Görev tamamlandı: {s.ad}", f"{c.ad}: {sonuc}{gec}",
                   calisan_id=c.id, gorev_id=g.id, bolge=g.bolge, istasyon=g.istasyon)
        self._bildir(c, "Görev tamamlandı", f"{s.ad}: {sonuc}. Yeni görev için müsaitsin.", g.id)

    def _gorev_adimi(self, g: Gorev, c: Calisan) -> None:
        if g.durum == "atandı":
            g.durum = "yolda"
        if g.islem_bitis is not None:                         # depoda ya da istasyonda çalışıyor
            if self.saat < g.islem_bitis:
                return
            g.islem_bitis = None
            if g.asamalar[0] == "depo":
                if g.tur == "TOPLAMA":                        # kamyoneti depoya boşalt
                    for bid in c.kasa:
                        self.bisikletler[bid].durum = "depoda"
                    self.depo.extend(c.kasa)
                    c.kasa.clear()
                else:                                         # depodan bisiklet yükle
                    while self.depo and len(c.kasa) < c.kapasite:
                        bid = self.depo.pop()
                        self.bisikletler[bid].durum = "kamyonette"
                        c.kasa.append(bid)
                g.asamalar.pop(0)
                g.durum, g.asama, c.durum = "yolda", "İstasyona gidiyor", "yolda"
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
            birim = ayarlar.BAKIM_BIRIM_DK if g.tur == "BAKIM" else ayarlar.GOREV_BIRIM_DK
            g.islem_suresi_dk = ayarlar.GOREV_SABIT_DK + g.adet * birim
            g.asama = {"TAKVİYE": "Bisikletleri yuvalara takıyor", "TOPLAMA": "Bisikletleri kamyonete yüklüyor",
                       "BAKIM": "Arızalı bisikleti onarıyor"}[g.tur]
        g.islem_bitis = self.saat + timedelta(minutes=math.ceil(g.islem_suresi_dk))

    # --- Zaman adımı ---------------------------------------------------------------------------
    def _adim(self) -> None:
        onceki = self.saat
        if self.talep:   # bu dakikanın kalkışları önceki saate (ve güne) sayılır
            self._talep_adimi(onceki.hour)
        self.saat += timedelta(minutes=1)
        if self.saat.date() != onceki.date():
            self.tarih = self.saat.date()
            self.gun_degisti = True
            self.saatlik_kiralama = [0] * 24
            self.bugun_karsilanamayan = 0
            for s in self.istasyonlar.values():
                s.bugun_kiralama = s.bugun_karsilanamayan = 0
        self._varislar()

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

    def _uyarilari_denetle(self) -> None:
        for s in self.istasyonlar.values():
            k = self._kiralanabilir(s)
            bos = s.hedef > 0 and k == 0
            if bos and not s.bos_uyarildi:
                kayip = f" Bugün {s.bugun_karsilanamayan} talep karşılanamadı." if s.bugun_karsilanamayan else ""
                self._olay("UYARI", f"{s.ad}: bisiklet kalmadı",
                           f"{s.kod} · hedef {s.hedef} bisiklet; takviye gerekli.{kayip}", bolge=s.bolge, istasyon=s.kod)
            s.bos_uyarildi = bos
            dolu = self._bos_yuva(s) <= 0
            if dolu and not s.dolu_uyarildi:
                self._olay("UYARI", f"{s.ad}: yuvalar doldu",
                           f"{s.kod} · {len(s.bisikletler)}/{s.yuva}; iade edilemiyor, toplama gerekli.", bolge=s.bolge, istasyon=s.kod)
            s.dolu_uyarildi = dolu

    # --- Otomatik mod -----------------------------------------------------------------------------
    def _ihtiyaclar(self) -> list[tuple[str, str, int]]:
        """İstasyon durumunu planla karşılaştırır: (tür, istasyon, adet), öncelik sırasıyla.
        Aynı istasyon ve tür için açık görev varsa ihtiyaç üretilmez (tekrar engeli)."""
        acik = {(g.istasyon, g.tur) for g in self.gorevler.values() if g.durum in AKTIF_DURUMLAR or g.durum == "bekliyor"}
        liste: list[tuple[int, int, float, str, str, int]] = []   # (sıra, hazır saat, -talep, tür, kod, adet)
        for s in self.istasyonlar.values():
            d = self.bolgeler[s.bolge]
            k, ariza = self._kiralanabilir(s), self._arizali(s)
            adaylar: list[tuple[int, str, int]] = []
            if s.hedef and k < s.hedef:
                adaylar.append((0, "TAKVİYE", min(s.hedef - k, ayarlar.KAMYONET_KAPASITE)))
            if ariza:
                adaylar.append((1, "BAKIM", ariza))
            if self._bos_yuva(s) <= ayarlar.DOLU_BOS_YUVA:
                fazla = len(s.bisikletler) - max(s.hedef, s.yuva // 2)
                if fazla >= 2:
                    adaylar.append((2, "TOPLAMA", min(fazla, ayarlar.KAMYONET_KAPASITE)))
            for sira, tur, adet in adaylar:
                if (s.kod, tur) not in acik:
                    liste.append((sira, d.hazir_saat, -d.tahmin * s.pay, tur, s.kod, adet))
        liste.sort()
        return [(tur, kod, adet) for *_, tur, kod, adet in liste]

    def _otomatik_adim(self) -> int:
        """İhtiyaçlar için görev açar; en yakın müsait çalışana atanır, yoksa bekler."""
        ihtiyaclar = self._ihtiyaclar()
        for tur, kod, adet in ihtiyaclar:
            self._gorev_ac(kod, tur, adet, None, "otomatik")
        return len(ihtiyaclar)

    # --- Genel arayüz (kilitli) ----------------------------------------------------------------------
    def ilerle(self, dakika: float) -> None:
        """Sunum modu: saat hızlı akar ve gün sonunda (23:59) durur; günün sonuçları ekranda kalır."""
        with self.kilit:
            self._dakika_birikimi += dakika
            while self._dakika_birikimi >= 1:
                if not self.canli and (self.saat + timedelta(minutes=1)).date() != self.saat.date():
                    self._gun_sonu()
                    return
                self._dakika_birikimi -= 1
                self._adim()

    def _gun_sonu(self) -> None:
        self.duraklatildi = True
        self._dakika_birikimi = 0.0
        plan = sum(d.tahmin for d in self.bolgeler.values())
        tamam = sum(1 for g in self.gorevler.values() if g.durum == "tamamlandı")
        self._olay("SİSTEM", "Sunum günü bitti",
                   f"{sum(self.saatlik_kiralama)} kiralama (model ≈{round(plan)} bekliyordu) · "
                   f"{self.bugun_karsilanamayan} talep karşılanamadı · {tamam} görev tamamlandı.")

    def canli_ilerle(self, simdi: datetime) -> None:
        """Canlı mod: saati gerçek saate yetiştirir (dakika dakika)."""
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
                lo, hi = ayarlar.SUNUM_HIZ_ARALIGI
                if not lo <= hiz <= hi:
                    raise SahaHatasi(f"Hız çarpanı {lo:g}–{hi:g} arasında olmalı.", 422)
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
                self._olay("SİSTEM", "Otomatik mod açıldı",
                           f"Sistem her {ayarlar.OTOMATIK_ARALIK_DK} dakikada istasyonları planla karşılaştırıp "
                           "görev açıyor ve en yakın müsait çalışana atıyor.")
                self._otomatik_adim()
            else:
                self._olay("SİSTEM", "Otomatik mod kapandı", "Açık görevler sürüyor; yeni görevleri yönetici oluşturacak.")
            return self.durum_json()

    def bolge_ozeti(self) -> dict[int, dict]:
        """Bölge → kiralanabilir bisiklet ve istasyon eksiklerinin toplamı (plan ile birleşir)."""
        with self.kilit:
            ozet = {b: {"mevcut": 0, "eksik": 0} for b in self.bolgeler}
            for s in self.istasyonlar.values():
                k = self._kiralanabilir(s)
                ozet[s.bolge]["mevcut"] += k
                ozet[s.bolge]["eksik"] += max(0, s.hedef - k)
            return ozet

    def gorev_olustur(self, istasyon: str, tur: str, adet: int, calisan_id: int | None = None,
                      kaynak: str = "manuel") -> dict:
        with self.kilit:
            return self._gorev_json(self._gorev_ac(istasyon, tur, adet, calisan_id, kaynak))

    def _gorev_ac(self, istasyon: str, tur: str, adet: int, calisan_id: int | None, kaynak: str) -> Gorev:
        if istasyon not in self.istasyonlar:
            raise SahaHatasi(f"İstasyon {istasyon} yok.", 404)
        if tur not in GOREV_ROLU:
            raise SahaHatasi(f"Görev türü {', '.join(GOREV_ROLU)} olmalı.", 422)
        s = self.istasyonlar[istasyon]
        sinir = s.yuva if tur == "BAKIM" else ayarlar.KAMYONET_KAPASITE
        if not 1 <= adet <= sinir:
            raise SahaHatasi(f"{tur} için adet 1–{sinir} arasında olmalı.", 422)
        # Yapılacak iş yoksa görev açılmaz (otomatik mod zaten yalnızca ihtiyaç için açar)
        if tur == "BAKIM" and not self._arizali(s):
            raise SahaHatasi(f"{s.ad} istasyonunda arızalı bisiklet yok.", 409)
        if tur == "TOPLAMA" and not s.bisikletler:
            raise SahaHatasi(f"{s.ad} istasyonunda toplanacak bisiklet yok.", 409)
        if tur == "TAKVİYE" and self._bos_yuva(s) <= 0:
            raise SahaHatasi(f"{s.ad} istasyonunda boş yuva yok; önce toplama gerekli.", 409)
        calisan = None
        if calisan_id is not None:
            calisan = self._calisan(calisan_id)
            if calisan.rol != GOREV_ROLU[tur]:
                raise SahaHatasi(f"{calisan.ad} {calisan.rol} ekibinde; {tur} görevi {GOREV_ROLU[tur]} ekibine verilir.")
            if calisan.durum != "müsait":
                raise SahaHatasi(f"{calisan.ad} şu an {calisan.durum}; başka bir çalışan seçin ya da boş bırakın.", 409)

        d = self.bolgeler[s.bolge]
        son = datetime.combine(self.saat.date(), time(d.hazir_saat))
        if son <= self.saat:  # bugünün hazır olma saati geçtiyse bir saat süre ver
            son = self.saat.replace(second=0, microsecond=0) + timedelta(hours=1)
        g = Gorev(self._sonraki_gorev_id, tur, istasyon, s.bolge, int(adet), self.saat, son, kaynak)
        self._sonraki_gorev_id += 1
        self.gorevler[g.id] = g

        if calisan is None:
            adaylar = self._musait_adaylar(tur, istasyon)
            calisan = adaylar[0][1] if adaylar else None
        if calisan:
            self._ata(g, calisan)
        else:
            self._olay("UYARI", f"Görev bekliyor: {s.ad}",
                       f"{adet} {GOREV_ADI[tur]} için müsait {GOREV_ROLU[tur]} çalışanı yok; ilk boşalan atanacak.",
                       gorev_id=g.id, bolge=s.bolge, istasyon=istasyon)
        return g

    def gorev_guncelle(self, gorev_id: int, *, durum: str | None = None, calisan_id: int | None = None) -> dict:
        with self.kilit:
            g = self.gorevler.get(gorev_id)
            if g is None:
                raise SahaHatasi(f"Görev {gorev_id} yok.", 404)
            if g.durum in ("tamamlandı", "iptal"):
                raise SahaHatasi(f"Görev {gorev_id} zaten {g.durum}.", 409)
            if durum is not None and durum != "iptal":
                raise SahaHatasi("Elle yalnızca 'iptal' durumuna geçilebilir; diğer durumları sistem yönetir.", 422)
            s = self.istasyonlar[g.istasyon]
            if durum == "iptal":
                self._serbest_birak(g, "Görev iptal edildi", f"{s.ad}: {g.adet} {GOREV_ADI[g.tur]} iptal edildi.")
                g.durum, g.bitis, g.asama, g.islem_bitis = "iptal", self.saat, "İptal edildi", None
                self._olay("GÖREV_İPTAL", f"Görev iptal: {s.ad}", f"{g.adet} {GOREV_ADI[g.tur]} iptal edildi.",
                           calisan_id=g.calisan_id, gorev_id=g.id, bolge=g.bolge, istasyon=g.istasyon)
            elif calisan_id is not None and calisan_id != g.calisan_id:
                yeni = self._calisan(calisan_id)
                if yeni.rol != GOREV_ROLU[g.tur]:
                    raise SahaHatasi(f"{yeni.ad} {yeni.rol} ekibinde; bu görev {GOREV_ROLU[g.tur]} ekibine verilir.")
                if yeni.durum != "müsait":
                    raise SahaHatasi(f"{yeni.ad} şu an {yeni.durum}.", 409)
                self._serbest_birak(g, "Görev devredildi", f"{s.ad} görevi {yeni.ad}’a devredildi.")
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
            raise SahaHatasi(f"Çalışan {calisan_id} yok.", 404)
        return c

    def oneri(self, istasyon: str, tur: str) -> dict | None:
        """Yeni görev formu için en yakın müsait çalışan ve önerilen adet."""
        with self.kilit:
            if istasyon not in self.istasyonlar:
                raise SahaHatasi(f"İstasyon {istasyon} yok.", 404)
            if tur not in GOREV_ROLU:
                raise SahaHatasi(f"Görev türü {', '.join(GOREV_ROLU)} olmalı.", 422)
            adaylar = self._musait_adaylar(tur, istasyon)
            if not adaylar:
                return None
            km, c = adaylar[0]
            return {"calisan_id": c.id, "ad": c.ad, "mesafe_km": round(km, 2),
                    "varis_dk": round(km / ayarlar.CALISAN_HIZ_KMH * 60)}

    def onerilen_adet(self, s: Istasyon, tur: str) -> int:
        if tur == "TAKVİYE":
            return max(1, min(ayarlar.KAMYONET_KAPASITE, s.hedef - self._kiralanabilir(s)))
        if tur == "BAKIM":
            return max(1, self._arizali(s))
        return max(1, min(ayarlar.KAMYONET_KAPASITE, len(s.bisikletler) - max(s.hedef, s.yuva // 2)))

    # --- JSON ---------------------------------------------------------------------------------------
    def _gorev_json(self, g: Gorev) -> dict:
        c = self.calisanlar.get(g.calisan_id) if g.calisan_id else None
        kalan = self._kalan_km(c, g) if c else 0.0
        if g.durum in ("tamamlandı",):
            ilerleme = 1.0
        elif g.durum == "uygulanıyor" and g.islem_bitis:
            toplam = max(g.islem_suresi_dk, 1)
            ilerleme = 0.85 + 0.15 * min(1, 1 - (g.islem_bitis - self.saat).total_seconds() / 60 / toplam)
        elif g.durum in ("atandı", "yolda") and g.rota_km > 0:
            ilerleme = 0.85 * max(0.0, min(1.0, 1 - kalan / g.rota_km))
        else:
            ilerleme = 0.0
        s = self.istasyonlar[g.istasyon]
        return {
            "id": g.id, "tur": g.tur, "istasyon": g.istasyon, "istasyon_ad": s.ad, "bolge": g.bolge, "adet": g.adet,
            "durum": g.durum, "asama": g.asama, "kaynak": g.kaynak,
            "calisan_id": g.calisan_id, "calisan_ad": c.ad if c else None,
            "olusturma": _iso(g.olusturma), "atama": _iso(g.atama), "son_saat": _iso(g.son_saat), "bitis": _iso(g.bitis),
            "ilerleme": round(ilerleme, 3), "kalan_km": round(kalan, 2), "rota_km": round(g.rota_km, 2),
            "gecikiyor": g.durum not in ("tamamlandı", "iptal") and self.saat > g.son_saat,
            "depo_ugragi": bool(g.asamalar) and g.asamalar[0] == "depo" and g.durum in ("atandı", "yolda"),
            "uygulanan": g.uygulanan,
        }

    def _calisan_json(self, c: Calisan) -> dict:
        g = self.gorevler.get(c.aktif_gorev_id) if c.aktif_gorev_id else None
        hedef = list(self._hedef(g)) if g and g.durum in ("atandı", "yolda") and g.islem_bitis is None else None
        return {
            "id": c.id, "ad": c.ad, "rol": c.rol, "durum": c.durum, "konum": [round(c.konum[0], 6), round(c.konum[1], 6)],
            "kapasite": c.kapasite, "yuk": len(c.kasa), "mola_bitis": _iso(c.mola_bitis),
            "aktif_gorev": self._gorev_json(g) if g else None, "hedef": hedef,
            "kalan_km": round(self._kalan_km(c, g), 2) if g else None,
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
            secili: set[str] | None = None
            if durum:
                secili = set()
                for p in durum.split(","):
                    p = p.strip()
                    if p in DURUM_GRUPLARI:
                        secili.update(DURUM_GRUPLARI[p])
                    elif p in GOREV_DURUMLARI:
                        secili.add(p)
                    else:
                        raise SahaHatasi(f"Bilinmeyen durum: {p}. Gruplar: {', '.join(DURUM_GRUPLARI)}; "
                                         f"durumlar: {', '.join(GOREV_DURUMLARI)}", 422)
            gorevler = [g for g in self.gorevler.values() if secili is None or g.durum in secili]
            return [self._gorev_json(g) for g in sorted(gorevler, key=lambda g: -g.id)]

    def gorev_json(self, gorev_id: int) -> dict:
        with self.kilit:
            g = self.gorevler.get(gorev_id)
            if g is None:
                raise SahaHatasi(f"Görev {gorev_id} yok.", 404)
            return self._gorev_json(g)

    def olaylar_json(self, sonra: int = 0, calisan_id: int | None = None) -> list[dict]:
        with self.kilit:
            return [o for o in self.olaylar if o["id"] > sonra and (calisan_id is None or o["calisan_id"] == calisan_id)]

    def istasyon_json(self, s: Istasyon) -> dict:
        return {
            "kod": s.kod, "ad": s.ad, "bolge": s.bolge, "konum": list(s.konum), "yuva": s.yuva,
            "bisiklet": self._kiralanabilir(s), "arizali": self._arizali(s), "hedef": s.hedef,
            "durum": self._istasyon_durumu(s), "bugun_kiralama": s.bugun_kiralama,
            "bugun_karsilanamayan": s.bugun_karsilanamayan,
            "beklenen_kiralama": round(self.bolgeler[s.bolge].tahmin * s.pay, 2),
        }

    def istasyonlar_json(self) -> list[dict]:
        with self.kilit:
            return [self.istasyon_json(s) for s in self.istasyonlar.values()]

    def istasyon_detay(self, kod: str) -> dict:
        with self.kilit:
            s = self.istasyonlar.get(kod)
            if s is None:
                raise SahaHatasi(f"İstasyon {kod} yok.", 404)
            j = self.istasyon_json(s)
            j["bisikletler"] = [{"id": bid, "arizali": self.bisikletler[bid].arizali,
                                 "yolculuk_sayisi": self.bisikletler[bid].yolculuk_sayisi} for bid in s.bisikletler]
            j["oneri"] = {t: self.onerilen_adet(s, t) for t in GOREV_ROLU}
            return j

    def durum_json(self) -> dict:
        with self.kilit:
            say = lambda liste, alan: {k: sum(1 for x in liste if getattr(x, alan) == k) for k in sorted({getattr(x, alan) for x in liste})}  # noqa: E731
            bisiklet = list(self.bisikletler.values())
            ozet = self.bolge_ozeti()
            return {
                "tarih": self.tarih.isoformat(),
                "saat": _iso(self.saat),
                "saat_metni": _hhmm(self.saat),
                "canli": self.canli,
                "hiz_carpani": self.hiz,
                "duraklatildi": self.duraklatildi,
                "otomatik": self.otomatik,
                "depo": list(self.depo_konum),
                "son_olay_id": self.son_olay_id,
                "filo": {
                    "toplam": len(bisiklet),
                    "istasyonda": sum(1 for b in bisiklet if b.durum == "istasyonda" and not b.arizali),
                    "yolculukta": sum(1 for b in bisiklet if b.durum == "yolculukta"),
                    "arizali": sum(1 for b in bisiklet if b.arizali),
                    "kamyonette": sum(1 for b in bisiklet if b.durum == "kamyonette"),
                    "depoda": len(self.depo),
                },
                "bugun": {
                    "kiralama": sum(self.saatlik_kiralama),
                    "karsilanamayan": self.bugun_karsilanamayan,
                    "saatlik": list(self.saatlik_kiralama),
                    "bos_istasyon": sum(1 for s in self.istasyonlar.values() if s.hedef and self._kiralanabilir(s) == 0),
                    "dolu_istasyon": sum(1 for s in self.istasyonlar.values() if self._bos_yuva(s) <= ayarlar.DOLU_BOS_YUVA),
                },
                "calisan_durumlari": say(list(self.calisanlar.values()), "durum"),
                "gorev_durumlari": say(list(self.gorevler.values()), "durum"),
                "bolgeler": [
                    {"bolge": b, "mevcut_arac": ozet[b]["mevcut"], "gerekli_arac": d.gerekli,
                     "eksik_arac": ozet[b]["eksik"], "hazir_olma_saati": d.hazir_saat,
                     "istasyon_durumlari": {
                         k: sum(1 for s in self.istasyonlar.values() if s.bolge == b and self._istasyon_durumu(s) == k)
                         for k in ("boş", "az", "dengede", "dolu")}}
                    for b, d in sorted(self.bolgeler.items())
                ],
                "istasyonlar": [self.istasyon_json(s) for s in self.istasyonlar.values()],
            }

    # --- Kayıt ---------------------------------------------------------------------------------------
    def kaydet(self) -> dict:
        """JSON'a yazılabilir tam durum (plan hariç: yüklerken o günün planı yeniden hesaplanır)."""
        with self.kilit:
            def gorev(g: Gorev) -> dict:
                d = {k: getattr(g, k) for k in g.__dataclass_fields__}
                for k in ("olusturma", "son_saat", "islem_bitis", "atama", "bitis"):
                    d[k] = d[k].isoformat() if d[k] else None
                d["asamalar"] = list(g.asamalar)
                return d

            return {
                "surum": KAYIT_SURUMU,
                "tarih": self.tarih.isoformat(),
                "saat": self.saat.isoformat(),
                "hiz": self.hiz,
                "otomatik": self.otomatik,
                "son_olay_id": self.son_olay_id,
                "sonraki_gorev_id": self._sonraki_gorev_id,
                "olaylar": self.olaylar,
                "depo": list(self.depo),
                "saatlik_kiralama": self.saatlik_kiralama,
                "bugun_karsilanamayan": self.bugun_karsilanamayan,
                "bisikletler": [
                    {"id": b.id, "durum": b.durum, "istasyon": b.istasyon, "arizali": b.arizali,
                     "varis": b.varis.isoformat() if b.varis else None, "hedef_istasyon": b.hedef_istasyon,
                     "yolculuk_sayisi": b.yolculuk_sayisi}
                    for b in self.bisikletler.values()
                ],
                "istasyonlar": {
                    s.kod: {"bisikletler": s.bisikletler, "bugun_kiralama": s.bugun_kiralama,
                            "bugun_karsilanamayan": s.bugun_karsilanamayan,
                            "bos_uyarildi": s.bos_uyarildi, "dolu_uyarildi": s.dolu_uyarildi}
                    for s in self.istasyonlar.values()
                },
                "calisanlar": [
                    {"id": c.id, "konum": c.konum, "kasa": c.kasa, "durum": c.durum, "aktif_gorev_id": c.aktif_gorev_id,
                     "mola_bitis": c.mola_bitis.isoformat() if c.mola_bitis else None, "bildirimler": c.bildirimler}
                    for c in self.calisanlar.values()
                ],
                "gorevler": [gorev(g) for g in self.gorevler.values()],
            }

    def _yukle(self, k: dict) -> None:
        if k.get("surum") != KAYIT_SURUMU:
            raise ValueError(f"Kayıt sürümü uyumsuz: {k.get('surum')}")
        self.saat = datetime.fromisoformat(k["saat"])
        self.tarih = self.saat.date()
        self.hiz = float(k.get("hiz", self.hiz))
        self.otomatik = bool(k.get("otomatik", False))
        self.son_olay_id = max(self.son_olay_id, int(k["son_olay_id"]))
        self._sonraki_gorev_id = int(k["sonraki_gorev_id"])
        self.olaylar = list(k["olaylar"])
        self.depo = list(k["depo"])
        self.saatlik_kiralama = list(k["saatlik_kiralama"])
        self.bugun_karsilanamayan = int(k["bugun_karsilanamayan"])
        self.bisikletler = {
            b["id"]: Bisiklet(b["id"], b["durum"], b["istasyon"], b["arizali"], _dt(b["varis"]), b["hedef_istasyon"],
                              b["yolculuk_sayisi"])
            for b in k["bisikletler"]
        }
        for kod, d in k["istasyonlar"].items():
            s = self.istasyonlar.get(kod)
            if s is None:
                continue
            s.bisikletler = list(d["bisikletler"])
            s.bugun_kiralama, s.bugun_karsilanamayan = d["bugun_kiralama"], d["bugun_karsilanamayan"]
            s.bos_uyarildi, s.dolu_uyarildi = d["bos_uyarildi"], d["dolu_uyarildi"]
        self.calisanlar = {}
        kayitli = {c["id"]: c for c in k["calisanlar"]}
        for i, (ad, rol) in enumerate(EKIP, start=1):
            c = kayitli[i]
            self.calisanlar[i] = Calisan(
                i, ad, rol, list(c["konum"]), ayarlar.KAMYONET_KAPASITE if rol == DAGITIM else 0, list(c["kasa"]),
                c["durum"], c["aktif_gorev_id"], _dt(c["mola_bitis"]), list(c["bildirimler"]),
            )
        self.gorevler = {}
        for g in k["gorevler"]:
            alanlar = dict(g)
            for a in ("olusturma", "son_saat", "islem_bitis", "atama", "bitis"):
                alanlar[a] = _dt(alanlar[a])
            self.gorevler[g["id"]] = Gorev(**alanlar)

    @classmethod
    def yukle(cls, veri: Veri, plan: dict, kayit: dict, **kw) -> "Saha":
        return cls(veri, plan, kayit=kayit, **kw)
