# 技術規格書 (Technical Specification)

## 1. 核心技術棧 (Tech Stack)
依據專案 `rules.md` 強制規定，不得隨意更改：
- **Backend (後端)**： Python 3.10+, FastAPI。依賴管理工具強制使用 `uv`（禁止 pip/poetry）。
- **Frontend (前端)**： Next.js (App Router) + TypeScript + TailwindCSS。
- **Vector Database (向量庫)**： ChromaDB (使用本地 persistent 模式)。
- **LLM / Embedding (語言模型)**： Google Gemini API。生成強制使用 `gemini-2.5-flash`，向量化**絕對強制使用** `"models/gemini-embedding-001"` (不可擅自替換為其他字串，這是專案鐵律)。
- **Graph Visualization (圖譜視覺化)**： 未來擴展強制使用 `react-force-graph-2d`。

## 2. 系統資料流 (Data Flow)
1. **上傳階段 (Ingestion Flow)**：
   - 前端發送上傳要求 -> FastAPI 接收並轉由 `BackgroundTasks` 啟動非同步處理，即時回傳 Task `job_id` 回前端。
   - Background Task：文檔 Parsing -> Chunking -> 使用 Gemini API 進行 Embedding -> 寫入本地 ChromaDB。
2. **檢索與問答 (Query Flow)**：
   - 使用者發送 Chat Request。
   - Backend 針對問題文字作 Embedding -> 前往 ChromaDB 尋找 Top-K 語意相似 Chunk 向量。
   - Backend 將檢索的 Context 片段（Chunks）塞入 Gemini System Prompt -> 產生最終回答。
   - **關聯綁定**：前後端必須透過 `chunk_id` 互相綁定，回答時即同時輸出檢索來源 (Retrieved Chunks) 與未來圖譜中發亮的關聯位置。

## 3. API 列表 (API Endpoints)
所有請求路徑前綴 (Prefix): `/api/v1`

- `POST /documents/upload` 
  - 要求：接收檔案上傳 (Multipart form)。
  - 回應：`{"job_id": "...", "doc_id": "..."}`
- `GET /documents/status/{job_id}`
  - 功能：查詢背景處理任務進度與狀態 (如 processing, completed)。
- `GET /documents`
  - 功能：回傳所有已被索引的文件列表與 Metadata。
- `DELETE /documents/{doc_id}`
  - 功能：刪除特定文件，並連帶清除該文件存在資料庫中的 Vectors/Chunks/Graph db 紀錄。
- `POST /chat/query`
  - 要求：`{"query": "...", "mode": "vector" | "hybrid"}` (針對未來的模式轉換設計參數)。
  - 回應：回傳 AI 回覆字串，以及 Retrieved Context (含 source, score, 以及截斷文字) 和預留的 `highlighted_node_ids`。

## 4. YAGNI 清單 (You Aren't Gonna Need It - 絕對禁止)
遵守輕量級原則，嚴格執行以下禁止項目：
- **禁止 Celery 與 Redis**：不要為異步任務設立完整任務佇列服務，所有背景處理一律只用 `FastAPI BackgroundTasks`。
- **禁止 Neo4j 等巨型圖資料庫**：不用殺雞用牛刀，Graph 結構將單純以 SQLite 的 5 張表格解決。
- **無縫 Streaming (SSE)**：不要優先考慮 SSE 生成字元串流 (Streaming UI)，初版直接等待生成完畢回傳完整結構 JSON。
- **多餘的 UI 狀態庫**：不需要 Redux / Zustand，使用 React 內建 Hooks 加上 localStorage 處理深色及模式開關即可。
