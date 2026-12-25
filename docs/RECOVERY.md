

<!-- acceptance-review -->
# 隔離回滾

保留舊版 80b1b35 和新版 9d8514e 的完整建置。各自依 README 產生資料，進入 web 執行 npm ci 與 npm run build。先安裝對應的 Playwright Chromium，再於根目錄執行以下命令，替換兩個路徑。

    verify.bat rollback --previous ../old/web/dist --candidate ../new/web/dist

驗證器比對每份資料 manifest，兩版總摘要須不同。瀏覽器在本機模擬子路徑，攔截 manifest 並回傳 503，確認警示後切回舊版全部檔案。重載須還原舊首頁標題與完整目錄摘要，且無未處理例外。此次從開始切回到首頁復原耗時 328 ms，兩個建置均以唯讀方式載入。這是本機演練，不含平台部署等待。見[紀錄](verification/rollback.json)。

正式事故先停止發布，保存失敗 run 與提交識別，重新部署已驗證的完整產物。不可只替換個別 JSON。若上游資料會更新，重新建置後須再次核對資料時效、來源和版本。以 deployment.json 的 source_sha、資產摘要及 Pages smoke 作最後確認。

## 預報紀錄

預報紀錄存在正式站上，每次部署先取回並核對 SHA-256。讀不到或摘要不符時部署會停止，原網站不變。

回滾到沒有這項功能的版本，會讓紀錄從網站消失。每次部署另存一份 Actions 產物 `forecast-history`，保留 90 天。還原時下載最後一份產物放進 repo，在 `pages.yml` 的保存步驟暫時加上 `--previous <檔案>`，部署成功後再移除這兩處變更。
