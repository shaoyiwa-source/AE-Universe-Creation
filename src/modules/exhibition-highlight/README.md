# exhibition-highlight · 光的流動 精彩片段

Camera-move highlight for the AE online exhibition. The framed paintings hang still; only the camera moves
(slow push-in to a close detail, pull back to the full framed view), three shots, slow 1.8 s crossfades,
one seamless 20 s loop on a `<canvas>`. Nothing is drawn over the artwork (light/shadow only on wall and frame).

```js
import { createHighlight } from '/modules/exhibition-highlight/index.js';
const hl = createHighlight(canvas, {
  artBase: '/exhibition/art/',                 // needs <id>-m.webp and <id>-xl.webp
  viewRect: (W, H) => ({ x, y, w, h }),        // where the full framed view sits (page text stays clear)
  onShot: (i, work) => { /* caption */ }
});
hl.setActive(false);   // stop drawing when off-screen
```

Reel (seconds): 0–8.2 盛明 Eternal Sun wide → close on the sun · 6.4–14.4 心花綻放 Flower Heart Bloom close on the
centre heart → full view · 12.6–20 盛明 close on the upper-left bursts → full view (= frame 0, so the loop has no cut).

Sharpness: never zooms past the `-xl` file (>= 1 source px per device px; zoom is capped per screen).
`-m` (1600 px) is used near the full view, blended to `-xl` (盛明 3600 px, 心花綻放 native 3754 px) as the camera closes in.
prefers-reduced-motion: no camera move; the two full framed views crossfade slowly every 10 s.
Limits: decoded images ≈ 90 MB on a phone (2 works × m + xl); first load ≈ 9 MB.
