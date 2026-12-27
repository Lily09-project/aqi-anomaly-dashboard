# 技術債

行數與循環匯入由 `verify.bat architecture` 列出。

|項目|影響|處理方式|
|---|---|---|
|`src/fetch_aqi_data.py`、`src/fetch_open_meteo.py` 各有一個超過 120 行的函式|修改擷取流程時較難審閱|下次改動時先拆出驗證與寫檔步驟|

[架構](ARCHITECTURE.md) · [後續規劃](ROADMAP.md)
