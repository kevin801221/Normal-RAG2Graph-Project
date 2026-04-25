# 三階段 RAG 教學完整流程

> 這是 `starter-kit` 分支的教學主腳本。會帶你走完 3 個階段，每階段使用不同的技術哲學，學完之後你會對「LLM × 知識管理」這件事有完整的視角。

---

## 三階段全景

| 階段 | 路徑 | 技術核心 | 預估時間 | 你寫什麼 |
|---|---|---|---|---|
| **Stage 1：普通 RAG** | 本分支 `backend/` + `frontend/` | ChromaDB + Gemini Embedding + 固定字切 | 約 90 分鐘 | Python 後端 + Next.js 前端 |
| **Stage 2：LLM Wiki** | 本分支 `wiki-project/` | Markdown wiki + Agent 自律維護 | 約 60 分鐘 | Markdown 提示與 schema |
| **Stage 3：Semantic GraphRAG** | `git checkout feature/semantic-graphrag` | LangChain + SemanticChunker + LLMGraphTransformer | 約 60–90 分鐘 | 主要是「讀別人寫好的 code」並對照 |

> 三個階段不是「越後面越好」，而是**三種不同哲學**：Stage 1 = 取代知識管理（檢索式），Stage 2 = 累積知識（編譯式），Stage 3 = 自動化（混合式）。學完才能看出各自適用情境。

---

## Phase 0｜環境準備（5 分鐘，每階段共用）

### 0-1. 確認工具已安裝
```bash
antigravity --version    # Antigravity IDE
gemini --version         # Gemini CLI
uv --version             # Python package manager
node --version           # Node.js v18+
echo $GOOGLE_API_KEY     # 確認 .env 或 shell 都有值
```

### 0-2. 用 Antigravity 開啟專案
```bash
cd /Users/kevinluo/google-agent-ecosystem/Antigravity-work/Normal-RAG2Graph-Project
antigravity .
```

### 0-3. 確認 Antigravity 有讀到 Rules
在 Agent 面板問：
```
你有讀到 .agents/rules.md 嗎？列出技術棧限制。
```
應該回答：FastAPI + uv、ChromaDB、Gemini（embedding 嚴格 `models/gemini-embedding-001`）、Next.js + Tailwind...。

### 0-4. 理解 `.agents/skills/` 的運作機制（**重要！這是本專案的核心**）

打開 `.agents/skills/` 目錄，你會看到 5 個檔案。**它們是讓 Antigravity + Gemini CLI 不會「失憶」的關鍵基礎設施**。

#### 兩種角色

**🤖 給 Antigravity 的「實作肌肉記憶」（4 個 .md）**

| Skill | 觸發關鍵字 | 給 Antigravity 的指引 |
|---|---|---|
| `fastapi-uv-setup.md` | 「建立後端」「setup backend」「uv init」 | uv 初始化、依賴清單、`app/` 結構、強制禁 `pip` |
| `rag-pipeline.md` | 「建立 RAG」「vectorize」「chunk 文件」 | parse → chunk → embed → Chroma 完整流程、metadata 必含 chunk_id |
| `graph-extraction.md` | 「GraphRAG」「knowledge graph」「entity extraction」 | 完整 SQLite schema（5 張表）、entity 萃取 prompt、CASCADE 刪除 |
| `force-graph-ui.md` | 「前端圖譜」「highlight node」「graph visualization」 | Next.js + react-force-graph-2d 雙面板、節點高亮流程 |

**👥 給 Gemini CLI 的「協作協議」（1 個包）**

| 檔案 | 用途 |
|---|---|
| `antigravity-collaboration.skill` + `antigravity-collaboration/` | 已透過 `gemini skills install ... --scope user` 全域安裝。觸發於 `/sync` 指令，會讀 `.antigravity_sync.md` → review code → commit → 更新狀態 |

#### 觸發機制（不需要手動 `/skill xxx`）

每個 skill 開頭的 YAML frontmatter 有 `description: 觸發於「XX」「YY」`。Antigravity 會在你對話時**自動判斷**是否載入該 skill。

範例：你在 Agent panel 打「幫我建立 RAG 後端」，Antigravity 會：
1. 比對「建 RAG」「後端」這些關鍵字
2. **自動載入** `fastapi-uv-setup.md` + `rag-pipeline.md`
3. 把裡面的「強制」「步驟」「程式範例」當成寫 code 的剛性規則

**所以你不用每次重新交代「記得用 uv」「記得 chunk_id 不要漏」**——這些都已經在 skill 裡。

#### 完整流程示意

```
        你在 Agent panel 打 prompt
                  ↓
        Antigravity 比對關鍵字
                  ↓
   ┌─────────────────────────────────┐
   │ 自動載入相關的 .agents/skills/*.md │
   │  → 知道用 uv 不能用 pip           │
   │  → 知道 chunk_id 不能漏           │
   │  → 知道 entity group 限 5 種      │
   └─────────────────────────────────┘
                  ↓
       Antigravity 寫 code + 更新 .antigravity_sync.md
                  ↓
        你開 Gemini CLI 終端打 /sync
                  ↓
   ┌─────────────────────────────────┐
   │ Gemini CLI 套用 antigravity-     │
   │ collaboration skill              │
   │  → review 改動 + commit + 更新狀態 │
   └─────────────────────────────────┘
```

#### 自己驗證一下

在 Agent panel 問：
```
你看到 .agents/skills/ 裡有哪些 skill？簡述每個的用途。
```
Antigravity 應該能列出 4 個 skill 的名字 + 觸發時機。如果它說「沒看到 skill」，請輸入「**重新讀取 .agents/ 目錄**」。

---

# Stage 1｜普通 RAG（90 分鐘）

> 在這個 stage 你會親手蓋一個能上傳 PDF、用向量檢索回答問題的 RAG 系統。技術棧最傳統，但你會親身體會「chunking 切多大、embedding 怎麼選、為什麼 retrieval 會錯」這些後續 Stage 才講得清楚的痛點。

## M0：AI Studio 設計 RAG UI（15 分鐘）

### 0-1. 開啟 AI Studio
瀏覽器打開 https://aistudio.google.com → 新對話。

### 0-2. 貼入 UI 設計 prompt
```
幫我設計一個 dark-mode 文件問答平台（RAG Chatbot）的完整 UI，用 React + TailwindCSS 寫一個可預覽的單頁元件。

這是一個「純向量檢索 RAG」平台，沒有知識圖譜功能。不要出現任何 graph、knowledge graph、entity、node 相關的 UI。

佈局：
- 左面板固定寬 450px：文件管理 + 聊天
- 右面板佔滿剩餘空間：顯示檢索到的原文片段（Retrieved Chunks）

左面板：
- 頂部：標題 "Smart RAG"，gradient 文字（藍→靛→紫），副標 "Document Q&A Engine"
- 兩個 tab 可切換：Chat 和 Documents

Chat tab：
- 訊息氣泡列表（user = 靛藍漸層圓角靠右，assistant = 深灰卡片靠左）
- 底部圓形輸入框 + 送出按鈕
- 正在回覆時顯示三個跳動圓點

Documents tab：
- 頂部一個大的「Upload New Document」按鈕（靛藍漸層），支援 docx/pdf/txt
- 上傳中顯示 processing 卡片帶 spinner 與階段文字（parsing → chunking → vectorizing → completed）
- 已索引文件清單，每個有檔名、上傳時間、狀態 badge、垃圾桶刪除圖示

右面板（Retrieved Context）：
- 預設空白：中間顯示文件 icon + 「Ask a question to see retrieved chunks here」
- 提問後顯示 top-5 檢索到的原文片段卡片：來源檔名、relevance score 進度條、text snippet（200 字截斷）

整體風格：
- 背景 slate-950，卡片 slate-800/80，邊框 slate-700/50
- glassmorphism：backdrop-blur、半透明背景
- lucide-react icon（Upload, Send, RefreshCw, FileText, MessageSquare, Database, Trash2, Search）

請產出完整可運行的 React 元件程式碼。
```

### 0-3. 保存設計產出
把產出的 .tsx 存進 `AI-studio-example/smart-rag/app/page.tsx` 當參考。

---

## M1：寫 Spec（10 分鐘）

在 Antigravity Agent 貼入：
```
請依 .agents/rules.md 與 AI-studio-example/smart-rag 的 UI 設計，
撰寫 spec/spec.md 與 spec/PRD.md。

Spec 需涵蓋：
- 後端 API 路由（/api/v1/documents/upload、/status/:job_id、/documents、:doc_id DELETE、/chat/query）
- 資料模型（QueryRequest、ChatResponse、RetrievedChunk、Document、Job）
- ChromaDB collection 設計（一個 documents_collection，metadata 帶 doc_id/file_name/chunk_index）
- Gemini 模型用法（embedding：models/gemini-embedding-001 嚴格寫死；生成：gemini-2.5-flash）
- 前後端透過 chunk_id 強綁定

Review 後問我有沒有要調整再開始 M2。
```

---

## M2：最小 RAG 後端（20 分鐘）

### 2-1. 貼入 prompt
```
請按 spec/spec.md 完成最小可運作的 FastAPI 後端：

1. 在 backend/app/main.py 補上 spec 列出的所有 endpoint
2. 新建 backend/app/rag_engine.py 處理：PDF 解析（pypdf）→ 切割（RecursiveCharacterTextSplitter chunk_size=1000 overlap=200）→ Gemini embedding → 寫入 ChromaDB（PersistentClient path=./local_chromadb）
3. /api/v1/chat/query 用 ChromaDB top-5 檢索 + Gemini 2.5 Flash 生成回答
4. 用 uv 安裝依賴：fastapi[standard]、chromadb、google-generativeai、pypdf、langchain-text-splitters、python-multipart

注意：embedding 模型必須是 "models/gemini-embedding-001"，這是憲法強制。
不要動 .env，假設 GOOGLE_API_KEY 已在環境變數。
```

### 2-2. 等 agent 完成後驗證
```bash
cd backend
uv run uvicorn app.main:app --reload
```
另開 terminal：
```bash
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/api/v1/documents
```

---

## M3：前端聊天介面（20 分鐘）

### 3-1. 貼入 prompt
```
請把 frontend/app/page.tsx 從現在的起手式骨架，改成 AI-studio-example/smart-rag/app/page.tsx 的完整 RAG 聊天介面，並串接 backend API：

- POST /api/v1/documents/upload + 輪詢 /status/:job_id 顯示 parsing→chunking→vectorizing→completed
- GET /api/v1/documents 載入文件清單
- POST /api/v1/chat/query 送 query，把回應的 retrieved_context 顯示在右面板
- DELETE /api/v1/documents/:doc_id 刪除文件

不需 mock 資料，全部打真實 API。API base url 用 http://127.0.0.1:8000/api/v1。
```

### 3-2. 啟動前端
```bash
cd frontend
npm install     # 第一次
npm run dev
```

### 3-3. 端到端測試
打開 http://localhost:3000：
- [ ] 上傳 PDF 看到 progress 變化
- [ ] 文件清單出現
- [ ] 提問能回答 + 右側顯示 chunks

---

## M4：Stage 1 完工 commit（5 分鐘）

在 Gemini CLI 終端輸入：
```
/sync
```

Gemini CLI 會：
1. 讀取 `.antigravity_sync.md` 確認狀態
2. Review Antigravity 剛寫的程式碼
3. 產生 Conventional Commit
4. 更新狀態與下一步任務

完成後可以推上 GitHub（可選）：
```bash
git push -u origin starter-kit
```

🎉 **Stage 1 完成。你現在有一個能用的純向量 RAG 系統。**

> 停一下，思考：剛剛這個系統，每次 query 都要從零撈 chunks，然後 LLM 重新拼湊答案。**沒有任何累積**——你問了 100 個問題，系統不會比第 1 個問題時更聰明。
>
> 這是 Stage 1 的核心限制。Stage 2 會徹底翻轉這個哲學。

---

# Stage 2｜LLM Wiki（60 分鐘）

> 這個 stage 你不寫程式，**你寫提示**。跟 Antigravity + Gemini CLI 共創一份 schema，把它們調教成「自律的 wiki 維護者」。

## 起步

```bash
cd wiki-project
ls
```
你會看到 `README.md`。仔細讀完 README（5 分鐘）。

## 起手式 Prompt（貼到 Antigravity）

```
請讀取專案根目錄的 llm-wiki.md，那是一份高層的 pattern 描述。
請跟我一起用這個 pattern 來實例化 wiki-project/ 這個資料夾：

1. 先讀完 llm-wiki.md，跟我討論 3 個關鍵設計決策
   （例如：我們的 raw/ 要放什麼類型的文件？wiki/ 的目錄要不要分 entities/concepts/sources/synthesis？）
2. 確認方向後，幫我在 wiki-project/CLAUDE.md 寫一份「給 Gemini CLI 看的 schema」
3. 完成後更新 .antigravity_sync.md，交給 Gemini CLI Review。
```

## 共創過程的關鍵節奏

- **不要急著動筆**：Antigravity 應該先問你 2–3 個關鍵問題（你的領域、wiki 規模預期、要不要 image 處理...）
- **Schema 是核心交付**：`wiki-project/CLAUDE.md` 要包含 4 大 SOP（Ingest / Query / Lint / 擴充搜尋）+ 頁面格式 + frontmatter 約定
- **參考但不抄**：`/Users/kevinluo/google-agent-ecosystem/llm-wiki-graph/CLAUDE.md` 是另一個專案的成品，可以對照但要符合你自己的領域

## 第一次 Ingest

放一份 raw 檔到 `wiki-project/raw/`（任何 .md / .txt / .pdf 都行），然後開 Gemini CLI：

```
我剛在 wiki-project/raw/ 放了一份新文件，請依 wiki-project/CLAUDE.md 的 Ingest SOP 處理它。
記得跟我討論 2-3 個關鍵重點再動筆。
```

## Stage 2 完成標準

- [ ] `wiki-project/CLAUDE.md` 有完整 4 大 SOP
- [ ] `wiki-project/raw/` 至少 1 份原始文件
- [ ] `wiki-project/wiki/` 至少 5 個 page（包含 index.md、log.md、overview.md）
- [ ] 跑過一次 Lint，能列出 2 個改進建議
- [ ] Gemini CLI `/sync` 完成 commit

🎉 **Stage 2 完成。你現在親身體會了「累積式知識」跟「檢索式 RAG」的根本差別。**

> 停一下，思考：Stage 1 跟 Stage 2 的差別不只是技術，是**心智模型**：
> - Stage 1 把文件當「資料倉儲」，每次 query 都重新提取
> - Stage 2 把文件當「論點原料」，編譯一次後持續維護
>
> 那 Stage 3 呢？Stage 3 是「能不能讓 Stage 1 的自動化 + Stage 2 的結構化同時存在」。

---

# Stage 3｜Semantic GraphRAG（60–90 分鐘，主要是讀 code）

> 這個 stage 你不再從零寫，而是**切到對照分支看現成實作**——LangChain 標準堆疊（SemanticChunker + LLMGraphTransformer）的完整 GraphRAG。重點是對比 Stage 1 看出差異。

## 切到完成版分支

```bash
git checkout feature/semantic-graphrag
```

切過去後：
- `backend/app/semantic_rag_engine.py` 是完整實作
- `backend/app/rag_engine.py` 仍保留當對照
- `frontend/app/components/GraphLegend.tsx` 是新的圖例元件
- `docs/plans/2026-04-24-semantic-graphrag-design.md` 是設計理念
- `docs/plans/2026-04-24-semantic-graphrag-implementation.md` 是 17-task 實作計畫（為 Antigravity+Gemini CLI 協作設計）

## 啟動

```bash
cd backend
uv run uvicorn app.main:app --reload --port 8000

# 另一個 terminal
cd frontend
npm install     # 依賴跟 starter-kit 不同
npm run dev
```

## 對照實驗（教學高潮）

準備同一份 PDF，兩個分支各跑一次，做下表：

| 觀察項 | starter-kit (Stage 1) | feature/semantic-graphrag |
|---|---|---|
| 切出幾個 chunk | | |
| Graph 節點顏色種類 | 0（沒 graph） | 期望 4–6 種 |
| Relation 型別 | 不適用 | WORKS_AT / LOCATED_IN... |
| 問「文件作者是誰？」答得對嗎 | | |
| 問「文件講了哪些核心概念？」答得對嗎 | | |

> **重點教學案例**：問「作者是誰？」時，**starter-kit 反而比 semantic 答得對**。因為 SemanticChunker 把標題頁的作者列表獨立成一個 topical-coherence 弱的小 chunk，retrieval 時 References 章節的「作者名+機構名」反而 embedding 相似度更高。這是 semantic chunking 的真實代價，不要藏起來——這是 walkthrough Phase 6 的核心案例。

## Stage 3 完成標準

- [ ] 跑過 backend 測試 `cd backend && uv run pytest -v` 全綠（4 個測試）
- [ ] 上傳 PDF 後 Graph 出現多色節點
- [ ] 點節點能看到「相連邊金色 + 一跳鄰居正常 + 其他節點變暗」
- [ ] Chat 答案中的實體能點擊反查到 Graph
- [ ] 對照表都填完

🎉 **Stage 3 完成。你看完了 LangChain 怎麼把 Stage 1+2 的精神自動化。**

---

# 三階段對照與選擇指南

完成所有 stages 後，這張表會幫你選對工具：

| 你的情境 | 用哪個 stage 的方案 |
|---|---|
| 文件多但更新慢、查詢需求標準化 | **Stage 1** 純 RAG 夠了，最便宜 |
| 文件累積成長、要維護論點演化、需要 contradictions 標記 | **Stage 2** LLM Wiki 路線 |
| 要可重現的結構化 graph、團隊協作、要視覺化 entity 關係 | **Stage 3** Semantic GraphRAG |
| 要兼顧累積與自動化（生產級） | Stage 2 + 3 混合：Wiki 當 source of truth、定期跑 Stage 3 自動圖譜萃取 |

---

# 時間估算

| 階段 | 估時 | 備註 |
|---|---|---|
| Phase 0 環境準備 | 5 min | 一次性 |
| Stage 1（M0–M4） | 70–90 min | 學生會卡在 RAG 細節 |
| Stage 2（wiki-project） | 50–70 min | 卡在「跟 Antigravity 討論 schema」的耐心 |
| Stage 3（feature 分支對照） | 50–70 min | 多花在「讀懂 + 跑對照實驗」 |
| 全部 | **3–4 小時** | 中間可以分天進行 |

---

# 如果卡住了

| 症狀 | 排查 |
|---|---|
| `uv run` 報 module not found | 在 `backend/` 目錄執行；先 `uv sync` |
| 上傳後沒索引 | `cd backend && uv run pytest` 看後端是不是炸；確認 `GOOGLE_API_KEY` 有設 |
| 前端打 API 失敗 | 看瀏覽器 Network → CORS 是否擋住；後端要在 8000 port 跑 |
| Antigravity 沒讀到 rules.md | 在 Agent 面板輸入「重新讀取 .agents/rules.md」 |
| Gemini CLI `/sync` 找不到 | 檢查 `~/.gemini/` 是否裝了 antigravity-collaboration skill |
| Stage 2 Antigravity 不知道怎麼開始 | 重新貼起手式 prompt（README 裡那段），強調「先讀 llm-wiki.md 再討論」 |
| Stage 3 切分支後 backend 起不來 | 兩分支依賴不同：`cd backend && uv sync` 重建 |

---

> **🎓 完成 3 個 stages 後**：你不只會用 RAG，你看得出何時該用、何時不該用。這是這份教學的最終目標。
