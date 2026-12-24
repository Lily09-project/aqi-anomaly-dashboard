# 技術債

行數與循環匯入由 `verify.bat architecture` 列出。

|項目|影響|處理方式|
|---|---|---|
|`src/fetch_aqi_data.py`、`src/fetch_open_meteo.py` 各有一個超過 120 行的函式|修改擷取流程時較難審閱|下次改動時先拆出驗證與寫檔步驟|
|`docs/data-contract.md` 與 `docs/DATA_CONTRACT.md` 並存|在不分大小寫的檔案系統容易混淆|併成一份並更新引用|
|地圖資料未進入 production-data 測試|來源欄位改名時，要到重新部署才會發現|加入正式資料的契約檢查|

[架構](ARCHITECTURE.md) · [後續規劃](ROADMAP.md)
