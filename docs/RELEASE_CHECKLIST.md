# 發布核對

Open-Meteo 提供 CAMS 模型資料。匯出前保留格點、原始解析度、時間及缺值資訊。以時間分隔驗證資料，監看基準誤差與預測區間覆蓋。逐時指標取有效污染物分指標最大值。

1. 記錄基準提交與來源時點，確認沒有追蹤原始私有資料。
2. 跑完整驗證、跨瀏覽器及兩版回滾，檢視所有略過案例。
3. 核對最新 PR 提交與必要檢查，通過後合併。
4. 等待 Pages smoke，核對部署摘要、GitHub 和本機版本。

[驗證入口](TESTING.md) · [復原演練](RECOVERY.md)

## 本次功能複驗

- [ ] 在首頁保存縣市並重新整理，核對 AQI、明日預報與通勤入口。
- [ ] 切換戶外活動、時長與門檻，核對推薦時段，確認預報過期時會停止推薦。
- [ ] 在出門規劃加選第三地，逐筆核對 CSV 地名、AQI 與時間，確認行事曆起訖和所選時段一致。

### 發布核對

- [ ] 設定騎車三小時，逐一核對上午、下午及晚間的起訖時間，切回全部並確認過期預報隱藏規劃器。
- [ ] 外部人工驗收待驗，於正式站重做此項操作，記錄版本和裝置。
- [ ] 在 web 目錄執行 `npm run build`，再執行 `npm run e2e -- small-upgrades.spec.ts`，核對桌機淺色、深色、平板和手機的結果。
- [ ] 合併後核對本機 main、GitHub main 和 Pages 部署來源的完整提交編號，記錄部署工作流程連結。
- [ ] 外部驗收待驗。另於正式站操作上述三項功能，記錄裝置、資料時間、版本與結果。

## 前端改版驗收

- [ ] 在 web 目錄執行 `npm run e2e -- page-guide.spec.ts`。確認鍵盤跳轉、空清單與回到頁首行為，並核對三天預報選擇的縣市仍然相同。

- [ ] 選取常用縣市，再查看首頁測站清單。核對卡片占滿列寬、地圖文字對比及過期預報提示。
- [ ] 在 web 目錄執行 `npm run e2e -- design-layout.spec.ts` 與 `npm run e2e -- --config=playwright.engines.config.ts`，核對溢出、導覽與資料復原。
- [ ] 外部人工驗收待驗。部署版本核對一致後，再驗證正式資料畫面，執行 `npm run screenshots` 更新 README 圖片。


## 常用縣市與外出規劃及共用操作驗收

- [ ] 核對常用縣市與地圖、逐時高低、通勤差值、戶外時段及多地比較。切換至過期、缺測與不同門檻，確認不會拿過期預報推薦。
- [ ] 在 web 目錄執行 `npm run build`、`npm run size`、`npm run lint`、`npm test` 與 `npm run e2e -- round-three.spec.ts page-tools.spec.ts table-pager.spec.ts design-layout.spec.ts`。
- [ ] 驗證寬表格按鈕與鍵盤、200% 文字、深淺色、捷徑排序與重載、關閉紀錄、重設及剪貼簿失效時的手動複製。
- [ ] 確認 PR 檢查與 Pages 部署成功，逐一比對本機 main、GitHub main 及 deployment.json 的 source_sha。
- [ ] 外部人工驗收待驗。另記裝置、瀏覽器版本、資料時間與正式站操作結果。
