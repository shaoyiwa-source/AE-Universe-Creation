# 點亮 · Level 1 (preview demo)

Standalone page at `/light/`. Does not touch any other page.

- `index.html` – page shell, minimal copy, AE three rings + wordmark, gold accents.
- `game.js` – the game: dark painting with a breathing heart glow, finger light blooms (organic feathered mask, colour-sampled particles, soft bloom), WebAudio chimes, finale at 80% of the visible area, then a 1080×1920 replay of the player's own strokes that is recorded (MediaRecorder: MP4 where supported, else WebM) and saved as PNG.
- `stage-lights.js` – **stageLights hook**. Ships only a placeholder (warm backlight halo + gold frame shimmer). The full stage lighting (lasers, haze, music-synced backlight) plugs in via `AELight.registerStageLights(impl)`; see the contract comment at the top of the file. Everything drawn there lands in the reward capture automatically, because the same calls run on the 1080×1920 recorder canvas.
- `painting.jpg` – Infinity Core crop 1 (text-free), 1080×1920.
