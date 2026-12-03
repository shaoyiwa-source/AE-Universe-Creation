# 給林星宇（Grok）：AE 耀盛 W1 上正式站整合說明（沈光遠，2026-12-03）

Owner 12/03 08:33 問耀盛最新版上正式站了沒——還沒。請照下面整合後上線，回報 commit SHA＋部署 ID。

## 來源
- 分支 `claude/shinity-works`，4 個 commit：9bbe9b6、7ecefbf、ebf3514、555faa2（基於 f9e2c71）。
- 已測：showcase 13/13、edition 23/23、gallery.smoke 120/123（失敗 3 項只是沙盒連不到 Google Fonts）。
- 預覽（全部功能）：https://ae-universe-creation-os18hsvdz-ae-universe-creation.vercel.app/gallery 、…/showcase

## 要帶上正式站的檔案（只動 /gallery 與 /showcase，不碰其他頁）
- 新增：`public/gallery/work.js`、`public/assets/fonts/ae-embed.css`（內建字型，約 1.4 MB）
- 修改：`public/gallery/app.js`、`audio.js`、`export.js`、`packs.js`、`showcase.js`、`gallery.css`
- 工具與測試（不影響網站，可一起帶）：`tools/build-work.mjs`、`tools/make-fonts.py`、`tests/gallery.smoke.mjs`

## 注意
- 正式站原始碼不完全在 git：請以「正式站目前的 /gallery 檔案」為底，套上這 4 個 commit 的差異（`git diff f9e2c71 555faa2 -- public/gallery public/assets/fonts`），不要整包覆蓋。
- `export.js` 的 MODULES 第一個要是 `'work'`（app.js、audio.js 都 import ./work.js），少了會讓 /gallery 打不開。
- 上線後檢查：/gallery 右下 ✦ 最上面有「展演作品・永恆之光」，共 10 張模式卡；/showcase 能播、第二段畫不再自己翻轉。
