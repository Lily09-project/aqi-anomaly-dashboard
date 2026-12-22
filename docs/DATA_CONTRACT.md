# 發布資料契約

Open-Meteo 提供 CAMS 模型資料。匯出前保留格點、原始解析度、時間及缺值資訊。以時間分隔驗證資料，監看基準誤差與預測區間覆蓋。逐時指標取有效污染物分指標最大值。

資料目錄的 manifest.json 必須同時包含 schema_version 和 files。讀取每份 JSON 前先核對原始位元組的 SHA-256。版本不符、摘要不同或無效 UTF-8 皆須拒絕。

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)
