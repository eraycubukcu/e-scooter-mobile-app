// Web haritası: react-native-maps'in bu uygulamada kullanılan kısmını Leaflet ile karşılar
// (MapView + fitToCoordinates, Polygon, Polyline, Circle, özel görünümlü Marker).
// Altlık: OpenStreetMap karoları, uygulamanın soluk harita görünümü için CSS filtresiyle.

import 'leaflet/dist/leaflet.css';

import L from 'leaflet';
import {
  createContext, forwardRef, ReactNode, useContext, useEffect, useImperativeHandle, useRef, useState,
} from 'react';
import { createPortal } from 'react-dom';
import { StyleProp, View, ViewStyle } from 'react-native';

export type LatLng = { latitude: number; longitude: number };
export type MapStyleElement = Record<string, unknown>;
type Bolge = LatLng & { latitudeDelta: number; longitudeDelta: number };
type Kenar = { top?: number; right?: number; bottom?: number; left?: number };

const HaritaBaglami = createContext<L.Map | null>(null);
const ll = (p: LatLng) => L.latLng(p.latitude, p.longitude);

/** zIndex → ayrı Leaflet katmanı (vektörler 400+, işaretçiler 600+) */
function katman(harita: L.Map, z: number | undefined, tur: 'vektor' | 'isaret'): string {
  const ad = `${tur}-${z ?? 0}`;
  if (!harita.getPane(ad)) {
    const p = harita.createPane(ad);
    p.style.zIndex = String((tur === 'vektor' ? 400 : 600) + (z ?? 0));
  }
  return ad;
}

/** En güncel geri çağrıyı tutar (katmanı yeniden kurmadan) */
function useGuncel<T>(deger: T) {
  const r = useRef(deger);
  useEffect(() => {
    r.current = deger;
  });
  return r;
}

// --- MapView ---------------------------------------------------------------------------
type MapViewProps = {
  style?: StyleProp<ViewStyle>;
  initialRegion?: Bolge;
  onMapReady?: () => void;
  onRegionChangeComplete?: (b: Bolge) => void;
  children?: ReactNode;
  // native'e özgü prop'lar web'de yok sayılır
  mapType?: string;
  customMapStyle?: MapStyleElement[];
  showsPointsOfInterests?: boolean;
  showsCompass?: boolean;
  toolbarEnabled?: boolean;
  rotateEnabled?: boolean;
  pitchEnabled?: boolean;
};

export type MapViewRef = {
  fitToCoordinates: (n: LatLng[], o?: { edgePadding?: Kenar; animated?: boolean }) => void;
  animateToRegion: (b: Bolge, ms?: number) => void;
};

const MapView = forwardRef<MapViewRef, MapViewProps>(function MapView({ style, initialRegion, onMapReady, onRegionChangeComplete, children }, ref) {
  const kap = useRef<HTMLDivElement>(null);
  const [harita, setHarita] = useState<L.Map | null>(null);
  const hazir = useGuncel(onMapReady);
  const bolgeDegisti = useGuncel(onRegionChangeComplete);
  const ilk = useRef(initialRegion);

  useEffect(() => {
    if (!kap.current) return;
    const b = ilk.current;
    const m = L.map(kap.current, { zoomControl: false, attributionControl: true });
    if (b) m.setView([b.latitude, b.longitude], Math.round(Math.log2(360 / b.latitudeDelta)) - 1);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıcıları',
    }).addTo(m);
    const karolar = m.getPane('tilePane');
    if (karolar) karolar.style.filter = 'grayscale(0.75) brightness(1.06) contrast(0.92)';
    m.on('moveend', () => {
      const s = m.getBounds();
      bolgeDegisti.current?.({
        latitude: s.getCenter().lat, longitude: s.getCenter().lng,
        latitudeDelta: s.getNorth() - s.getSouth(), longitudeDelta: s.getEast() - s.getWest(),
      });
    });
    const gozcu = new ResizeObserver(() => m.invalidateSize());
    gozcu.observe(kap.current);
    setHarita(m);
    hazir.current?.();
    return () => {
      gozcu.disconnect();
      m.remove();
    };
  }, [hazir, bolgeDegisti]);

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (n, o) => {
      if (!harita || !n.length) return;
      const k = o?.edgePadding ?? {};
      harita.fitBounds(L.latLngBounds(n.map(ll)), {
        paddingTopLeft: [k.left ?? 0, k.top ?? 0],
        paddingBottomRight: [k.right ?? 0, k.bottom ?? 0],
        animate: o?.animated ?? true,
      });
    },
    animateToRegion: (b) => harita?.flyToBounds(
      [[b.latitude - b.latitudeDelta / 2, b.longitude - b.longitudeDelta / 2], [b.latitude + b.latitudeDelta / 2, b.longitude + b.longitudeDelta / 2]],
    ),
  }), [harita]);

  return (
    <View style={style}>
      <div ref={kap} style={{ position: 'absolute', inset: 0, background: '#EEF0EC' }} />
      {harita ? <HaritaBaglami.Provider value={harita}>{children}</HaritaBaglami.Provider> : null}
    </View>
  );
});
export default MapView;

// --- Vektör katmanları ----------------------------------------------------------------------
type CizgiProps = {
  strokeColor?: string;
  strokeWidth?: number;
  fillColor?: string;
  lineDashPattern?: number[];
  zIndex?: number;
  onPress?: () => void;
  tappable?: boolean;
};

function stil(p: CizgiProps, dolgu: boolean): L.PathOptions {
  return {
    color: p.strokeColor ?? '#000',
    weight: p.strokeWidth ?? 1,
    opacity: 1,
    fill: dolgu,
    fillColor: p.fillColor,
    fillOpacity: dolgu ? 1 : 0,
    dashArray: p.lineDashPattern?.join(' '),
  };
}

function useVektor(olustur: (pane: string) => L.Path, p: CizgiProps, dolgu: boolean, anahtar: string) {
  const harita = useContext(HaritaBaglami);
  const tikla = useGuncel(p.onPress);
  const [katmanNesnesi, setKatman] = useState<L.Path | null>(null);
  const olusturRef = useGuncel(olustur);

  useEffect(() => {
    if (!harita) return;
    const k = olusturRef.current(katman(harita, p.zIndex, 'vektor'));
    k.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      tikla.current?.();
    });
    k.addTo(harita);
    setKatman(k);
    return () => {
      k.remove();
    };
  }, [harita, p.zIndex, olusturRef, tikla]);

  useEffect(() => {
    katmanNesnesi?.setStyle(stil(p, dolgu));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [katmanNesnesi, anahtar]);

  return katmanNesnesi;
}

export function Polygon(p: CizgiProps & { coordinates: LatLng[] }) {
  const k = useVektor((pane) => L.polygon(p.coordinates.map(ll), { ...stil(p, true), pane, interactive: !!p.onPress }), p, true,
    `${p.strokeColor}|${p.strokeWidth}|${p.fillColor}|${p.lineDashPattern?.join()}`);
  const nk = JSON.stringify(p.coordinates);
  useEffect(() => {
    (k as L.Polygon | null)?.setLatLngs(p.coordinates.map(ll));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, nk]);
  return null;
}

export function Polyline(p: CizgiProps & { coordinates: LatLng[] }) {
  const k = useVektor((pane) => L.polyline(p.coordinates.map(ll), { ...stil(p, false), pane, interactive: !!p.onPress }), p, false,
    `${p.strokeColor}|${p.strokeWidth}|${p.lineDashPattern?.join()}`);
  const nk = JSON.stringify(p.coordinates);
  useEffect(() => {
    (k as L.Polyline | null)?.setLatLngs(p.coordinates.map(ll));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, nk]);
  return null;
}

export function Circle(p: CizgiProps & { center: LatLng; radius: number }) {
  const k = useVektor((pane) => L.circle(ll(p.center), { ...stil(p, true), radius: p.radius, pane, interactive: !!p.onPress }), p, true,
    `${p.strokeColor}|${p.strokeWidth}|${p.fillColor}`);
  const { latitude, longitude } = p.center;
  useEffect(() => {
    (k as L.Circle | null)?.setLatLng([latitude, longitude]);
  }, [k, latitude, longitude]);
  return null;
}

// --- Marker: React görünümü Leaflet divIcon içine portal ile çizilir -----------------------------
export function Marker({
  coordinate, onPress, zIndex, accessibilityLabel, children, anchor,
}: {
  coordinate: LatLng;
  onPress?: () => void;
  zIndex?: number;
  accessibilityLabel?: string;
  children?: ReactNode;
  anchor?: { x: number; y: number };
  tracksViewChanges?: boolean;
}) {
  const harita = useContext(HaritaBaglami);
  const [kap] = useState(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:0;top:0;transform:translate(-50%,-50%);width:max-content;white-space:nowrap;cursor:pointer';
    return d;
  });
  const [isaret, setIsaret] = useState<L.Marker | null>(null);
  const tikla = useGuncel(onPress);
  const ilkKonum = useRef(coordinate);

  useEffect(() => {
    if (!harita) return;
    const m = L.marker(ll(ilkKonum.current), {
      icon: L.divIcon({ html: kap, className: '', iconSize: [0, 0] }),
      pane: katman(harita, zIndex, 'isaret'),
      keyboard: false,
    });
    m.on('click', () => tikla.current?.());
    m.addTo(harita);
    setIsaret(m);
    return () => {
      m.remove();
    };
  }, [harita, kap, zIndex, tikla]);

  const { latitude, longitude } = coordinate;
  useEffect(() => {
    isaret?.setLatLng([latitude, longitude]);
  }, [isaret, latitude, longitude]);

  // anchor: görünümün hangi noktası koordinata denk gelir (react-native-maps ile aynı, varsayılan orta)
  const ax = anchor?.x ?? 0.5;
  const ay = anchor?.y ?? 0.5;
  useEffect(() => {
    kap.style.setProperty('transform', `translate(${-ax * 100}%, ${-ay * 100}%)`);
  }, [kap, ax, ay]);

  useEffect(() => {
    if (accessibilityLabel) kap.setAttribute('aria-label', accessibilityLabel);
    kap.setAttribute('title', accessibilityLabel ?? '');
  }, [kap, accessibilityLabel]);

  return createPortal(children, kap);
}
