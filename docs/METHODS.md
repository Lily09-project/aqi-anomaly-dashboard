# 方法驗證

Open-Meteo 提供 CAMS 模型資料。匯出前保留格點、原始解析度、時間及缺值資訊。以時間分隔驗證資料，監看基準誤差與預測區間覆蓋。逐時指標取有效污染物分指標最大值。

以固定亂數與獨立手算公式交叉比對。測試原始碼見 [獨立參考案例](../tests/test_independent_oracle.py)。

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)
