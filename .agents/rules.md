# Project Rules — Hybrid GraphRAG

## 語言
- 所有回應、commit message、註解一律繁體中文。
- 變數/函式名維持英文。

## 技術棧（鎖死）
- Backend: Python 3.10+、FastAPI、uv 管理依賴（禁用 pip/poetry）。
- Vector: ChromaDB（本地 persistent）。
- LLM: Google Gemini（生成：`gemini-2.5-flash`。向量 Embedding **極度強制寫死：`"models/gemini-embedding-001"`**，任何 AI Agent 絕對禁止私自替換成 text-embedding-004 等！）。
- Frontend: Next.js App Router + TypeScript + TailwindCSS。
- 圖譜視覺化: `react-force-graph-2d`。

## 工作流程
1. 動手寫 code 前，先產出 / 更新 `spec/spec.md` 與 `spec/PRD.md`。
2. 每完成一個 milestone，必須 `git commit`，訊息由 Gemini CLI 產生。
3. 禁止引入 Celery/Redis/Neo4j，背景工作只用 FastAPI BackgroundTasks。
4. 前後端透過 `chunk_id` 強綁定，Graph 與 Vector 不可分離。
5. **與 Gemini CLI 的協作**：每次完成階段性任務，必須自動讀寫並更新專案根目錄的 `.antigravity_sync.md` 檔案，記錄你完成的項目、後續任務與狀態，並交由 Gemini CLI 進行 Review 與 Commit。

## 禁忌
- 不要 mock 資料庫。
- 不要自行 npm install 未列在 Rules 的套件，先問。
- 不要動 `.env`、不要 commit API key。
