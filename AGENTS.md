# AE Universe Creation｜給所有開發者與 AI 助手的長期守則

這份檔案寫給之後所有參與這個專案的人與 AI（Claude、GPT／Codex 等）。
開始動手前請先讀完它，以及 [`RELEASE_GUARD.md`](RELEASE_GUARD.md)（上線與 VI 規則）。

---

## 1. 模組化原則（Owner 指示，2026-11-24）

> 功能只做一次，做成模組；其他地方要用，直接 `import` 進來。

- 任何「可能在第二個地方用到」的功能，都要做成**獨立模組**，不要寫死在某一個頁面裡。
- 模組放在 **`src/modules/<模組名稱>/`**（正式站的靜態輸出目錄是 `src/`），網址是 `/modules/<模組名稱>/index.js`。
- 每個模組都要：
  - 是原生 ES module（`export`），**不依賴任何建置工具**，瀏覽器直接 `import` 就能用。
  - 不碰頁面的 DOM、樣式、文案；UI 由使用它的頁面自己做（才能配合各頁面的 VI）。
  - 自己附一份 `README.md`：用途、`import` 範例、API、限制（例如 iOS Safari 的權限）。
  - 盡量不改 API；必須改的話要相容舊用法，或同時更新所有使用它的地方。
- 使用方式：

  ```js
  import { createRecorder } from '/modules/audio-record/index.js';
  import { createVoiceFx } from '/modules/audio-voice/index.js';
  ```

- 要新增功能時，先看 `src/modules/` 是否已經有類似的模組，**有就沿用、擴充，不要重寫一份**。
- 每個模組都要列在下面的「模組清單」裡。

### 模組清單

| 模組 | 狀態 | 內容 |
| --- | --- | --- |
| `audio-record` 錄音 | **可用**（[說明](src/modules/audio-record/README.md)） | 麥克風錄音、去頭尾靜音、變聲（小松鼠、小寶寶、大怪獸、機器人、山谷回音）、輸出 WAV、播放。使用中：AE 動態桌布。<br>規劃中的延伸：把錄下的聲音變成樂器音色（依音高彈奏） |
| `exhibition-highlight` 展覽精彩片段 | **可用**（[說明](src/modules/exhibition-highlight/README.md)） | 畫掛著不動、只有鏡頭推近拉遠的 20 秒循環（canvas）。使用中：`/exhibition` 線上展覽。 |
| `audio-tune` 修音 | 規劃中 | 錄音室式修音：音高校正、降噪、等化（EQ）、壓縮、殘響、音量標準化，輸出處理後的音檔 |

> 規劃中的模組還沒有程式碼；做的時候照上面的規則建立資料夾與 README，並把狀態改成「可用」。

### 已有、之後可抽成模組的程式

這些目前寫在動態桌布裡；有第二個地方要用時，請先把它搬到 `src/modules/` 再 import，不要複製貼上：

- `src/wallpaper/js/sound.js`：Web Audio 合成的可愛音效（pop、bell、chirp…）、音樂播放、錄影時的混音。
- `src/wallpaper/js/effects.js`：動態主題、濾鏡、可愛元件的繪製。
- `src/wallpaper/js/i18n.js`：中英文切換（與官網共用 `ae-language`）。

---

## 2. 產品決定（避免重複討論）

- **AE 動態桌布也是做動態小影片的工具，不只給 iPhone 桌布用**，所以有錄音功能（2026-11-24 與 Owner 確認）。
  iPhone 桌布本身沒有聲音；聲音用在「互動模式（預覽）」和「錄成影片」。錄音功能來自共用模組 `audio-record`。
- 錄音、變聲、修音這類功能，以上面的模組形式另外做，需要的頁面再 import。

---

## 3. 其他協作提醒

- 官網的 VI、字型、深淺色切換（`ae-theme`）、中英文（`ae-language`）要一致；細節見 `RELEASE_GUARD.md`。
- 商店頁中文標題用 Noto Serif TC 子集（`src/assets/fonts/`）。改了中文商品名稱或標題之後，在本地跑 `python3 scripts/build-shop-font-subset`（或 `npm run build-shop-font-subset`），再把更新的 woff2 一併提交。說明見 [`src/assets/fonts/README.md`](src/assets/fonts/README.md)。不要把這步接到 Vercel 建置。
- `src/index.html` 是正式站首頁。改首頁前先和 Owner 確認有沒有人正在改。
