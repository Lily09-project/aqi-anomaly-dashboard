# 資料流程

Open-Meteo 提供 CAMS 模型資料。匯出前保留格點、原始解析度、時間及缺值資訊。以時間分隔驗證資料，監看基準誤差與預測區間覆蓋。逐時指標取有效污染物分指標最大值。

```mermaid
flowchart LR
  source[來源與時間檢查] --> model[分析模組]
  model --> files[JSON 與 manifest]
  files --> verify[瀏覽器摘要與版本核對]
  verify --> pages[頁面與互動]
```

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)
