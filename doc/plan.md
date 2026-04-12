# 教學腳本：用 Antigravity + Gemini CLI + AI Studio 重建 Hybrid GraphRAG

> **核心理念**：設計先行 — 先在 AI Studio 看到目標 UI，再回頭寫 spec 和 code。
> **工具鏈**：AI Studio（UI 設計）→ Antigravity（code 生成）→ Gemini CLI（git/review）
> **課程目標**：0 → 普通 RAG → GitHub → Antigravity Workflow → GraphRAG → 雙模式切換 + 反查高亮
> **分節**：8 個 Milestone，每節 25–40 分鐘

---

## Part A｜Rules：專案憲法

在 Antigravity 專案根目錄建立 `.agents/rules.md`，agent 每次行動都會讀到。

```markdown
# Project Rules — Hybrid GraphRAG

## 語言
- 所有回應、commit message、註解一律繁體中文。
- 變數/函式名維持英文。

## 技術棧（鎖死）
- Backend: Python 3.10+、FastAPI、uv 管理依賴（禁用 pip/poetry）。
- Vector: ChromaDB（本地 persistent）。
- LLM: Google Gemini（`gemini-2.5-flash` + `gemini-embedding-001`）。
- Frontend: Next.js App Router + TypeScript + TailwindCSS。
- 圖譜視覺化: `react-force-graph-2d`。

## 工作流程
1. 動手寫 code 前，先產出 / 更新 `spec/spec.md` 與 `spec/PRD.md`。
2. 每完成一個 milestone，必須 `git commit`，訊息由 Gemini CLI 產生。
3. 禁止引入 Celery/Redis/Neo4j，背景工作只用 FastAPI BackgroundTasks。
4. 前後端透過 `chunk_id` 強綁定，Graph 與 Vector 不可分離。

## 禁忌
- 不要 mock 資料庫。
- 不要自行 npm install 未列在 Rules 的套件，先問。
- 不要動 `.env`、不要 commit API key。
```

**教學重點**：Rules = 寫給 agent 看的 CLAUDE.md / AGENTS.md，放 `.agents/` 下 Antigravity 自動載入。

---

## Part B｜Skills：可重用知識包（4 個）

放在 `.agents/skills/` 下。Skill = 碰到相關任務才載入（vs. Rules 每次都載入）。

| Skill 檔案 | 觸發時機 | 核心內容 |
|---|---|---|
| `rag-pipeline.md` | M2 後端 | parse → chunk(512/50) → Chroma embed，metadata 必帶 chunk_id + doc_id |
| `fastapi-uv-setup.md` | M2 後端 | uv init → uv add → app/ 結構，禁止 requirements.txt |
| `graph-extraction.md` | M5 GraphRAG | 5 張 SQLite 表 + LLM entity extraction + slug 合併策略 |
| `force-graph-ui.md` | M3/M7 前端 | ForceGraph2D ssr:false + highlight glow + node grounding sidebar |

---

## Part C｜Workflow：8 個里程碑（設計先行）

### 🎨 Milestone 0｜AI Studio — 設計「純 RAG」UI 原型

**工具**：Google AI Studio
**目的**：先讓學生看到第一版 UI — 純向量檢索 RAG，完全不提 Graph

**Prompt 貼到 AI Studio**：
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
```

**教學動作**：
1. 學生在 AI Studio 預覽 UI，截圖存到 `docs/ui-design-v1-rag.png`
2. 討論佈局邏輯：為什麼左右分欄？右邊放 retrieved chunks 有什麼好處？
3. 強調：這是「純 RAG」版本，右邊顯示的是檢索到的原文片段，不是 graph
4. 這個設計稿會在 M3 前端實作時貼進 Antigravity prompt
5. **教學伏筆**：「等一下升級 GraphRAG 時，右邊的 chunks 面板會變成互動式知識圖譜 — 這就是 Graph 的威力」

---

### 📋 Milestone 1｜寫 Spec（不寫 Code）

**工具**：Antigravity
**Prompt**：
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

**教學動作**：帶學生讀 spec，討論 YAGNI 清單（「砍需求」比「加需求」重要）。

---

### ⚙️ Milestone 2｜最小 RAG 後端（不含 Graph）

**工具**：Antigravity
**Prompt**：
```
根據 spec/spec.md，呼叫 skill: fastapi-uv-setup + rag-pipeline，
建立 backend/：
- app/main.py：POST /upload、POST /query、GET /documents、DELETE /documents/{id}
- app/rag_engine.py：parse_document、chunk_text、vectorize、query_vector
- 不要做 Graph、不要做 SQLite，純 Chroma。
- 用 BackgroundTasks 跑 ingestion，回傳 job_id，另開 /status/{job_id}。
完成後執行 `uv run uvicorn app.main:app --reload` 驗證啟動成功。
```

**教學動作**：用 `curl` 或 Antigravity 內建 HTTP client 打 API，確認能上傳+問答。

---

### 🖥️ Milestone 3｜前端聊天介面（照 AI Studio 設計稿）

**工具**：Antigravity（參考 M0 的 AI Studio 設計稿）
**Prompt**：
```
參考 docs/ui-design-v1.png 的 UI 設計，呼叫 skill: force-graph-ui（但這一版還沒 Graph，先不要 import ForceGraph）。

在 frontend/ 建立 Next.js App Router 專案：
- app/page.tsx：照設計稿，左 450px Chat + Data Index tab，右邊暫時顯示「Graph Coming Soon」佔位。
- 串接 http://localhost:8000 的 /upload /query /documents /status。
- 用 Tailwind + lucide-react icon，深色 glassmorphism 風格。
- 上傳後每 2 秒 poll /status/{job_id}，完成後 refresh docs 清單。
跑 `npm run dev` 驗證。
```

**教學動作**：學生手上已經有一個能用的普通 RAG。讓他們真的上傳文件問答，建立成就感。

---

### 📦 Milestone 4｜第一次 Commit（用 Gemini CLI）

**工具**：Gemini CLI + git
```bash
# 初始化 repo
git init && git add .

# 用 Gemini CLI 產生 commit message
git diff --cached | gemini -p "你是 git commit 專家。
根據以下 diff，產生一行繁體中文 conventional commit，
格式：<type>: <description>，不超過 72 字元。只輸出訊息本體。"

# 貼回去 commit
git commit -m "feat: 建立最小可用 Vector RAG 平台"
gh repo create hybrid-graphrag --public --source=. --push
```

**教學重點**：Gemini CLI = 純文字管線工具。教 alias：
```bash
alias gmsg='git diff --cached | gemini -p "產生繁中 conventional commit"'
```

---

### 🎨 Milestone 5a｜AI Studio — 設計 GraphRAG 版 UI

**工具**：Google AI Studio
**目的**：在寫 GraphRAG 程式碼前，先設計升級後的 UI

**Prompt 貼到 AI Studio**：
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

**教學動作**：
1. 截圖存到 `docs/ui-design-v2-graphrag.png`
2. 對比 v1 和 v2，討論 Graph 帶來哪些新 UI 元素
3. 這份設計稿用於 M6、M7 的前端實作

---

### 🧠 Milestone 5b｜升級成 GraphRAG（後端）

**工具**：Antigravity
**Prompt**：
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

**教學動作**：`sqlite3 graph.db ".tables"` 驗證 5 張表。`sqlite3 graph.db "SELECT COUNT(*) FROM entities"` 看實體數量。

---

### 🔀 Milestone 6｜雙模式切換 + Graph UI（照 AI Studio 設計稿 v2）

**工具**：Antigravity（參考 M5a 的 AI Studio 設計稿）
**Prompt**：
```
參考 docs/ui-design-v2-graphrag.png 的設計稿。

後端：
在 /chat/query 加一個 mode: "vector" | "hybrid" 參數。
- vector：只用 Chroma 檢索，不查 SQLite，不回傳 highlighted_node_ids。
- hybrid：走 GraphRAG 流程。
預設 hybrid。

前端（照設計稿 v2）：
1. 右面板：import ForceGraph2D（dynamic, ssr:false），呼叫 skill: force-graph-ui 實作節點繪製、高亮、glow。
2. 聊天輸入框上方加 toggle switch：「⚡ Vector Only ↔ 🕸 GraphRAG」。
3. Vector Only 時 graph panel 灰階 40% opacity，不回傳高亮。
4. state 用 localStorage 持久化。

跑起來驗證兩種模式都能正常問答。
```

**教學重點**：最大 AHA moment — 準備兩題讓學生對比：
1. 「這份教材的核心概念有哪些？」→ 兩模式都答得出
2. 「A 概念跟 B 概念有什麼關係？」→ 只有 GraphRAG 能高亮出關係鏈

---

### ✨ Milestone 7｜反查高亮 + Grounding（終局）

**工具**：Antigravity
**Prompt**：
```
照 docs/ui-design-v2-graphrag.png 設計稿，完成 chunk↔entity 的雙向反查 UI：

1. Chat 回覆後，收到 highlighted_node_ids → GraphView.tsx 算重心、centerAt、zoomToFit、glow。Link 兩端都命中也高亮。
2. 點任一 node → Data Index tab 顯示 grounding 側欄：
   - 節點名 + group badge + val
   - aliases 標籤列
   - GET /graph/node/{id}/chunks 的原文片段卡片，帶 salience 進度條
3. 「Chat about this Concept」按鈕，自動把節點名塞進聊天框並切回 Chat tab。
4. 每份文件右側垃圾桶圖示，刪除前 confirm。
5. 頂部 Reset Graph 按鈕，需二次確認。
```

**最後一次 commit**：
```bash
git add .
gmsg  # Gemini CLI alias
git commit -m "$(gmsg)"
git push
```

---

## Part D｜Gemini CLI 速查表

| 場景 | 指令 |
|---|---|
| 產 commit message | `git diff --cached \| gemini -p "繁中 conventional commit"` |
| Code review | `git diff main \| gemini -p "挑 3 個最嚴重的問題，中文"` |
| 讀 log 找 bug | `tail -100 server.log \| gemini -p "找出 error 根因"` |
| 產 API doc | `cat app/main.py \| gemini -p "生成 OpenAPI-style markdown"` |
| 解釋程式碼 | `cat rag_engine.py \| gemini -p "explain data flow"` |

---

## Part E｜課堂節奏建議（3 小時版）

| 時間 | 內容 | 工具 |
|---|---|---|
| 0:00 – 0:15 | Rules / Skills / Workflow 三層心智模型 | PPT |
| 0:15 – 0:30 | 建立 `.agents/rules.md` + 4 個 skills | Antigravity |
| **0:30 – 0:45** | **M0：AI Studio 設計 RAG UI** | **AI Studio** |
| 0:45 – 1:00 | M1：寫 Spec | Antigravity |
| 1:00 – 1:20 | M2：Vector RAG 後端 | Antigravity |
| 1:20 – 1:40 | M3：前端實作（照設計稿） | Antigravity |
| 1:40 – 1:50 | M4：Gemini CLI commit + push | Gemini CLI |
| 1:50 – 2:00 | 休息 |  |
| **2:00 – 2:15** | **M5a：AI Studio 設計 GraphRAG UI** | **AI Studio** |
| 2:15 – 2:35 | M5b：升級 GraphRAG 後端 | Antigravity |
| 2:35 – 2:50 | M6：雙模式 + Graph UI | Antigravity |
| 2:50 – 3:00 | M7：反查高亮 + demo + Q&A | Antigravity |

---

## 設計先行流程圖

```
M0: AI Studio          M5a: AI Studio
  設計 RAG UI             設計 GraphRAG UI
      ↓                       ↓
M1: Spec ──→ M2: 後端 ──→ M3: 前端 ──→ M4: Git ──→ M5b: GraphRAG 後端 ──→ M6: 雙模式 ──→ M7: 高亮
  Antigravity   Antigravity   Antigravity  Gemini CLI    Antigravity        Antigravity    Antigravity
```

---

## 關於「Antigravity vs Claude Code」的備註

教學時對學生說：核心概念完全一樣：
- Rules = CLAUDE.md / AGENTS.md
- Skills = `.claude/skills/` 或 Antigravity 的 skill pack
- Workflow = GitHub Actions 的本地 agent 版

**學會一套，其他工具 5 分鐘上手。教的是心智模型，不是特定 IDE。**
