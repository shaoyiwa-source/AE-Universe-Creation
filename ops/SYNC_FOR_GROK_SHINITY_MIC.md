# AE 耀盛：麥克風防燙修正（請林星宇上正式站）

- 分支：claude/shinity-works（只改 public/gallery/app.js、public/gallery/i18n.js，新增 tests/mic-power.test.mjs）
- 問題：開「聲音互動」後離開 App，原本只暫停聲音，麥克風和分析程式還在背景跑 → 手機發燙（萬盛、晶球同一個問題）
- 修正：①離開 App（visibilitychange／pagehide）就關麥克風；回來提示「輕觸畫面，重新開啟聲音互動」，點一下才重開 ②房間安靜 90 秒自動關聲音互動並提示
- 測試：tests/mic-power.test.mjs 7/7；clap 13/13、lock 7/7、led 9/9
- 注意：正式站原始碼與分支不完全相同（見 CLAUDE.md），請只把這兩個檔案的差異套到正式版上，不要從 git 整個重建
