# 發布資料契約

Open-Meteo 提供 CAMS 模型資料。匯出前保留格點、原始解析度、時間及缺值資訊。以時間分隔驗證資料，監看基準誤差與預測區間覆蓋。逐時指標取有效污染物分指標最大值。

資料目錄的 manifest.json 必須同時包含 schema_version 和 files。讀取每份 JSON 前先核對原始位元組的 SHA-256。版本不符、摘要不同或無效 UTF-8 皆須拒絕。

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)

## 資料來源契約

## 正式資料

正式網站由 GitHub Actions 每天 4 次（約每 6 小時）擷取公開模型資料，網站本身只讀取已驗證的靜態 JSON。

| 欄位 | 正式來源 |
| --- | --- |
| 空品與美國 AQI | Open-Meteo Air Quality API 的 CAMS Global |
| 風速、風向 | Open-Meteo Forecast API |
| 地點 | 臺北、臺中、高雄、花蓮四個固定查詢錨點；地圖使用 API 回傳的實際 CAMS 網格中心 |
| 解析度 | CAMS Global 約 45 公里、原生每 3 小時；Open-Meteo API 逐時輸出含插值 |
| 時區 | Asia/Taipei |

Open-Meteo 可免註冊、免 API key 呼叫。免費 API 限非商業用途；資料需依 CC BY 4.0 歸屬 Open-Meteo 與 CAMS。請先閱讀 [Open-Meteo 使用條款](https://open-meteo.com/en/terms)。

API 提供美國 EPA AQI 與污染物濃度。臭氧、PM 與 CO 使用 API 回傳的 μg/m³ 單位；風速統一以 m/s 取得。使用者介面明示模型估算、格點解析度、原生時間間隔及非測站資料。健康決策應以環境部官方資訊為準。

每次擷取同時要求過去天數與當天（`forecast_days=1`），只保留擷取當下已開始的時段、捨棄尚未發生的時段，讓 24 小時預報從擷取時間起算；只用 `forecast_days=0` 會讓資料停在前一天 23:00。網站以資料時間顯示資料距今多久，超過 30 小時未更新會提示資料可能過時。

Open-Meteo API 回傳逐時序列，底層 CAMS Global 模型原生為 3 小時資料；逐時輸出的中間值由 API 插值，不代表新增觀測，也不提高模型原生解析度。來源 metadata 與資料頁會區分原生模型頻率與 API 輸出頻率。

## 地圖網格（`map.json`）

地圖另外向同一個 Air Quality API 要求 34 個 CAMS Global 網格，與模型使用的四個地點分開。CAMS Global 網格中心是 0.4° 的整數倍，請求直接指定中心座標，並核對回傳座標與中心相差不超過 0.11°。API 回傳的座標只到 0.1°，不能用來判斷兩地是否同一格；2026-12-24 實測 34 格數值序列全部互異。

- 時間範圍是擷取當下往前 48 小時、往後 24 小時。往後的部分是 CAMS 模型預報，與本站 ridge 模型的預報無關。
- `counties` 是縣市政府所在地落在該格的縣市，`near` 是距離中心最近的縣市政府，只用來命名，不代表行政區範圍。
- 每格一個數值，不做空間內插。污染物顏色只表示濃度高低；官方分級使用 8 或 24 小時平均，不能直接套用逐時值。
- `status`：`ok`、`sample`（合成資料，每格取最近的測試站）、`unavailable`。抓取失敗、任一格不合格，或網格時間與主資料相差超過 48 小時，都是 `unavailable`；舊網格檔會先刪除，不會沿用。

## 來源狀態

| status | data_source | 意義 |
| --- | --- | --- |
| success | Model Estimate | API 回應、四個獨立格點、時間軸、欄位、數值與輸入檔 SHA-256 均通過驗證 |
| success | Sample Data | 本機或 PR 使用的固定種子測試 fixture |
| fallback | Sample Data | 上游 API 失敗；只能用於非正式本機/PR 預覽 |
| unknown | Unknown | metadata 不存在、格式錯誤或無法驗證 |

正式建置執行 python run_all.py --mode api --require-api。API、來源 metadata 或輸入雜湊任一未通過，就以失敗結束；不採用快取 CSV，不回退合成資料，也不部署舊或不完整的輸出。

## Metadata 與安全邊界

reports/metrics/source_metadata.json 僅記錄來源、解析度、時間範圍、欄位摘要、輸入檔 SHA-256 與安全化錯誤類型；不保存 API 回應內容。Open-Meteo adapter 使用固定 HTTPS 端點、限制回應大小、拒絕 redirect、驗證回傳來源與臺灣格點範圍，並在完整驗證前不覆寫既有快照。

公開來源：

- [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api)
- [Open-Meteo Forecast API](https://open-meteo.com/en/docs)
- [CAMS / Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/)
- [Open-Meteo 使用條款與授權](https://open-meteo.com/en/terms)

合成 fixture 僅供測試、PR preview 與分析方法已知答案驗證；正式 Pages 工作流程不得以 fixture 代替 API 資料。

## 預報紀錄

正式站每次部署都會把當次預報加入 `data/forecast-history.json`，由 `src/forecast_archive.py` 產生。

- `snapshots`：每筆一份預報。`origin` 是資料末端時間，三個陣列依序是之後 1 至 24 小時的 P10、P50、P90。`saved_at` 是保存時間（UTC），`revision` 是程式版本。已保存的預報不會改寫；同一個 `origin` 只保留第一份。
- `later_values`：同一來源後來回傳的 AQI，只收錄曾經預報過的時段。上游修訂時會更新，超出上游約 60 天的回傳範圍後不再變動。這是 CAMS 模型估算，不是測站實測。缺值不補。
- 從第一次部署開始累積，更早的預報沒有保存，也不回推。
- 此檔的 SHA-256 寫進 `manifest.json`，由「預報準不準」頁載入並核對；部署後另由 `deployment.json` 核對。本機與 PR 建置沒有這個檔案，manifest 不會列出它，頁面會顯示沒有存檔。
- 對照方式：`later_values` 有值且時間已過的小時才配對。「維持現狀」用 `later_values` 在 `origin` 那個小時的值，沒有就不比較。可對照的預報滿 28 份、且分布在 7 個不同日期，頁面才下結論。

## 地圖資料

`map.json` 包含資料狀態、0.4 度格點、台北時間序列、各圖層單位與濃度。小時序列採連續整點，格點座標不得重複，各圖層長度與時間軸一致。缺值保留為 null。若格點暫時無法取得，匯出 unavailable 與空陣列，其他頁面可繼續使用。
