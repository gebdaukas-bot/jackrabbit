import { useEffect, useState } from "react";
import { DormieMark } from "./Icon";

// A cup's logo at `size`, uncropped; the Dormie mark when it has none or it
// fails to load. A mostly dark logo (over 35% of its visible pixels near the
// green's darkness, as with a black shield) would vanish on the green, so it
// sits on a small #F4F5F1 square.
const tones = new Map(); // url → "dark" | "light" | "unknown"

export function measureTone(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // data: URLs and CORS-enabled hosts can be read
    img.onload = () => {
      try {
        const n = 48, c = document.createElement("canvas");
        c.width = c.height = n;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        const k = Math.min(n / img.naturalWidth, n / img.naturalHeight);
        const w = img.naturalWidth * k, h = img.naturalHeight * k;
        ctx.drawImage(img, (n - w) / 2, (n - h) / 2, w, h);
        const px = ctx.getImageData(0, 0, n, n).data;
        let seen = 0, dark = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 128) continue; // transparent: the page shows through
          seen++;
          const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
          if (0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2]) < 0.06) dark++;
        }
        resolve(seen && dark / seen > 0.35 ? "dark" : "light");
      } catch { resolve("unknown"); } // a host without CORS: shown as is
    };
    img.onerror = () => resolve("unknown");
    img.src = url;
  });
}

export function useLogoTone(url) {
  const [tone, setTone] = useState(() => (url ? tones.get(url) || null : null));
  useEffect(() => {
    if (!url) return;
    if (tones.has(url)) { setTone(tones.get(url)); return; }
    let live = true;
    measureTone(url).then(t => { tones.set(url, t); if (live) setTone(t); });
    return () => { live = false; };
  }, [url]);
  return tone;
}

export default function CupLogo({ url, size = 32, lazy = false }) {
  const [failed, setFailed] = useState(false);
  const tone = useLogoTone(url && !failed ? url : null);
  const onSquare = tone === "dark";
  const pad = onSquare ? Math.max(2, Math.round(size * 0.1)) : 0;
  return (
    <span style={{ width: size, height: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
      background: onSquare ? "#F4F5F1" : "none", borderRadius: 2, padding: pad }}>
      {url && !failed
        ? <img src={url} alt="" width={size - pad * 2} height={size - pad * 2} loading={lazy ? "lazy" : undefined} decoding="async" onError={() => setFailed(true)}
            style={{ width: size - pad * 2, height: size - pad * 2, objectFit: "contain", display: "block" }} />
        : <DormieMark size={size} />}
    </span>
  );
}
