# 完整操作流程：從 Antigravity 載入到完成

> 每一步都是可複製貼上的指令或 prompt。照著走就能完成整個專案。

---

## Phase 0｜環境準備（5 分鐘）

### 0-1. 確認工具已安裝
```bash
# 終端機依序確認
antigravity --version    # Antigravity IDE
gemini --version         # Gemini CLI
uv --version             # Python package manager
node --version           # Node.js v18+
echo $GOOGLE_API_KEY     # 確認有值
```

### 0-2. 用 Antigravity 開啟專案
```bash
cd /Users/kevinluo/google-agent-ecosystem/Antigravity-work/Normal-RAG2Graph-Project
antigravity .
```

### 0-3. 確認 Antigravity 載入 Rules
打開 Antigravity 後，在 Agent 面板確認它已讀取：
- `.agents/rules.md` ← 專案憲法
- `.agents/skills/` 下 4 個 skill 檔案

可以問 agent 驗證：
```
你有讀到 rules.md 嗎？列出你知道的技術棧限制。
```
agent 應該回答：FastAPI + uv、ChromaDB、Gemini、Next.js + Tailwind... 確認載入正確。

---

## Phase 1｜M0：AI Studio 設計 RAG UI（15 分鐘）

### 1-1. 開啟 AI Studio
瀏覽器打開 https://aistudio.google.com → 新對話

### 1-2. 貼入 UI 設計 prompt（純 RAG 版，不提 Graph）
```
幫我設計一個 dark-mode 文件問答平台（RAG Chatbot）的完整 UI，用 React + TailwindCSS 寫一個可預覽的單頁元件。

這是一個「純向量檢索 RAG」平台，沒有知識圖譜功能。不要出現任何 graph、knowledge graph、entity、node 相關的 UI。

佈局：
- 左面板固定寬 450px：文件管理 + 聊天
- 右面板佔滿剩餘空間：顯示檢索到的原文片段（Retrieved Chunks）

左面板：
- 頂部：標題 "Smart RAG"，用 gradient 文字（藍→靛→紫），副標 "Document Q&A Engine"
- 有兩個 tab 可切換：Chat 和 Documents

Chat tab：
- 訊息氣泡列表（user = 靛藍漸層圓角靠右, assistant = 深灰卡片靠左）
- 底部圓形輸入框 + 送出按鈕
- 正在回覆時顯示三個跳動圓點

Documents tab：
- 頂部一個大的「Upload New Document」按鈕（靛藍漸層），支援 docx/pdf/txt
- 上傳中顯示 processing 卡片帶 spinner 和階段文字（parsing → chunking → vectorizing → completed）
- 已索引文件清單，每個有檔名、上傳時間、狀態 badge、垃圾桶刪除圖示
- 點文件有 hover 效果

右面板（Retrieved Context）：
- 預設空白狀態：中間顯示文件 icon + 「Ask a question to see retrieved chunks here」
- 當使用者問了問題後，顯示 top-5 檢索到的原文片段卡片：
  - 每張卡片：來源檔名、relevance score 進度條、text snippet（200 字截斷）
  - 卡片有微光邊框，依 score 高低排序

整體風格：
- 背景 slate-950, 卡片 slate-800/80, 邊框 slate-700/50
- glassmorphism: backdrop-blur, 半透明背景
- 字體用 sans-serif, 間距寬鬆
- 用 lucide-react 的 icon（Upload, Send, RefreshCw, FileText, MessageSquare, Database, Trash2, Search）

請產出完整可運行的 React 元件程式碼。
第一次普通 RAG 產出在: 
/Users/kevinluo/google-agent-ecosystem/Antigravity-work/Normal-RAG2Graph-Project/AI-studio-example/hybrid-graphrag-ui
/Users/kevinluo/google-agent-ecosystem/Antigravity-work/Normal-RAG2Graph-Project/AI-studio-example
請參考這一份前端先設計出第一次的普通 RAG UI
```

### 1-3. 保存設計產出
- AI Studio 如果有預覽 → 截圖
- 把截圖存到專案：`docs/ui-design-v1.png`
- 把 AI Studio 生成的 React code 存到：`docs/ui-design-v1-code.tsx`（僅參考用，不直接用）

### 1-4. 回到 Antigravity 確認
```
我剛在 AI Studio 設計了 RAG UI，截圖已存在 docs/ui-design-v1.png。
請確認你能看到這個檔案。
```

---

## Phase 2｜M1：寫 Spec（10 分鐘）

### 2-1. 在 Antigravity Agent 貼入 prompt
```
你是資深系統架構師。我要做一個 Hybrid RAG 平台：
- 使用者上傳 docx/pdf/txt，後端 chunk + embed 存 Chroma。
- 前端左邊 chatbot，右邊顯示文件清單。
- 未來會升級成 GraphRAG，要能在「普通 RAG」「GraphRAG」兩種模式切換。
- UI 設計稿見 docs/ui-design-v1.png

請依 rules.md，先產出 spec/spec.md 與 spec/PRD.md，涵蓋：
1. 技術棧 2. 資料流 3. API 列表 4. YAGNI 清單。
禁止寫任何 code，只寫 spec。完成後等我 review。
```

### 2-2. Review spec
Agent 產出後，打開 `spec/spec.md` 快速確認：
- [ ] 技術棧有沒有亂加東西（應該只有 Rules 裡列的）
- [ ] API 列表有沒有 POST /upload、GET /status、POST /query、GET /documents、DELETE /documents/{id}
- [ ] YAGNI 清單有沒有明確排除 Neo4j、Celery、SSE streaming
- [ ] 有提到未來 GraphRAG 升級路徑

不滿意就直接跟 agent 說哪裡要改。

---

## Phase 3｜M2：最小 RAG 後端（20 分鐘）

### 3-1. 在 Antigravity Agent 貼入 prompt
```
根據 spec/spec.md，呼叫 skill: fastapi-uv-setup + rag-pipeline，
建立 backend/：
- app/main.py：POST /upload、POST /query、GET /documents、DELETE /documents/{id}、GET /status/{job_id}
- app/rag_engine.py：parse_document、chunk_text、vectorize、query_vector
- 不要做 Graph、不要做 SQLite，純 Chroma。
- 用 BackgroundTasks 跑 ingestion，回傳 job_id，另開 /status/{job_id}。
完成後執行 `uv run uvicorn app.main:app --reload` 驗證啟動成功。
```

### 3-2. 等 agent 完成後，驗證
在 Antigravity 的終端機或外部終端機：
```bash
cd backend

# 確認 uv 有正確建立
cat pyproject.toml   # 應該看到 fastapi, chromadb, llama-index 等

# 啟動
export GOOGLE_API_KEY="你的 key"
uv run uvicorn app.main:app --reload
```

### 3-3. 用 curl 測試 API
另開一個終端機：
```bash
# 測試上傳
curl -X POST http://localhost:8000/api/v1/documents/upload \
  -F "file=@你的測試文件.docx"
# 應回傳 {"job_id": "...", "doc_id": "..."}

# 查狀態（把 JOB_ID 換成上面拿到的）
curl http://localhost:8000/api/v1/documents/status/JOB_ID

# 等 status=completed 後，測試問答
curl -X POST http://localhost:8000/api/v1/chat/query \
  -H "Content-Type: application/json" \
  -d '{"query": "這份文件在講什麼？"}'

# 列出文件
curl http://localhost:8000/api/v1/documents
```

### 3-4. 確認全通過再繼續
- [ ] 上傳成功，job_id 有值
- [ ] status 從 processing → completed
- [ ] query 回傳有意義的答案
- [ ] documents 列表有剛上傳的文件

---

## Phase 4｜M3：前端聊天介面（20 分鐘）

### 4-1. 在 Antigravity Agent 貼入 prompt
```
參考 docs/ui-design-v1.png 的 UI 設計，呼叫 skill: force-graph-ui（但這一版還沒 Graph，先不要 import ForceGraph）。

在 frontend/ 建立 Next.js App Router 專案：
- app/page.tsx：照設計稿，左 450px Chat + Data Index tab，右邊暫時顯示「Graph Coming Soon」佔位。
- 串接 http://localhost:8000/api/v1 的 /upload /query /documents /status。
- 用 Tailwind + lucide-react icon，深色 glassmorphism 風格。
- 上傳後每 2 秒 poll /status/{job_id}，完成後 refresh docs 清單。
- 刪除文件要 confirm 對話框。
跑 `npm run dev` 驗證。
```

### 4-2. 啟動前端
```bash
cd frontend
npm install
npm run dev
# 瀏覽器打開 http://localhost:3000
```

### 4-3. 端到端測試
確保 backend 還在跑（port 8000），然後在瀏覽器：
- [ ] 看到雙面板，左邊 Chat tab 有歡迎訊息
- [ ] 切到 Data Index tab，點 Upload 上傳文件
- [ ] 看到 processing 卡片帶 spinner
- [ ] 完成後文件出現在列表
- [ ] 切回 Chat tab，輸入問題，收到回答
- [ ] 右邊顯示 "Graph Coming Soon"

### 4-4. 如果 UI 不滿意
把 AI Studio 的截圖和當前截圖都給 agent：
```
目前前端長這樣（附截圖），但跟 docs/ui-design-v1.png 的設計有差距。
具體差異是：（描述哪裡不對）
請調整讓它更接近設計稿。
```

---

## Phase 5｜M4：第一次 Commit（5 分鐘）

### 5-1. 在 Antigravity 終端機或外部終端機
```bash
cd /Users/kevinluo/google-agent-ecosystem/Antigravity-work/Normal-RAG2Graph-Project

# 初始化 git
git init

# 加入所有檔案（.gitignore 已排除 node_modules, .venv 等）
git add .

# 用 Gemini CLI 產生 commit message
git diff --cached | gemini -p "你是 git commit 專家。
根據以下 diff，產生一行繁體中文 conventional commit，
格式：<type>: <description>，不超過 72 字元。只輸出訊息本體。"
```

### 5-2. 拿到 message 後 commit
```bash
# Gemini 會輸出類似：feat: 建立最小可用 Vector RAG 平台（含前後端）
# 複製它的輸出，貼進 commit
git commit -m "feat: 建立最小可用 Vector RAG 平台（含前後端）"
```

### 5-3. 推上 GitHub
```bash
gh repo create Normal-RAG2Graph --public --source=. --push
```

### 5-4. 設定 alias（往後都用）
```bash
# 加到 ~/.zshrc
alias gmsg='git diff --cached | gemini -p "產生繁中 conventional commit，格式 <type>: <desc>，不超過 72 字元，只輸出訊息"'
```

---

## Phase 6｜M5a：AI Studio 設計 GraphRAG UI（10 分鐘）

### 6-1. 回到 AI Studio，開新對話
```
我有一個 dark-mode RAG chatbot（左右雙面板），現在要升級成 GraphRAG。
幫我設計升級後的 UI，用 React + TailwindCSS。

右面板改成：
- 全版 force-directed graph（react-force-graph-2d）
- 節點依 group 自動著色（Person=藍, Concept=綠, Org=橘, Event=紅, Location=紫）
- 節點大小 = val 值
- Chat 回答後，相關節點 glow 高亮（靛藍放射漸層 + 外圈光環）
- 相關 link 兩端都命中時也高亮
- 自動 centerAt 重心 + zoomToFit

左面板新增：
- 點節點後在 Data Index tab 顯示「節點 grounding 側欄」：
  - 節點名稱 + group badge + val 數字
  - aliases 標籤列
  - 「支持這個節點的原文片段」卡片：filename, salience 進度條（靛→紫漸層）, text snippet
  - 「Chat about this Concept」按鈕
- 聊天輸入框上方加 toggle switch：「⚡ Vector Only ↔ 🕸 GraphRAG」
  - Vector Only 時右邊 graph 灰階 40% opacity
  - 用 localStorage 持久化

保持原有的 Upload、文件列表、刪除、Reset 功能。
```

### 6-2. 保存
- 截圖 → `docs/ui-design-v2-graphrag.png`
- code → `docs/ui-design-v2-code.tsx`（僅參考）

---

## Phase 7｜M5b：升級 GraphRAG 後端（25 分鐘）

### 7-1. 在 Antigravity Agent 貼入 prompt
```
現在要把 Milestone 2 的純 Vector RAG 升級成 Hybrid GraphRAG。
呼叫 skill: graph-extraction。

步驟：
1. 新增 backend/app/db.py，建立 5 張 SQLite 表（documents / chunks / entities / links / entity_chunks），schema 見 skill。
2. 修改 process_document：vectorize 後多跑一段「每 chunk LLM 萃取 entities+relations」→ upsert entities / entity_chunks / links。
3. 新增 /graph/data、/graph/node/{id}/chunks 兩支 API。
4. 修改 /chat/query：Chroma top-k → 反查 entity_chunks → 組 prompt 帶上 entities + relations → 回傳 highlighted_node_ids。
5. 舊的 /upload /query 行為不變，確保 Milestone 2 的功能仍正常。

完成後做一次端到端測試：上傳文件 → 檢查 graph.db → 問答 → 確認回傳 highlighted_node_ids。
```

### 7-2. 重啟後端驗證
```bash
cd backend

# 如果有舊的 chroma_db 和 graph.db，先清掉重來
rm -rf chroma_db graph.db raw

# 啟動
uv run uvicorn app.main:app --reload
```

### 7-3. 驗證 GraphRAG
```bash
# 上傳文件
curl -X POST http://localhost:8000/api/v1/documents/upload \
  -F "file=@你的測試文件.docx"

# 等完成後...

# 檢查 SQLite
sqlite3 backend/graph.db ".tables"
# 應顯示：chunks  documents  entities  entity_chunks  links

sqlite3 backend/graph.db "SELECT COUNT(*) FROM entities"
# 應該 > 0

# 測試 graph API
curl http://localhost:8000/api/v1/graph/data | python -m json.tool | head -30

# 測試問答（看 highlighted_node_ids）
curl -X POST http://localhost:8000/api/v1/chat/query \
  -H "Content-Type: application/json" \
  -d '{"query": "這份文件的核心概念是什麼？"}' | python -m json.tool
# 回傳應包含 "highlighted_node_ids": [...]
```

### 7-4. Commit
```bash
git add .
gmsg
git commit -m "$(gmsg)"
git push
```

---

## Phase 8｜M6：雙模式 + Graph UI（20 分鐘）

### 8-1. 在 Antigravity Agent 貼入 prompt
```
參考 docs/ui-design-v2-graphrag.png 的設計稿。

後端：
在 /chat/query 加一個 mode: "vector" | "hybrid" 參數。
- vector：只用 Chroma 檢索，不查 SQLite，不回傳 highlighted_node_ids。
- hybrid：走 GraphRAG 流程。
預設 hybrid。

前端（照設計稿 v2）：
1. 右面板：替換 "Graph Coming Soon"，import ForceGraph2D（dynamic, ssr:false），呼叫 skill: force-graph-ui 實作節點繪製、高亮、glow。
2. 新增 components/GraphView.tsx，實作 nodeCanvasObject 自定義繪製（節點大小=val, 顏色=group, 高亮=glow ring）。
3. 聊天輸入框上方加 toggle switch：「⚡ Vector Only ↔ 🕸 GraphRAG」。
4. Vector Only 時 graph panel 灰階 40% opacity，query 帶 mode="vector"。
5. state 用 localStorage 持久化。
6. 頁面載入時 GET /graph/data 拿節點資料。

跑起來驗證兩種模式都能正常問答。
```

### 8-2. 安裝前端新依賴（agent 應該會做，確認一下）
```bash
cd frontend
npm ls react-force-graph-2d || npm install react-force-graph-2d
npm run dev
```

### 8-3. 瀏覽器驗證
- [ ] 右面板出現 force graph，有節點有連線
- [ ] 節點依 group 不同顏色
- [ ] 切到 Vector Only → graph 灰階
- [ ] 切回 GraphRAG → graph 恢復彩色
- [ ] 問問題 → GraphRAG 模式下節點 glow 高亮
- [ ] Vector Only 模式下無高亮
- [ ] 重新整理頁面 → toggle 狀態持久化

### 8-4. Commit
```bash
git add .
gmsg
git commit -m "$(gmsg)"
git push
```

---

## Phase 9｜M7：反查高亮 + Grounding（15 分鐘）

### 9-1. 在 Antigravity Agent 貼入 prompt
```
照 docs/ui-design-v2-graphrag.png 設計稿，完成 chunk↔entity 的雙向反查 UI：

1. Chat 回覆後，收到 highlighted_node_ids → GraphView.tsx 算重心、centerAt、zoomToFit、glow。Link 兩端都命中也高亮。
2. 點任一 node → 切到 Data Index tab 顯示 grounding 側欄：
   - 節點名 + group badge + val
   - aliases 標籤列
   - GET /graph/node/{id}/chunks 的原文片段卡片，帶 salience 進度條（靛→紫漸層）
   - text snippet 最多 200 字
3. 「Chat about this Concept」按鈕，自動填入 "Tell me more about {node.name}" 並切回 Chat tab。
4. 每份文件右側垃圾桶圖示，刪除前 confirm。刪除後 refresh graph + docs。
5. 右上角 Reset Graph 按鈕，需二次確認，清空整個知識庫。
```

### 9-2. 最終驗證清單
在瀏覽器 http://localhost:3000 做完整測試：

**上傳流程**：
- [ ] 點 Upload → 選檔案 → 看到 processing spinner
- [ ] spinner 消失，文件出現在列表
- [ ] 右邊 graph 自動刷新，出現新節點

**問答 + 高亮**：
- [ ] GraphRAG 模式下問問題
- [ ] 回答出現後，右邊 graph 自動聚焦 + glow 對應節點
- [ ] 相關 link 也高亮

**節點 grounding**：
- [ ] 點一個發光節點 → 左邊自動切到 Data Index tab
- [ ] 看到節點名、group badge、aliases
- [ ] 看到原文片段卡片 + salience 進度條
- [ ] 點「Chat about this Concept」→ 自動切回 Chat tab + 填入問題

**刪除 + Reset**：
- [ ] 點文件旁邊垃圾桶 → confirm → 文件消失 + graph 更新
- [ ] 點 Reset Graph → confirm → 全清

**雙模式**：
- [ ] 切到 Vector Only → 問問題 → 沒有 highlight
- [ ] 切回 GraphRAG → 問同樣問題 → 有 highlight
- [ ] 刷新頁面 → toggle 記住狀態

### 9-3. 最後一次 Commit
```bash
git add .
gmsg
git commit -m "$(gmsg)"
git push
```

---

## Phase 10｜完成！最終確認

### 10-1. 用 Gemini CLI 做 code review
```bash
git diff main~3..HEAD | gemini -p "你是資深 code reviewer。
審查以下 diff，用繁體中文列出：
1. 最嚴重的 3 個問題
2. 做得好的 3 個地方
3. 一句話總評"
```

### 10-2. 用 Gemini CLI 產 README
```bash
cat backend/app/main.py frontend/app/page.tsx | gemini -p "根據這兩個檔案，
產生一份繁體中文 README.md，包含：
1. 專案簡介
2. 技術棧
3. Quick Start（backend + frontend）
4. API 列表
5. 螢幕截圖佔位符"
```

### 10-3. 檢查專案結構
最終目錄應該長這樣：
```
Normal-RAG2Graph-Project/
├── .agents/
│   ├── rules.md
│   └── skills/
│       ├── rag-pipeline.md
│       ├── fastapi-uv-setup.md
│       ├── graph-extraction.md
│       └── force-graph-ui.md
├── .gitignore
├── spec/
│   ├── spec.md
│   └── PRD.md
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── db.py
│   │   └── rag_engine.py
│   ├── pyproject.toml
│   ├── chroma_db/        ← .gitignore
│   ├── graph.db          ← .gitignore
│   └── raw/              ← .gitignore
├── frontend/
│   ├── app/
│   │   ├── page.tsx
│   │   ├── layout.tsx
│   │   └── globals.css
│   ├── components/
│   │   └── GraphView.tsx
│   ├── package.json
│   └── node_modules/     ← .gitignore
├── docs/
│   ├── ui-design-v1.png
│   └── ui-design-v2-graphrag.png
├── doc/
│   ├── plan.md
│   └── walkthrough.md
└── README.md
```

---

## 時間估算

| Phase | 里程碑 | 工具 | 時間 |
|---|---|---|---|
| 0 | 環境準備 | Terminal | 5 min |
| 1 | M0: UI 設計 | AI Studio | 15 min |
| 2 | M1: 寫 Spec | Antigravity | 10 min |
| 3 | M2: RAG 後端 | Antigravity | 20 min |
| 4 | M3: 前端實作 | Antigravity | 20 min |
| 5 | M4: Git Commit | Gemini CLI | 5 min |
| 6 | M5a: GraphRAG UI 設計 | AI Studio | 10 min |
| 7 | M5b: GraphRAG 後端 | Antigravity | 25 min |
| 8 | M6: 雙模式 + Graph UI | Antigravity | 20 min |
| 9 | M7: 反查高亮 | Antigravity | 15 min |
| 10 | 收尾 | Gemini CLI | 5 min |
| | **總計** | | **~2.5 hr** |

---

## 如果卡住了

| 症狀 | 解法 |
|---|---|
| Antigravity 沒讀到 rules | 確認 `.agents/rules.md` 路徑正確，重新開專案 |
| uv sync 失敗 | `uv cache clean` 後重試 |
| Chroma 錯誤 | `rm -rf backend/chroma_db` 重新上傳 |
| 前端 CORS 錯 | 確認 backend CORS 設了 `allow_origins=["*"]` |
| ForceGraph 白畫面 | 確認 `dynamic import` + `ssr: false` |
| entity 沒萃取到 | 檢查 `GOOGLE_API_KEY` 是否有效，看 backend log |
| Gemini CLI 沒反應 | `gemini --version` 確認安裝，檢查 API key |
| graph.db 表是空的 | 確認 `PRAGMA foreign_keys = ON` 在 get_db() 裡 |
