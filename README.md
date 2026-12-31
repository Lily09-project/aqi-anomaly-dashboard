# Taiwan Air Lab｜台灣空氣實驗室

[一鍵驗證、復原操作與本機效能數據](docs/VERIFICATION_REPORT.md) · Windows 快速檢查 `verify.bat quick` · [參與開發](CONTRIBUTING.md) · [後續規劃](docs/ROADMAP.md)

[![Quality Gate](https://github.com/Lily09-project/aqi-anomaly-dashboard/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/Lily09-project/aqi-anomaly-dashboard/actions/workflows/quality.yml)
[![Security](https://github.com/Lily09-project/aqi-anomaly-dashboard/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/Lily09-project/aqi-anomaly-dashboard/actions/workflows/security.yml)
[![Static Pages](https://github.com/Lily09-project/aqi-anomaly-dashboard/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/Lily09-project/aqi-anomaly-dashboard/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

臺灣空品預報、異常偵測與情境分析網站。用臺北、臺中、高雄、花蓮四個 CAMS 模型格點回答三件事：**現在哪裡空氣最差、未來 24 小時可能多糟（附 80% 預測區間）、哪些時段異常偏高，以及當時哪些因子一起偏離。** 另用全臺 34 個地圖網格涵蓋 22 縣市，回答幾點、哪天、哪個縣市適合出門。資料每天自動更新 4 次，全部在瀏覽器端呈現，不需要後端伺服器。

**[▶ 開啟線上展示](https://lily09-project.github.io/aqi-anomaly-dashboard/)**

| 桌面版 | 手機版 |
| --- | --- |
| ![Taiwan Air Lab 桌面畫面](docs/screenshots/pages-desktop.png) | ![Taiwan Air Lab 手機畫面](docs/screenshots/pages-mobile.png) |

> [!IMPORTANT]
> 這是分析示範，資料是 CAMS Global **模型估算**，不是環境部測站實測，也不是官方預報或健康警示。健康決策請以[環境部空氣品質監測網](https://airtw.moenv.gov.tw/)為準。

## 常用縣市與外出規劃

首頁顯示常用縣市今明兩天可用的白天預報，地圖可跳到常用縣市。測站頁摘要未來逐時點預測的高低值和首末變化。

戶外活動依最高 AQI 由低到高選出最多三個達標且互不重疊的時段。通勤卡顯示回程減去程的差值。多地規劃先找共同峰值最低的達標時段，再列出這段時間峰值最低的地點，並列時一併顯示。

寬表格超出畫面時可用左右按鈕分段瀏覽。頁尾「我的捷徑與分享」可釘選、排序或移除六筆捷徑，複製本頁網址或查詢摘要。最近瀏覽預設關閉，開啟後只在本機保留最近六筆，關閉即清除。重設只影響這組工具。分享前請檢查網址中的查詢條件。

## 空品日程、縣市趨勢與雙時間地圖

- 常用縣市的 AQI 較前一小時變動達 10 時，首頁在資料有效期間提示變化。多日預報頁可保存十二組活動範本，將候選活動與已設定的通勤去回程依時間排列。
- 地圖可同步比較兩個時刻的同一圖層，另可選最多四個縣市，對照逐時走勢與表格。同一網格內的縣市共用數值。歷史回顧僅採用快照時間以前及當下的可用值，列出高低峰及四個六小時時段的均值。
- 污染物卡分別列出 PM2.5、PM10、臭氧的單位與小時變化，標記相對增幅最大的項目。資料未提供各污染物對官方 AQI 的完整貢獻，增幅無法用來判定主因。

在首頁開啟「首頁與個人設定」，可調整次要區塊的順序與顯示、選擇三種閱讀密度、略過教學或還原版面。更新提示使用本次功能版本與資料時間，標記已讀後會記住上次確認的版本。

設定中心只讀寫本站的本機紀錄。匯出檔含私人資料，請妥善保管。匯入前會列出新增、重複與衝突，可只新增、確認覆寫或取消。清除單項與匯入後會重新載入頁面。

圖表的「放大與對照」可切換橫向閱讀、鎖定資料表兩列，並依顯示精度計算可比較的數值差。按 Esc 或退出按鈕關閉。資料讀取失敗時先用「只重試資料」保留目前頁面，若載入的程式版本已過期，請重新載入整頁。

## 圖表快速對照

在圖表按「放大與對照」，再選「末 24 筆起訖」。可選表格末 24 筆的第一筆與最後一筆，不足時取全表首尾。預報已過期或不足兩列時會提示，筆數不代表連續時數。

數值卡並列甲乙兩列。差值為乙減甲，百分比以百分點顯示。可交換甲乙、還原首尾或只看讀數不同的欄位。缺值不補零，Esc 可關閉視窗。

## 想做什麼，從這裡開始

| 想知道 | 打開 |
| --- | --- |
| 我的縣市今天幾點適合出門 | [首頁](https://lily09-project.github.io/aqi-anomaly-dashboard/)：選一次縣市就會記住，最多 3 個，可以並排比較 |
| 今天、明天、後天選哪一天，哪個縣市空氣最好 | [哪天適合出門](https://lily09-project.github.io/aqi-anomaly-dashboard/#/days) |
| 每天上下班那兩趟，空氣怎麼樣 | [我的通勤](https://lily09-project.github.io/aqi-anomaly-dashboard/#/commute)：可保存最多六組通勤行程，只存在自己的瀏覽器 |
| 全臺灣現在哪裡比較差、比昨天好還是差 | [空品地圖](https://lily09-project.github.io/aqi-anomaly-dashboard/#/map) |
| 找兩到三個地點都符合門檻的時段 | [出門時段規劃](https://lily09-project.github.io/aqi-anomaly-dashboard/#/planner) |
| 之前的預報後來準不準 | [預報準不準](https://lily09-project.github.io/aqi-anomaly-dashboard/#/accuracy)：還在累積資料，目前只顯示進度與初步數字 |

想看分析方法，走下方的 [3 分鐘 Demo 路線](#3-分鐘-demo-路線)。

## 目錄

- [獨立驗收](#獨立驗收)
- [收藏與比較](#收藏與比較)
- [地圖播放與三地出門規劃](#地圖播放與三地出門規劃)
- [保存通勤行程](#保存通勤行程)
- [想做什麼，從這裡開始](#想做什麼從這裡開始)
- [專案亮點](#專案亮點)
- [3 分鐘 Demo 路線](#3-分鐘-demo-路線)
- [功能](#功能)
- [畫面](#畫面)
- [方法摘要](#方法摘要)
- [資料來源](#資料來源)
- [技術架構](#技術架構)
- [快速開始](#快速開始)
- [測試](#測試)
- [部署與自動更新](#部署與自動更新)
- [工程細節](#工程細節)
- [限制](#限制)
- [文件索引](#文件索引)
- [參與開發](#參與開發)
- [安全性、授權與致謝](#安全性授權與致謝)

## 專案亮點

- **預報附不確定性**：每個預報時距都有 P50 點預測與 P10–P90 的 80% 區間（分割式保形預測），四個地點的區間會實際用在「兩地規劃」的決策條件裡。
- **成績誠實**：模型只在沒看過的測試期評分，並和「維持現狀」「同時段典型值」兩個簡單基準比較；輸給基準的時距、未達目標的覆蓋率都照實顯示。
- **資料可驗證**：每個資料檔的 SHA-256 寫進 manifest，瀏覽器載入時用 Web Crypto 逐一重算比對；部署後再比對線上檔案的雜湊。
- **不造假**：正式建置抓不到公開資料就停止發布，不讀舊檔、不改用合成資料，網站維持上一個好版本。
- **全程自動化**：GitHub Actions 每天 4 次抓資料、建置、跑真實資料 E2E、部署、做線上檢查；`main` 受保護，須通過 9 項必要檢查才能合併。
- **好用也好讀**：每個分析頁開頭先問一個問題，旁邊的答案卡用資料直接回答；手機與桌面各有導覽方式（手機底部導覽用 2–3 字短標籤）、首頁標題與選單直接寫在 HTML，慢速網路約 1 秒就能讀、能點；鍵盤與讀屏可完整操作（E2E 以 axe 檢查 WCAG 2.2 AA）。

## 3 分鐘 Demo 路線

照順序點開即可，每個連結都直接帶好參數。資料每天更新 4 次，畫面上的數字會跟著變。

1. **[兩地出門規劃（臺北 × 高雄，3 小時、AQI 100、區間上界也要達標）](https://lily09-project.github.io/aqi-anomaly-dashboard/#/planner?a=%E8%87%BA%E5%8C%97%E7%B6%B2%E6%A0%BC&b=%E9%AB%98%E9%9B%84%E7%B6%B2%E6%A0%BC&hours=3&threshold=100&rule=upper)**
   看圖上兩地逐時 P50／P90 與綠色的符合時段，展開逐時預測查看 P50 與 P10–P90 區間，切換「點預測／區間上界」看結果怎麼變。重點：預報是區間而不只一個數字，區間實際用在決策條件裡，而且只採用尚未開始的時段。
2. **[模型監控](https://lily09-project.github.io/aqi-anomaly-dashboard/#/model)**
   開頭的答案卡直接說幾小時內的預報可以參考；長條圖逐時距比較本模型和「維持現狀」的誤差，輸的時距標成橘色；進度條對照 80% 區間的實際覆蓋率與目標。重點：成績全部來自沒看過的測試期；覆蓋率低於目標 5 個百分點就標「區間太窄」，網站照實顯示，不保證達到 80%。
3. **[異常事件（局部）](https://lily09-project.github.io/aqi-anomaly-dashboard/#/anomalies?kind=local)**
   先看答案卡與事件日曆、開始時刻圖：事件集中在哪個地點、多半幾點開始。再點一起事件，看當時哪些因子一起偏離，以及最相似的歷史事件。重點：每個地點、每個時段各自用中位數與 MAD 算穩健 z 分數，再看高峰前後是否有至少兩個其他地點也異常，區分局部與區域事件。
4. **[時序關聯回放](https://lily09-project.github.io/aqi-anomaly-dashboard/#/propagation?frame=24)**
   每組先後關係一張卡片，並排落後相關、同時相關與順風比例；再拖動時間軸回放。重點：扣除時段基準後做 ±12 小時互相關，落後相關須高於同時相關才算「先變化」；頁面明講相關不等於傳播或因果。
5. **[資料可信度](https://lily09-project.github.io/aqi-anomaly-dashboard/#/data)**
   看每個資料檔逐一顯示「相符」。重點：瀏覽器重新計算每個檔案的 SHA-256 並與 manifest 比對，另列輸入資料的 SHA-256 供追溯來源。

時間夠可再看[情境模擬](https://lily09-project.github.io/aqi-anomaly-dashboard/#/whatif)：拖動滑桿，開頭的預測卡即時顯示比目前高或低多少。ridge 模型直接在瀏覽器裡推論，並以 parity 案例確認與 Python 版本一致。

## 功能

| 頁面 | 回答的問題 | 內容 |
| --- | --- | --- |
| 空品總覽 | 接下來 24 小時，哪裡要留意？ | 開頭寫出預報 AQI 最高的地點與時間，並附 24 小時走勢；選一次「你的縣市」（最多 3 個，兩個以上會並排比較）就能看該縣市現在的數值、接下來逐時變化，以及今天幾點適合出門（1 至 3 小時、敏感族群或一般人、白天或全天；CAMS 地圖網格，22 個縣市，選擇只記在瀏覽器）；四個地點各占一列，展開可看每小時預報 |
| 地點頁 | 這裡何時適合出門？ | 逐時 AQI 色條（標出推薦時段）、過去 48 小時走勢、未來 24 小時預報與 80% 區間、依活動時長與敏感族群門檻推薦時段；可加入常用地點，顯示在總覽頁 |
| 空品地圖 | 全臺灣現在哪裡比較差？ | 34 個 CAMS 網格（含澎湖、金門、連江）依實際位置與大小顯示；AQI、PM2.5、PM10、臭氧圖層，過去 48 小時到後天晚上可用 0.5×、1× 或 2× 播放；可縮放、拖曳、雙指縮放、跳到縣市、選用定位，最多比較 4 格並下載 CSV |
| 時序關聯 | 哪裡先變化？ | 開頭直接回答哪兩地先變化；每組關係一張卡片，並排落後相關、同時相關與順風比例；可逐時回放 |
| 異常事件 | 何時異常偏高？ | 開頭回答事件集中在哪裡、多半幾點開始；事件日曆與開始時刻圖；穩健 z 分數標記事件、區分局部與區域、列出相關因子與最相似的歷史事件，可篩選並下載 CSV |
| 情境模擬 | 條件改變會怎樣？ | 拖動目前 AQI、PM2.5、風速等條件，開頭的預測卡同步顯示比目前高或低多少；貢獻圖從訓練期平均加總到預測；敏感度掃描 |
| 模型監控 | 預報值得相信嗎？ | 開頭回答幾小時內的預報可以參考；每個時距相對「維持現狀」的誤差長條、80% 區間覆蓋率對目標、實際 AQI 超過 100 時的誤差與 RMSE、上游特徵的幫助、資料漂移 |
| 預報準不準 | 發布過的預報後來準嗎？ | 正式站每次更新都存下當時的預報，時間到了就和同一來源後來更新的 CAMS 估算對照（不是測站實測）：依提前時數列出平均誤差、80% 區間涵蓋、和「維持現狀」比較。未滿 28 份或 7 天時只顯示進度與初步數字，不下結論 |
| 哪天適合出門 | 這三天選哪一天？哪個縣市空氣最好？ | 今天、明天、後天的白天（6–22 點）各取最高 AQI 比較，標出最好的一天和當天最乾淨的連續兩小時；差距不到 5 會直接說差不多。下方是 22 縣市排行，可看現在或任一天。用 CAMS 地圖網格，越後面的日子越不準 |
| 我的通勤 | 上下班這兩趟，空氣怎麼樣？ | 設定住哪、去哪、幾點出門和回家，可保存六組並切換，再看今天到後天每一趟：取出發那個小時兩端縣市較高的 AQI，前後兩小時若至少低 10 會建議改時間。用 CAMS 地圖網格，看不出街道差別，也不含路上車流 |
| 兩地規劃 | 出發地與目的地都好的時段？ | 22 縣市與 4 個有預測區間的地點任選兩地，找出預測都符合門檻的共同時段。兩地都有區間時可把區間上界納入條件；縣市只有單一預報值，同一網格的兩縣市會提醒數值相同。可加選第三地點，依同一門檻另算三地共同時段。雙地結果可下載 CSV 或行事曆檔 |
| 資料可信度 | 資料從哪裡來？ | 來源、涵蓋範圍、瀏覽器端完整性驗證、方法與限制 |

地點、門檻、時長、可活動時間等設定都寫在網址裡，可以直接分享；每張圖表都附可展開的資料表。常用地點、縣市、通勤設定、出門時段的選擇與深淺色只存在你自己的瀏覽器（localStorage），不會上傳。頁首的太陽／月亮按鈕可以切換深色，預設是淺色，不跟隨系統設定。

## 畫面

在頁尾展開「本頁章節」，可以直接跳到目前可見的二級標題。用鍵盤按 Enter 後，焦點會移到該標題。按「回到頁首」可返回主內容開頭。這兩種操作都會保留三天預報選擇的縣市及目前網址。

首頁的山景區顯示 AQI 與資料時間。往下可逐站查看測值，常用縣市和測站清單各自排列。預報過期時請依快照時間判讀。

| 出門時段規劃 | 時序關聯 |
| --- | --- |
| ![出門時段規劃畫面](docs/screenshots/station-planner.png) | ![時序關聯畫面](docs/screenshots/propagation-replay.png) |
| **異常事件與相關因子** | **情境模擬** |
| ![異常事件畫面](docs/screenshots/anomaly-attribution.png) | ![情境模擬畫面](docs/screenshots/whatif.png) |
| **模型監控** | **空氣地圖** |
| ![模型監控畫面](docs/screenshots/model-monitoring.png) | ![空氣地圖畫面](docs/screenshots/map.png) |
| **哪天適合出門** | **兩地規劃** |
| ![三天預報與縣市排行畫面](docs/screenshots/days.png) | ![兩地規劃畫面](docs/screenshots/planner.png) |
| **預報準不準** | **深色與出門時段** |
| ![預報準不準畫面](docs/screenshots/accuracy.png) | ![深色首頁與出門時段畫面](docs/screenshots/home-dark.png) |

首頁的縣市建議、哪天適合出門與兩地規劃可以「存成圖片」：手機開分享選單，電腦下載，圖片在瀏覽器裡畫、不會上傳。網站也能加到手機主畫面（做法在頁尾；沒有離線功能）。

截圖取自正式網站的真實模型資料。改版上線後在 `web/` 執行 `npm run screenshots` 即可重拍，截圖清單在 `docs/screenshots/shots.json`。

## 如何檢查資料品質

預處理保存每個欄位的來源標記。先還原逐時資料再從最後一個有效值往前推算最多三小時。訓練、校準、測試及情境模型只採用來源提供的 AQI 作為目標。CAMS 原生三小時資料仍含供應商的逐時內插，不能當成獨立測站實測。

模型頁可下載各地點 1–24 小時的 MAE 與區間覆蓋率。傳播頁的風向對照使用來源地當時風向及延遲後目的地的 PM2.5 有效配對。順風比例只描述方向一致程度，無法從中推論因果。

## 方法摘要

完整說明與模型卡見[方法說明](docs/METHODS.md)。

| 主題 | 作法 |
| --- | --- |
| 時間切分 | 依時間順序切成訓練 70%、校準 15%、測試 15%；標準化參數、氣候值與上游關係只由訓練期決定 |
| 機率預報 | 每個時距（1–24 小時）各一個 ridge 迴歸，直接多步預測；P50 就是模型的預報值 |
| 預測區間 | P10／P90 = P50 ± 校準期絕對殘差的保形分位數（分割式保形預測）；作法以滾動重切比較後選定，見[區間作法的選擇](docs/METHODS.md#區間作法的選擇) |
| 評估 | 測試期 MAE 對「持續性」與「訓練期氣候值」兩個基準；80% 區間的實際覆蓋率每次建置重算 |
| 異常偵測 | 每個地點 × 時段以中位數與 MAD 算 PM2.5 穩健 z 分數，超過門檻即標記；高峰前後 2 小時內有至少 2 個其他地點也異常則為區域事件 |
| 時序關聯 | 扣除「地點 × 時段」典型值後計算 1–12 小時落後互相關；只呈現相關，不推論傳播或因果 |
| 情境模擬 | 瀏覽器端的線性 ridge 模型；係數以 JSON 匯出，不載入任何可執行的序列化模型 |

## 資料來源

| 來源 | 內容 | 更新 |
| --- | --- | --- |
| [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api)（免註冊、免 API key） | CAMS Global 模型的 US AQI、PM2.5、PM10、臭氧、一氧化碳 | 每天 4 次，排程於台北時間 01:41、07:41、13:41、19:41（GitHub 排程常會延後開始） |
| [Open-Meteo Forecast API](https://open-meteo.com/en/docs) | 10 公尺風速與風向 | 同上 |

- CAMS Global 約 45 公里網格、原生每 3 小時一筆、約每 12 小時更新；API 逐時輸出含插值，短期的時序關聯與一小時預報要留意這點。
- AQI 為 API 提供的美國 EPA AQI，數值與環境部測站公告不可直接視為相同。
- Open-Meteo 免費使用限非商業用途；依 CC BY 4.0 標示 Open-Meteo 與 CAMS，使用條款見[官方說明](https://open-meteo.com/en/terms)。
- 範例模式使用固定種子的合成資料，只用於測試與 PR 預覽，正式網站不會使用。

## 技術架構

| 層 | 技術 |
| --- | --- |
| 資料流程 | Python 3.12、pandas、NumPy、requests；ridge 迴歸與保形區間自行實作，不依賴機器學習框架 |
| 網站 | React 19、TypeScript 5.9、Vite 8；純靜態輸出，無後端、無第三方執行期請求 |
| 圖表 | 自製 SVG 圖表元件（含可展開的資料表），只用 d3-scale／d3-shape 計算比例尺與線條路徑 |
| 測試 | pytest、Vitest、Playwright、axe-core |
| 品質與安全 | ruff、bandit、pip-audit、npm audit、gitleaks、Dependabot |
| 部署 | GitHub Actions、GitHub Pages |

```mermaid
flowchart LR
  A["Open-Meteo Air Quality API<br/>CAMS Global 模型估算"] --> P
  W["Open-Meteo Forecast API<br/>10 公尺風場"] --> P
  P["Python 資料流程<br/>run_all.py --mode api --require-api<br/>來源驗證失敗即停止建置"] --> S["依時間切分<br/>訓練 70% / 校準 15% / 測試 15%"]
  S --> M["每個時距一個 ridge 迴歸<br/>分割式保形區間 · 測試期對比基準"]
  P --> R["異常、時序關聯、情境模擬"]
  M --> E["匯出 JSON<br/>manifest.json（各檔 SHA-256）<br/>provenance.json（輸入 SHA-256）"]
  R --> E
  E --> G["GitHub Pages 工作流程<br/>每天 4 次排程與 main 推送<br/>建置 → 體積預算 → 正式資料 E2E → 部署 → 線上檢查"]
  G --> B["瀏覽器<br/>Web Crypto 重算 SHA-256 並比對 manifest"]
  C["CI 關卡（PR 與 main）<br/>pytest 覆蓋率 ≥ 90%、匯出可重現<br/>typecheck、lint、vitest 覆蓋率、E2E 與無障礙<br/>gitleaks、bandit、ruff、pip-audit、npm audit"] -.-> G
```

### 專案結構

```text
aqi-anomaly-dashboard/
├── run_all.py               # 資料流程入口：抓取 → 前處理 → 分析 → 匯出 JSON
├── run_project.bat          # Windows 一鍵驗證／預覽
├── config.yaml              # 隨機種子、範例與 API 模式設定
├── config/stations.yaml     # 測站座標登錄（含來源與驗證日期）
├── src/
│   ├── fetch_open_meteo.py  # 公開 API 抓取與驗證（逾時、重試、合理範圍）
│   ├── fetch_map_grid.py    # 地圖用的 34 格 CAMS 資料（選用，失敗不影響其他頁）
│   ├── preprocess.py        # 前處理與時間邊界
│   ├── analytics/           # 預報、保形區間、異常、時序關聯、情境模擬、漂移
│   ├── export_web.py        # 匯出網站 JSON、manifest 與 provenance
│   └── release_guard.py     # 公開發布前的檔案與密鑰檢查
├── tests/                   # pytest
├── web/                     # React 網站
│   ├── src/routes/          # 各頁面
│   ├── src/components/      # 共用元件（導覽、圖表、icon、狀態畫面）
│   ├── src/lib/             # 路由、資料載入與驗證、瀏覽器端計算
│   ├── e2e/                 # Playwright 測試
│   └── scripts/             # 首頁預先輸出、體積預算、重拍截圖
├── docs/                    # 方法、資料契約、部署、驗收與截圖
└── .github/workflows/       # quality、security、pages
```

## 快速開始

需求：Python 3.12、Node.js 22。不需要任何 API key。

```bash
# 1. 安裝 Python 套件（使用鎖定版本）
python -m pip install -r requirements.txt -c requirements-lock-py312.txt

# 2. 產生資料：範例模式（固定種子、可重現、離線可用）
python run_all.py --mode sample
#    或抓取真實公開資料（抓不到就失敗，不會改用範例資料）
python run_all.py --mode api --require-api

# 3. 啟動網站
cd web
npm ci
npm run dev
```

資料流程會把網站用的 JSON 寫到 `web/public/data/`；這些產出檔不進版本控制。

### Windows 一鍵驗證

```bash
run_project.bat --validate
```

用範例資料跑完整資料流程，接著 pytest、bandit、ruff、pip-audit，以及網站的 typecheck、lint、vitest 覆蓋率、建置與體積預算，最後不啟動網站。不帶參數則建置後在 `http://127.0.0.1:4173` 開啟預覽。

## 測試

| 層 | 指令 | 內容 |
| --- | --- | --- |
| Python | `python -m pytest` | 181 項：分析邏輯、時間邊界、API 驗證與重試、匯出、發布檢查、工作流程設定；分析與匯出覆蓋率須 ≥ 90% |
| 單元測試 | `cd web && npm run coverage` | 157 項：路由、資料驗證、出門時段、預報對照、圖表版面、焦點管理等；覆蓋率門檻 85%（分支 75%） |
| 型別與風格 | `npm run typecheck && npm run lint` | TypeScript 嚴格檢查、ESLint |
| 體積預算 | `npm run build && npm run size` | 首屏 JS ≤ 200 KB gzip、首屏資料 ≤ 800 KB |
| E2E | `npm run e2e`（需先 build） | 93 個情境 × 4 種裝置（桌面淺色、桌面深色、平板、手機）＝ 372 項：使用流程、版面、效能、CSP、axe 無障礙 |

測試項數為撰寫時的數字，會隨功能增減。

**本機跑 E2E 的兩個注意事項**

- 本機只有範例資料時，`production-data.spec.ts` 會失敗，這是預期的：它要求真實的 Open-Meteo 資料，由 CI 以公開 API 資料執行。
- E2E 預設使用 4183 埠（刻意避開 Vite 預覽的 4173），而且本機會沿用已在該埠執行的伺服器。如果那個埠被其他程式占用，測試會連到錯的網站而大量失敗（資料檔回傳 HTML）。這時改用其他埠：

```bash
E2E_PORT=4199 npm run e2e                 # macOS / Linux / Git Bash
$env:E2E_PORT="4199"; npm run e2e         # PowerShell
```

## 部署與自動更新

`Static Pages` 工作流程在 `main` 有新提交時，以及每天 4 次排程時執行：

1. 以嚴格模式抓取 Open-Meteo 資料。失敗會等 90 秒整段重抓，最多 3 次。
2. 跑完整資料流程並建置網站，檢查體積預算。
3. 用剛抓到的真實資料跑 `production-data.spec.ts`。
4. 把原始碼版本與 index.html、theme.js、JS、CSS、每個資料檔的雜湊寫進 `deployment.json`，部署到 GitHub Pages。
5. 線上檢查：確認資料來源標示、原始碼版本與每個檔案的雜湊都和這次部署相符。

任何一步失敗都不會發布，網站維持上一個成功的版本。設定細節見 [GitHub Pages](docs/GITHUB_PAGES.md) 與[部署指南](docs/deployment.md)。

## 工程細節

**資料正確性**

- **不回退、不造假**：正式建置以 `--require-api` 執行，公開來源失敗就停止，不讀舊 CSV、不改用合成資料。來源數值有寬鬆的合理上限（PM2.5 1,500、PM10 3,000、臭氧 1,200、一氧化碳 60,000 μg/m³），超出就拒絕發布，但沙塵暴這類真實極端值仍可通過。
- **嚴守時間邊界**：前處理只向前填補最多 3 小時，不借用未來值；並有測試確認改動未來資料不會影響訓練結果。
- **區間誠實而非好看**：P50 不加校準期偏差位移；覆蓋率每次建置重新計算，未達目標就照實標示。
- **Python 與瀏覽器一致**：出門規劃與情境模擬在瀏覽器端計算，以 parity 案例比對 Python 實作的結果。

**可靠性**

- **撐過暫時性逾時**：單次請求等 20 秒連線、60 秒讀取並重試 3 次；部署流程與 PR 的真實資料檢查再整段重抓最多 3 次。
- **出問題時說人話**：每個資料檔最多等 20 秒，逾時會明說；開著舊分頁的人在網站更新後切換頁面，會看到「網站剛更新過，請重新載入」，而不是英文技術訊息。

**前端體驗**

- **慢手機也先看到東西**：首頁的標題與選單在建置時寫進 HTML，程式還沒到就能點，按下的按鈕會保留；圖表程式與首屏以下的區塊分開下載，不擋住答案。模擬 3G 與慢手機時，標題和選單都在約 1 秒出現；程式接手在 3G 仍要約 2 秒。這是模擬條件，實機會有出入，實測見[效能](docs/PERFORMANCE.md)。
- **鍵盤與讀屏友善**：切換地點後焦點留在切換器；手機上點異常事件時，焦點移到下方的詳情；情境模擬拖動滑桿時只朗讀預測結果；「跳到主要內容」連結在新分頁開啟時仍停在同一頁。E2E 以 axe 檢查 WCAG 2.2 AA 規則，嚴重與重大違規必須為 0。
- **網址帶錯也不會一片空白**：網址帶了沒有事件的地點時，異常事件頁會顯示全部事件並說明原因。
- **介面細節不加負擔**：每個頁面有自己的線條 icon，側欄、手機底部分頁列、首頁「接著可以看」卡片與分析頁標題共用；icon 是自繪的內嵌 SVG，不加套件也不多發請求，而且只當裝飾，意思仍由文字傳達。首頁四個地點的逐時色條依 AQI 等級上色；異常事件清單只在上下還有事件時讓邊緣漸淡。
- **導覽依寬度切換**：1200px 以上為左側目錄欄，641–1199px 為頂部導覽列，手機為底部分頁列：總覽、地圖、哪天、規劃四個常用頁，其餘收進「更多」。介面風格是「天氣 App × 實驗筆記」的天光版：品牌色是天空藍，綠、黃、橘、紅只代表 AQI 等級；總覽開頭是天空漸層，放預報最高的數值與 24 小時走勢；四個地點各占一列，每格一小時的色條從現在排到預報結束。設計規則見 [DESIGN.md](DESIGN.md)。

**安全**

- 靜態網站帶嚴格的 Content-Security-Policy，沒有內嵌 script，執行期不向第三方發出請求；CSV 匯出會中和試算表公式。
- GitHub Actions 只有唯讀權限（部署工作例外），所有 action 都釘在完整的 commit SHA，並有相依套件稽核、靜態分析與 Git 歷史密鑰掃描。

## 限制

- 模型格點不是地面測站，解析度約 45 公里；CAMS 原生 3 小時一筆，API 逐時輸出含插值。
- 情境模擬是條件相關的線性模型，不代表因果；調整滑桿不會改變真實大氣。
- 時序關聯只呈現資料的先後相關，不能證明污染傳播或因果。
- 80% 區間是經驗估計，實際覆蓋率可能低於 80%；網站會照實顯示。
- 預測區間、異常事件與模型成績只涵蓋四個地點；22 縣市用的是地圖網格的單一預報值，沒有區間。兩者都不是即時測站資料。

## 文件索引

| 文件 | 內容 |
| --- | --- |
| [docs/METHODS.md](docs/METHODS.md) | 方法說明與模型卡 |
| [docs/DATA_CONTRACT.md](docs/DATA_CONTRACT.md) | 資料來源契約與欄位 |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | 驗收規格（功能、效能、無障礙、安全） |
| [docs/GITHUB_PAGES.md](docs/GITHUB_PAGES.md) | GitHub Pages 設定 |
| [docs/deployment.md](docs/deployment.md) | 部署 |
| [docs/operations-checklist.md](docs/operations-checklist.md) | 更新與發布檢查 |
| [DESIGN.md](DESIGN.md) | 介面設計規則 |
| [SECURITY.md](SECURITY.md) | 安全政策與漏洞回報 |

## 參與開發

1. 從 `main` 開新分支，完成修改。
2. 提交前在本機跑過相關測試（Windows 可用 `run_project.bat --validate` 一次跑完）。
3. 開 pull request。`main` 受保護：只能經 PR 合併，分支須跟上最新的 `main`，並通過 9 項必要檢查（Python 與網站測試、真實資料整合、相依套件與密鑰掃描、Windows 啟動器、建置）；不允許刪除或強制覆寫。

修改網站外觀後，記得在 `web/` 執行 `npm run screenshots` 更新 README 截圖。

## 安全性、授權與致謝

- **安全性**：請透過 GitHub 的私人漏洞回報功能回報問題，不要在公開 issue 貼出金鑰或個資；詳見 [SECURITY.md](SECURITY.md)。
- **授權**：程式碼以 [MIT License](LICENSE) 釋出。資料來自 Open-Meteo 與 CAMS，另依其 CC BY 4.0 條款與非商業使用限制；設計參考的授權聲明見下方。
- **資料**：[Open-Meteo](https://open-meteo.com/)（CC BY 4.0）與 [Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/) 的 CAMS Global 預報。
- **設計參考**：版面與字體規則改編自 [awesome-design-md](https://github.com/VoltAgent/awesome-design-md)（MIT），授權聲明見 [THIRD_PARTY_DESIGN_NOTICES.txt](THIRD_PARTY_DESIGN_NOTICES.txt)。

<!-- acceptance-review -->
## 獨立驗收

啟用專案的 Python 虛擬環境並裝好測試依賴後，從專案根目錄執行以下指令。工具會在暫存目錄重建目前的 Git 提交，並把指令、結果與日誌保存到 `reports/verification/`。

```sh
python verify.py recovery
python verify.py stress
python verify.py full
```

驗證畫面操作時，先依快速開始準備資料，再到 `web/` 執行 `npm run build` 和 `npm run e2e -- commute.spec.ts feature-workflow.spec.ts`。Playwright 會跑桌面亮色、桌面暗色、平板和手機四種設定。

窄螢幕的地圖縮放控制位於地圖上方。Tab 可移到放大、縮小與重設控制。

持續壓力測試可執行 `python verify.py stress --seconds 1800` 或 `python verify.py stress --seconds 7200`。完整結果與取樣進度都會保存在驗證報告目錄。

### 歷史壓力測試紀錄

隔離環境對 `3b24abf` 的建置執行 30 分鐘連續切頁，共 32,345 次，瀏覽器錯誤 0。模擬資料回應 503 後，重新載入至可用約 151.1 毫秒。重現可在乾淨提交執行 `python verify.py stress --seconds 1800`。

[測試與驗收證據](docs/TESTING.md) · [效能與截圖](docs/PERFORMANCE.md) · [回滾演練](docs/RECOVERY.md) · [版本紀錄](CHANGELOG.md)

## 收藏與比較

在測站頁加入常用地點後，從另一個測站即可直接規劃共同時段。清單可依出發時間或兩地最高 AQI 排序，保守模式採 P90，一般模式採 P50。同分時按最早出發排序。CSV 會保留清單順序，上方仍顯示最早時段。

清單只在本機瀏覽器儲存識別碼。跨分頁同步，移除後會更新。若瀏覽器封鎖儲存，會提供提示，仍可手動選擇兩地。過期的項目會從畫面隱藏。

沿用既有常用地點選取第二地，地圖與表格可依名稱、縣市或空氣分級同步篩選。地圖接受台、臺兩種寫法。排序依選定規則取兩地最高值，門檻不變。

## 地圖播放與三地出門規劃

地圖時間軸提供 0.5×、1×、2×。雙地出門規劃可加選第三地點，沿用區間、時數和門檻。只有三地均有連續有效預報時才列為候選，任一地點缺少區間時採點預報。雙地區塊可下載雙地結果。三地區塊可下載所有符合條件的 CSV，也可展開全部時段，逐筆加入行事曆。

## 我的空品首頁與戶外活動

在首頁選取常用縣市，可一次查看最多三地的 AQI、明日白天預報最高值及通勤入口。明日預報若只涵蓋部分白天，畫面會標示可用時段。快照超過一天時，摘要只列最後一筆 AQI。

在「哪天適合出門」選擇縣市後，散步、跑步與騎車分別預設 1、2、3 小時。可調整時長及 AQI 門檻。系統比較每天 6 至 22 點間的連續完整時段，優先列出最高 AQI 最低的一段。若所有時段都超出門檻，畫面會說明原因。在「戶外活動規劃」可限定上午（6 至 12 點）、下午（12 至 18 點）或晚間（18 至 22 點）。整段活動都須落在選定範圍，按「全部」可恢復 6 至 22 點。

## 保存通勤行程

在「我的通勤」選擇住處、目的地與往返時間，再展開「保存的通勤行程」並命名。最多六組，名稱須唯一。載入會依目前快照重新估算。移除保存項目時會保留畫面上的選擇。行程保存在本機瀏覽器，分享網址不會帶入行程。
