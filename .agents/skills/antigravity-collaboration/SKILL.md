---
name: antigravity-collaboration
description: 協調 Gemini CLI 與 Antigravity 之間的進度追蹤與程式碼審查。當被指示追蹤 Antigravity 的進度、審查其產生的程式碼，或透過共享同步檔案協調任務完成時，請使用此技能。
---

# Antigravity 協作協議

此技能提供了一個標準協議，讓 Gemini CLI 和 Antigravity 無縫協作，確保兩個代理都了解專案的當前狀態，並且可以審查彼此的工作。

## 核心機制：同步檔案 (Sync File)

所有的進度、狀態和審查請求都記錄在專案根目錄的一個檔案中：`.antigravity_sync.md`。

如果在協作開始時此檔案不存在，你必須使用 `references/sync_template.md` 提供的模板來建立它。

## 工作流程：當 Antigravity 完成一個步驟時

1. **檢查同步檔案：** 讀取 `.antigravity_sync.md` 以確認 Antigravity 剛剛完成了什麼（查看 `待審查 (Pending Reviews)` 或 `當前任務 (Current Tasks)`）。如果使用者只是告訴你 Antigravity 完成了一個步驟，請自行更新同步檔案以反映此狀態。
2. **審查程式碼：** 使用 `git status` 和 `git diff` 檢查 Antigravity 更改的檔案。
3. **驗證品質：**
   - 確保程式碼符合專案的規則（請參考 `GEMINI.md`）。
   - 檢查是否符合 Clean Code 原則、模組化設計以及 Type Hinting（如果是 Python）。
   - 如果適用，確保依賴項是透過 `uv` 管理。
4. **提供反饋或提交 (Commit)：**
   - 如果程式碼需要修改，請在同步檔案的 `反饋 (Feedback)` 區塊中記錄問題，並通知使用者，以便他們將問題轉交給 Antigravity。
   - 如果程式碼沒有問題，請執行 Git Commit，使用 Conventional Commits 格式，並解釋更改的目的和內容。
5. **更新狀態：** 在 `.antigravity_sync.md` 中將任務從 `待審查 (Pending Reviews)` 移至 `已完成任務 (Completed Tasks)`。

## 工作流程：當 Gemini CLI 完成一項任務時

1. **提交更改 (Commit)：** 在你完成並驗證你的程式碼更改後，進行 Commit。
2. **更新同步檔案：** 將完成的任務新增至 `.antigravity_sync.md` 的 `已完成任務 (Completed Tasks)` 區塊。
3. **交接任務：** 在同步檔案中明確說明後續步驟是什麼，並將其指派給 Antigravity（記錄在 `Antigravity 的後續任務 (Next Tasks for Antigravity)` 區塊）。