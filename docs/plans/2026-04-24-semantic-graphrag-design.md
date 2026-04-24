# Semantic GraphRAG 對照組分支設計

**日期**：2026-04-24
**分支**：`feature/semantic-graphrag`（從 `main` 8b3bd1c 分出）
**定位**：純教學對照組，**永不合併回 main**
**作者**：Kevin（與 Claude 協作 brainstorm）

---

## 背景與動機

main 分支實作的 GraphRAG 在技術上有兩個「不語意」的地方：

1. **Chunking**：用 `RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)` 按固定字數切割，與文字意義無關
2. **Graph 萃取**：自己寫 Gemini prompt 硬抽 `{source, target, relationship}`，產出的關係型別是自然語言字串，節點 `entity_type` 永遠填 `"Unknown"`

為了讓學生能**親身對比**「LangChain 生態系的標準 GraphRAG」與「土炮 naive 版」的差異，建立此對照組分支。main 保留 naive 版當教學起點，本分支展示完整 LangChain pipeline。

---

## 設計決策一覽

| 決策點 | 選擇 | 理由 |
|---|---|---|
| 分支策略 | **A**：永不合併，純對照組 | 教學價值 > 同 UI 切換便利性；學生用 `git checkout` 比對 |
| 升級範圍 | **C**：Chunking + Graph 萃取都升級 | 避免「名不符實」，完整呈現 LangChain 堆疊 |
| Schema 策略 | **B**：寬鬆通用 schema（6 nodes + 6 relationships） | 視覺差異強、可重現、schema 本身就是教材 |
| 前端 | **A**：配合 entity type 上色 + Legend | 視覺衝擊最強，學生一眼看出差別 |
| Walkthrough | **B**：獨立 `walkthrough-semantic.md` | 職責分離、切分支即見對應教材 |

---

## 架構總覽

### 分支結構
```
main (naive GraphRAG)              ← 永不被合併蓋過
  │
  └─ feature/semantic-graphrag     ← 本分支
     ├─ 新增：backend/app/semantic_rag_engine.py
     ├─ 新增：walkthrough-semantic.md（分支根目錄）
     ├─ 新增：docs/plans/2026-04-24-semantic-graphrag-design.md（本檔）
     ├─ 修改：backend/pyproject.toml（+3 依賴）
     ├─ 修改：backend/app/main.py（替換引擎引用）
     ├─ 修改：frontend/components/GraphView.tsx（entity type 上色 + Legend）
     └─ 保留：backend/app/rag_engine.py（留著當「舊版參考」不被 import）
```

### 資料流（semantic 版）

```
PDF upload
  ↓ pypdf 解析文字
  ↓ SemanticChunker（Gemini embedding 驅動，breakpoint_threshold_type=percentile, amount=95）
  ↓ 語意切割後的 chunks
  ↓ 雙軌寫入：
     ├─→ ChromaDB（向量檢索用，collection 名沿用）
     └─→ LLMGraphTransformer（schema-constrained via Gemini 2.5 Flash）
           ↓ 產出 GraphDocument（node 有 type、relationship 有 type）
           ↓ 寫入 SQLite graph_db（sqlite schema 不變，但 entity_type 填真值）
```

### 關鍵設計原則

- **不支援雙引擎切換**：本分支就是純 semantic 版，不加 `?engine=` 參數。這是對照組本色
- **SQLite schema 不動**：`entities(name, entity_type)`、`relations(source, target, relation_type, chunk_id)` 剛好承載 LLMGraphTransformer 的輸出
- **ChromaDB collection 沿用**：不同 checkout 不會同時跑，不會衝突
- **前端改動最小**：只加 `nodeColor` 對應 + Legend 元件

---

## 後端實作細節

### 新增依賴（`backend/pyproject.toml`）

```toml
"langchain>=0.3.0",
"langchain-experimental>=0.3.0",   # SemanticChunker, LLMGraphTransformer
"langchain-google-genai>=2.0.0",   # Gemini embeddings + chat model 橋接
```

安裝方式（依 `.agents/rules.md` 規範）：
```bash
cd backend && uv add langchain langchain-experimental langchain-google-genai
```

### 核心模組 `backend/app/semantic_rag_engine.py`

```python
from langchain_experimental.text_splitter import SemanticChunker
from langchain_experimental.graph_transformers import LLMGraphTransformer
from langchain_google_genai import GoogleGenerativeAIEmbeddings, ChatGoogleGenerativeAI
from langchain_text_splitters import RecursiveCharacterTextSplitter  # fallback

class SemanticRAGEngine:
    def __init__(self):
        self.embeddings = GoogleGenerativeAIEmbeddings(
            model="models/gemini-embedding-001"   # rules.md 強制
        )
        self.chunker = SemanticChunker(
            embeddings=self.embeddings,
            breakpoint_threshold_type="percentile",
            breakpoint_threshold_amount=95,
        )
        self.fallback_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000, chunk_overlap=200
        )
        self.llm = ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0)
        self.graph_transformer = LLMGraphTransformer(
            llm=self.llm,
            allowed_nodes=[
                "Person", "Organization", "Location",
                "Concept", "Event", "Product",
            ],
            allowed_relationships=[
                "WORKS_AT", "LOCATED_IN", "PART_OF",
                "RELATED_TO", "CREATED_BY", "HAS_A",
            ],
        )

    async def process_document(self, text: str, doc_id: str) -> dict:
        chunks = self.chunker.create_documents([text])
        if len(chunks) < 2:
            # SemanticChunker 對超短文件不穩定 → fallback
            chunks = self.fallback_splitter.create_documents([text])
            logger.warning(f"doc {doc_id}: fallback to RecursiveCharacterTextSplitter")

        # 雙軌寫入
        self._write_to_chroma(chunks, doc_id)
        graph_docs = await self.graph_transformer.aconvert_to_graph_documents(chunks)
        self._write_to_graph_db(graph_docs, chunks)
        return {"chunk_count": len(chunks), "graph_node_count": ...}
```

### `main.py` 調整

- 把 `from .rag_engine import rag_engine` → `from .semantic_rag_engine import semantic_rag_engine`
- API 路由**完全不變**（`/upload`, `/query`, `/graph`, `/reset`），前端呼叫方式不變
- 保留 `rag_engine.py` 檔案在 repo（純對照參考）

### 錯誤處理邊界

- `SemanticChunker` 對超短文件（<2 句）會 breakpoint 判斷失敗 → fallback 到 RecursiveCharacterTextSplitter，log 警告
- `LLMGraphTransformer` 個別 chunk 萃取失敗 → skip 該 chunk 不影響整體入庫（沿用 naive 版 try/except 策略）
- Embedding API rate limit → 讓例外向上拋，FastAPI 回 500，前端顯示失敗（教學情境不做 retry）

### 效能考量

- SemanticChunker 每份文件多跑一輪 embedding API = loading 時間增加（教案中明示）
- walkthrough 會提醒「第一次上傳會比 naive 版慢」

---

## 前端調整

### 唯一要動的檔案：`frontend/components/GraphView.tsx`

**色彩對應表**（WCAG AA contrast 友善）
```typescript
const ENTITY_TYPE_COLORS: Record<string, string> = {
  Person:       "#EF4444",  // 紅
  Organization: "#3B82F6",  // 藍
  Location:     "#10B981",  // 綠
  Concept:      "#F59E0B",  // 黃橙
  Event:        "#8B5CF6",  // 紫
  Product:      "#EC4899",  // 粉
  Unknown:      "#6B7280",  // 灰（fallback）
};
```

**節點渲染**
```tsx
<ForceGraph2D
  graphData={graphData}
  nodeColor={(node) => ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown}
  nodeLabel={(node) => `${node.name}\n[${node.type}]`}
/>
```

**Legend 元件**
- 左下角新增 `<GraphLegend />`，列出 6 個 type 與對應顏色方塊
- ~20 行 JSX，手刻即可，不引外部 library

### 後端 API 配合
- `graph_db.get_graph_data()` 的 nodes 已有 `entity_type` 欄位
- pack 時 rename `entity_type` → `type` 給前端用（一行改動）

### 不動的地方
- Grounding 側欄（M7 功能）
- Reset Graph 按鈕
- Chat about this Concept 功能
- 所有既有 UX 保留

### 視覺對照（walkthrough 會放截圖）
- **naive 版**：一片灰色節點 + `associated_with` 泛用邊
- **semantic 版**：六色節點 + `WORKS_AT` / `LOCATED_IN` 等語意化邊

---

## Walkthrough 教學結構

檔名：`walkthrough-semantic.md`（分支根目錄）
總時長：60–90 分鐘

```
Phase 1｜為什麼需要「真正的」GraphRAG？（10 分鐘閱讀）
  - naive 版三個問題、semantic 版解法、對比截圖

Phase 2｜安裝依賴（5 分鐘）
  - uv add 3 套件、langchain 三層分工說明、uv.lock 變化

Phase 3｜深入 SemanticChunker（15 分鐘）
  - 四種 breakpoint 模式介紹
  - 為什麼選 percentile=95
  - mini 實驗：amount 85→95→99 觀察 chunk 數變化

Phase 4｜深入 LLMGraphTransformer（15 分鐘）
  - allowed_nodes/allowed_relationships 的 prompt 注入機制
  - GraphDocument 原始 JSON 結構
  - 實驗：schema 限定 vs 不限定的萃取結果差異
  - Gemini 2.5 Flash 選用理由（成本+速度）

Phase 5｜前端著色與 Legend（10 分鐘）
  - ENTITY_TYPE_COLORS 設計思路
  - GraphLegend 元件逐行解析
  - Tailwind class 對應 ForceGraph2D canvas

Phase 6｜對照實驗（20 分鐘）⭐ 教學高潮
  - 3 份測試文件（技術文、新聞、維基條目）各跑兩版
  - 觀察表格：chunk 數、entity 數、relation 多樣性、查詢品質
  - 刻意設計「只有 semantic 答得對」的陷阱問題

Phase 7｜What's Next 與生產級考量（10 分鐘閱讀）
  - Neo4j vs SQLite
  - community detection / Leiden
  - hybrid search
  - 延伸閱讀：Microsoft GraphRAG 論文、LangChain GraphRAG blog
```

**寫作規範**
- 每個 code block 可複製貼上
- 風格對齊 main 的 `walkthrough.md`（「## Phase X｜標題（時長）」）
- 不重複 main walkthrough 的內容，只點「前置條件」

---

## 驗證 / 測試方式

### 單元測試（`backend/tests/test_semantic_rag_engine.py`）

```python
def test_semantic_chunking_splits_by_meaning():
    # 給一段「前 3 句講 A 主題，後 3 句講 B 主題」的範文
    # 斷言至少切出 2 chunks、邊界在主題切換處

def test_semantic_chunking_fallback_on_short_text():
    # 單句輸入 → 應退回 RecursiveCharacterTextSplitter、log 有警告

def test_graph_transformer_respects_allowed_nodes():
    # 萃取結果的 node type 必須都在 allowed_nodes 內
    # 不能出現 "Unknown" 或中文型別
```

### 整合測試（手動、寫進 walkthrough Phase 6）
- 固定 `tests/fixtures/sample_tech_article.pdf`
- 上傳 → 檢查 chunk 數 > 1、所有 entity.type / relation.type 在 schema 內
- 查詢特定問題 → 答案有 grounding chunk_id

### 對照實驗可重現性
- walkthrough 指定 3 份**公開連結**的測試文件（維基、arXiv abstract 等）
- `tests/fixtures/expected_semantic_graph.json` 當 baseline 參考
- 接受 LLM 輸出合理浮動，不做 exact-match 斷言

### 手動驗證 checklist（walkthrough 附錄）
- [ ] 上傳後 loading 明顯比 naive 版長（embedding 有跑）
- [ ] Graph 畫面節點有 6 種顏色（schema 生效）
- [ ] hover 節點顯示 `name\n[type]`
- [ ] Legend 顯示在左下角
- [ ] reset + 重傳還是彩色
- [ ] Grounding 側欄、Chat about this Concept 仍可用（M7 功能沒被弄壞）

### 不做（YAGNI）
- 不做 E2E 自動化（Playwright 等）——對照組分支過度工程
- 不做效能 benchmark——重點是品質差異不是速度

---

## 執行順序預告

後續用 `writing-plans` 技能寫詳細實作計畫時，預期階段：

1. 依賴安裝與環境確認
2. `semantic_rag_engine.py` 實作 + unit test
3. `main.py` 切換引擎引用
4. 前端 `GraphView.tsx` + `GraphLegend.tsx`
5. 手動整合測試（上傳 → 查詢 → graph 檢視）
6. `walkthrough-semantic.md` 撰寫
7. 最終 commit + 分支 push（不 PR）

---

## 參考資料

- [LangChain SemanticChunker docs](https://python.langchain.com/docs/how_to/semantic-chunker/)
- [LangChain LLMGraphTransformer docs](https://python.langchain.com/docs/how_to/graph_constructing/)
- main 分支參考：`backend/app/rag_engine.py`、`backend/app/graph_db.py`
- 協作憲章：`.agents/rules.md`
