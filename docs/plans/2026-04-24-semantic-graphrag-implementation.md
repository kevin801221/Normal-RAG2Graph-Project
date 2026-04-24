# Semantic GraphRAG Implementation Plan

> **For Antigravity + Gemini CLI 協作：** 本計畫依照 `.agents/rules.md` 與 `doc/collaboration_guide.md` 的協作流程設計。每完成一個 Task，Antigravity 必須更新 `.antigravity_sync.md` 交由 Gemini CLI Review + Commit。Gemini CLI Commit 完成後再進入下一個 Task。

**Goal：** 在 `feature/semantic-graphrag` 分支實作一個使用 LangChain `SemanticChunker` + `LLMGraphTransformer` 的 GraphRAG 引擎，作為 main 分支 naive 版的教學對照組。

**Architecture：** 新增 `backend/app/semantic_rag_engine.py` 取代 `rag_engine`（但保留後者作為對照參考檔），保持 `main.py` API 路由與 `graph_db.py` SQLite schema 不變，只把 entity/relation 型別從 `"Unknown"` / 自由字串升級為 schema-constrained 的 6 種 node + 6 種 relationship。前端 `GraphView.tsx` 利用既有的 `node.type` 欄位改為按型別上色，並新增 `GraphLegend.tsx` 圖例元件。

**Tech Stack：** FastAPI / uv / ChromaDB / Gemini 2.5 Flash / `langchain-google-genai` / `langchain-experimental`（SemanticChunker + LLMGraphTransformer）／ Next.js App Router + TypeScript + TailwindCSS ／ `react-force-graph-2d`。

**設計文件參考：** `docs/plans/2026-04-24-semantic-graphrag-design.md`（brainstorm 結論）

---

## 協作工作流程（每個 Task 都要跑一遍）

```
┌─ Antigravity：按 Task 的 Step 逐步實作 ──────┐
│                                               │
│  1. 讀 Task 所有 Step                          │
│  2. 按順序執行（寫測試 → 跑測試 → 寫實作 → 跑測試）│
│  3. 更新 .antigravity_sync.md：                │
│     - 「已完成」區塊新增本 Task                  │
│     - 「Next Tasks for Gemini CLI」標示「請 Review & Commit Task N」│
│  4. 停手，不要 git commit（留給 Gemini CLI）    │
│                                               │
└───────────────────┬──────────────────────────┘
                    │
                    ▼
┌─ 使用者通知 Gemini CLI ─────────────────────┐
│  「Antigravity 完成了 Task N，請 Review」    │
└───────────────────┬──────────────────────────┘
                    │
                    ▼
┌─ Gemini CLI ─────────────────────────────────┐
│  1. 讀 .antigravity_sync.md 確認狀態           │
│  2. git diff 檢查 Antigravity 的改動           │
│  3. 驗證 rules.md 合規（uv/embedding 型號...）  │
│  4. 若 OK → 按 Task 指定的 commit message 格式   │
│     產生 Conventional Commit 並執行 git commit │
│  5. 更新 .antigravity_sync.md：                │
│     - 把該 Task 移到「已完成」                   │
│     - 下一個 Task 指派給 Antigravity             │
└──────────────────────────────────────────────┘
```

**重要提示：**
- Antigravity 完全不下 `git commit`、不下 `git add`，那是 Gemini CLI 的職責。
- 每個 Task 完成時 `.antigravity_sync.md` 必須反映「Antigravity 寫完了什麼」+「Gemini CLI 要 Review 什麼」。
- 測試失敗時不要硬 commit，先在 `.antigravity_sync.md` 的「反饋」區記錄問題，讓 Gemini CLI 協助除錯。
- 所有 Python 指令用 `uv run`（例：`uv run pytest`）。禁止 `pip install`。
- Embedding 模型**強制**為 `"models/gemini-embedding-001"`，絕對不可擅自換成 `text-embedding-004` 或其他。

---

## Phase A：後端實作（Task 1–7）

### Task 1：建立測試框架與依賴

**目的：** 為後端加入 pytest 測試框架，並安裝 3 個 LangChain 相關套件。

**Files:**
- Modify: `backend/pyproject.toml`（新增 4 個依賴到 `dependencies`）
- Create: `backend/tests/__init__.py`（空檔）
- Create: `backend/tests/conftest.py`（pytest 共用 fixture）

**Step 1：切換到正確分支並確認乾淨**

```bash
cd /Users/kevinluo/google-agent-ecosystem/Antigravity-work/Normal-RAG2Graph-Project
git branch --show-current    # 必須顯示 feature/semantic-graphrag
git status                   # 必須是 nothing to commit, working tree clean
```

預期：`feature/semantic-graphrag` + 乾淨樹。

**Step 2：安裝依賴（用 uv，嚴禁 pip）**

```bash
cd backend
uv add langchain langchain-experimental langchain-google-genai pytest pytest-asyncio
```

預期：`pyproject.toml` 新增依賴、`uv.lock` 更新。

**Step 3：檢查 pyproject.toml**

開啟 `backend/pyproject.toml`，確認 `dependencies` 區塊現在包含：
```
"langchain>=0.3.0",
"langchain-experimental>=0.3.0",
"langchain-google-genai>=2.0.0",
"pytest>=8.0.0",
"pytest-asyncio>=0.23.0",
```
（版本號以 uv 實際寫入為準，不強求完全相同）

**Step 4：建立測試目錄骨架**

Create `backend/tests/__init__.py`：
```python
# empty
```

Create `backend/tests/conftest.py`：
```python
"""pytest 共用 fixture"""
import os
import pytest


@pytest.fixture(autouse=True)
def _ensure_api_key():
    """確保執行測試時 GEMINI_API_KEY 有設，沒有就跳過該測試。"""
    if not os.environ.get("GEMINI_API_KEY"):
        pytest.skip("GEMINI_API_KEY 未設定，跳過需要 Gemini API 的測試。")
```

**Step 5：驗證 pytest 能跑起來**

```bash
cd backend
uv run pytest --collect-only
```

預期：`no tests ran`（目錄存在但還沒測試檔）不是 error。

**Step 6：更新 `.antigravity_sync.md`**

把下列內容寫入 `.antigravity_sync.md`：
- 當前階段：進入 Task 1（Semantic GraphRAG 對照分支）
- 已完成（新增）：`[x] Task 1：安裝 langchain 相關依賴 + 建立 pytest 框架`
- Next for Gemini CLI：`[ ] Review & Commit Task 1（新增依賴與測試骨架）`

**Step 7：交棒**

Antigravity 停手，告知使用者：「Task 1 完成，請通知 Gemini CLI Review。」

**Gemini CLI Commit Message 建議：**
```
chore(backend): 新增 langchain 相關依賴與 pytest 測試框架

為 semantic GraphRAG 實作做準備：
- langchain / langchain-experimental / langchain-google-genai
- pytest / pytest-asyncio
- 建立 backend/tests/ 目錄與 conftest.py
```

---

### Task 2：SemanticChunker 單元測試（TDD 紅燈）

**目的：** 先寫測試，確保 semantic 切割行為在實作前已被明確定義。

**Files:**
- Create: `backend/tests/test_semantic_rag_engine.py`

**Step 1：建立測試檔**

Create `backend/tests/test_semantic_rag_engine.py`：
```python
"""SemanticRAGEngine 單元測試"""
import pytest


# 準備兩段主題明顯不同的文字，期望 semantic chunker 在交界處切開
DIFFERENT_TOPICS_TEXT = """
Python is a high-level programming language known for its readability and versatility.
It supports multiple programming paradigms including object-oriented and functional programming.
Python has a vast ecosystem of libraries for data science and machine learning.

The Eiffel Tower is a wrought-iron lattice tower located in Paris, France.
It was completed in 1889 and stands 330 metres tall.
Millions of tourists visit the Eiffel Tower every year to admire the city from its observation decks.
"""

SHORT_TEXT = "這是一句話。"


def test_semantic_chunker_splits_by_topic_change():
    """兩個主題明顯不同的文段應該被切成至少 2 個 chunks。"""
    from app.semantic_rag_engine import SemanticRAGEngine

    engine = SemanticRAGEngine()
    chunks = engine._split_text(DIFFERENT_TOPICS_TEXT)

    assert len(chunks) >= 2, f"預期至少切出 2 個 chunks，實際 {len(chunks)}"


def test_semantic_chunker_fallback_on_short_text(caplog):
    """過短文本應該 fallback 到 RecursiveCharacterTextSplitter 並留 warning。"""
    from app.semantic_rag_engine import SemanticRAGEngine

    engine = SemanticRAGEngine()
    with caplog.at_level("WARNING"):
        chunks = engine._split_text(SHORT_TEXT)

    assert len(chunks) >= 1
    assert any("fallback" in record.message.lower() for record in caplog.records)
```

**Step 2：跑測試確認失敗（紅燈）**

```bash
cd backend
uv run pytest tests/test_semantic_rag_engine.py -v
```

預期：兩個 test 都 FAIL，錯誤訊息為 `ModuleNotFoundError: No module named 'app.semantic_rag_engine'`。

**Step 3：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 2：撰寫 SemanticChunker 紅燈單元測試（TDD）`
- Next for Gemini CLI：`[ ] Review & Commit Task 2（紅燈測試）`

**Gemini CLI Commit Message 建議：**
```
test(backend): 新增 SemanticChunker 切割行為之紅燈單元測試

依 TDD 先定義期望：
- 主題差異明顯的文段應切至少 2 chunks
- 過短文本應 fallback 到 RecursiveCharacterTextSplitter 並紀錄 warning
```

---

### Task 3：SemanticRAGEngine 骨架 + `_split_text` 實作（讓 Task 2 綠燈）

**目的：** 用最小實作讓 Task 2 的紅燈測試轉綠。

**Files:**
- Create: `backend/app/semantic_rag_engine.py`（只先寫 `__init__` + `_split_text`）

**Step 1：建立檔案，實作最小必要部分**

Create `backend/app/semantic_rag_engine.py`：
```python
"""
Semantic GraphRAG 引擎（LangChain 版對照組）

與 naive 版（rag_engine.py）差異：
  - Chunking: SemanticChunker（embedding 驅動）取代 RecursiveCharacterTextSplitter
  - Graph 萃取: LLMGraphTransformer（schema-constrained）取代自寫 Gemini prompt
  - Entity/Relation 帶真實型別，不再統一 "Unknown"
"""
import os
import logging
from typing import List

from langchain_experimental.text_splitter import SemanticChunker
from langchain_google_genai import GoogleGenerativeAIEmbeddings, ChatGoogleGenerativeAI
from langchain_text_splitters import RecursiveCharacterTextSplitter

logger = logging.getLogger(__name__)

# Schema 約束：6 種節點 + 6 種關係（於 Task 5 啟用）
ALLOWED_NODES = ["Person", "Organization", "Location", "Concept", "Event", "Product"]
ALLOWED_RELATIONSHIPS = [
    "WORKS_AT", "LOCATED_IN", "PART_OF",
    "RELATED_TO", "CREATED_BY", "HAS_A",
]


class SemanticRAGEngine:
    def __init__(self):
        self.api_key = os.environ.get("GEMINI_API_KEY")
        if not self.api_key:
            logger.warning("GEMINI_API_KEY 尚未設定。")

        # rules.md 強制：embedding 模型必須是 gemini-embedding-001
        self.embeddings = GoogleGenerativeAIEmbeddings(
            model="models/gemini-embedding-001",
            google_api_key=self.api_key,
        )
        self.chunker = SemanticChunker(
            embeddings=self.embeddings,
            breakpoint_threshold_type="percentile",
            breakpoint_threshold_amount=95,
        )
        # fallback：SemanticChunker 對極短文本不穩定
        self.fallback_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000, chunk_overlap=200,
        )

        # Task 5 會啟用 LLMGraphTransformer，先留位
        self.llm = ChatGoogleGenerativeAI(
            model="gemini-2.5-flash",
            temperature=0,
            google_api_key=self.api_key,
        )

    def _split_text(self, text: str) -> List[str]:
        """語意切割，對過短文本自動 fallback。"""
        if not text or not text.strip():
            return []

        docs = self.chunker.create_documents([text])
        if len(docs) < 2:
            logger.warning(
                "SemanticChunker 只切出 %d chunk，fallback 到 RecursiveCharacterTextSplitter。",
                len(docs),
            )
            docs = self.fallback_splitter.create_documents([text])

        return [d.page_content for d in docs]


# 匯出 singleton（與 rag_engine.py 風格一致）
semantic_rag_engine = SemanticRAGEngine()
```

**Step 2：跑測試，確認轉綠**

```bash
cd backend
uv run pytest tests/test_semantic_rag_engine.py -v
```

預期：兩個 test 都 PASS。如果 `test_semantic_chunker_splits_by_topic_change` 切不出 2 個 chunks，可以把 `breakpoint_threshold_amount` 從 95 降到 90 再試（但先不要動，看真實結果）。

**Step 3：若測試失敗要怎麼辦**

在 `.antigravity_sync.md` 的「反饋」區記錄：
```
- [日期] - Antigravity → Gemini CLI：test_semantic_chunker_splits_by_topic_change 失敗，實際切出 X chunks。需確認 breakpoint_threshold_amount 是否需調整。
```
然後暫停，等使用者協調。

**Step 4：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 3：實作 SemanticRAGEngine 骨架與 _split_text（Task 2 測試轉綠）`
- Next for Gemini CLI：`[ ] Review & Commit Task 3`

**Gemini CLI Commit Message 建議：**
```
feat(backend): 新增 SemanticRAGEngine 骨架與 SemanticChunker 切割

- 使用 models/gemini-embedding-001 作 embedding（rules 強制）
- breakpoint_threshold=percentile 95
- 對極短文本 fallback 到 RecursiveCharacterTextSplitter
- 令 Task 2 的紅燈測試轉綠
```

---

### Task 4：LLMGraphTransformer 紅燈測試（schema 約束）

**目的：** 定義圖譜萃取必須遵守 schema 的預期行為。

**Files:**
- Modify: `backend/tests/test_semantic_rag_engine.py`（新增 2 個 test）

**Step 1：在 `test_semantic_rag_engine.py` 末尾新增**

```python
from app.semantic_rag_engine import (
    SemanticRAGEngine,
    ALLOWED_NODES,
    ALLOWED_RELATIONSHIPS,
)


GRAPH_SAMPLE_TEXT = """
Elon Musk is the CEO of Tesla, which is headquartered in Austin, Texas.
Tesla produces electric cars including the Model S and Model 3.
"""


@pytest.mark.asyncio
async def test_graph_transformer_respects_allowed_nodes():
    """所有萃取出來的 node.type 必須在 ALLOWED_NODES 內。"""
    engine = SemanticRAGEngine()
    graph_docs = await engine._extract_graph(GRAPH_SAMPLE_TEXT)

    all_types = {node.type for gd in graph_docs for node in gd.nodes}
    assert all_types, "應該要萃取出至少一個 node"
    invalid = all_types - set(ALLOWED_NODES)
    assert not invalid, f"出現超出 schema 的 node type：{invalid}"


@pytest.mark.asyncio
async def test_graph_transformer_respects_allowed_relationships():
    """所有萃取出來的 relationship.type 必須在 ALLOWED_RELATIONSHIPS 內。"""
    engine = SemanticRAGEngine()
    graph_docs = await engine._extract_graph(GRAPH_SAMPLE_TEXT)

    all_types = {rel.type for gd in graph_docs for rel in gd.relationships}
    # 允許某段文本沒萃出 relationship，但若有萃出就必須合規
    invalid = all_types - set(ALLOWED_RELATIONSHIPS)
    assert not invalid, f"出現超出 schema 的 relationship type：{invalid}"
```

**Step 2：跑測試確認失敗**

```bash
cd backend
uv run pytest tests/test_semantic_rag_engine.py::test_graph_transformer_respects_allowed_nodes -v
```

預期：FAIL 因為 `_extract_graph` 還沒實作（AttributeError 或 NotImplementedError）。

**Step 3：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 4：新增 LLMGraphTransformer schema 約束之紅燈測試`

**Gemini CLI Commit Message 建議：**
```
test(backend): 新增 LLMGraphTransformer schema 約束之紅燈測試

驗證萃取出的 node.type / relationship.type 必須在 ALLOWED_* 白名單內。
```

---

### Task 5：實作 LLMGraphTransformer 整合（讓 Task 4 綠燈）

**目的：** 把 `LLMGraphTransformer` 接進 `SemanticRAGEngine`，讓 Task 4 測試通過。

**Files:**
- Modify: `backend/app/semantic_rag_engine.py`（在 `__init__` 加 transformer、新增 `_extract_graph` 方法）

**Step 1：在 `__init__` 末尾加入 LLMGraphTransformer**

於 `SemanticRAGEngine.__init__` 的結尾加：
```python
        from langchain_experimental.graph_transformers import LLMGraphTransformer

        self.graph_transformer = LLMGraphTransformer(
            llm=self.llm,
            allowed_nodes=ALLOWED_NODES,
            allowed_relationships=ALLOWED_RELATIONSHIPS,
        )
```

（也可以把 import 搬到檔案頂端，維持 PEP8 風格。）

**Step 2：新增 `_extract_graph` 方法**

在類別內新增：
```python
    async def _extract_graph(self, text: str):
        """用 LLMGraphTransformer 萃取圖譜（schema-constrained）。
        回傳 List[GraphDocument]。"""
        from langchain_core.documents import Document

        docs = [Document(page_content=text)]
        graph_docs = await self.graph_transformer.aconvert_to_graph_documents(docs)
        return graph_docs
```

**Step 3：跑兩個圖譜相關測試**

```bash
cd backend
uv run pytest tests/test_semantic_rag_engine.py -k "graph_transformer" -v
```

預期：兩個都 PASS。若 LLM 輸出剛好沒萃出任何 node（很短的文本可能發生），就把 `GRAPH_SAMPLE_TEXT` 改長一點再試——這是 LLM 合理浮動。

**Step 4：再跑全部測試確保沒打壞之前的**

```bash
uv run pytest tests/test_semantic_rag_engine.py -v
```

預期：4 個 test 都 PASS。

**Step 5：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 5：整合 LLMGraphTransformer（schema-constrained），Task 4 紅燈轉綠`

**Gemini CLI Commit Message 建議：**
```
feat(backend): 整合 LLMGraphTransformer 與 schema 約束

- 加入 6 種 allowed_nodes + 6 種 allowed_relationships
- 新增 async _extract_graph 方法
- 通過 schema 合規單元測試
```

---

### Task 6：實作 `process_document` + 雙軌寫入（ChromaDB + Graph DB）

**目的：** 把切割、embedding 入庫、圖譜入庫整合進與 `rag_engine.process_document` 相同簽名的入口。

**Files:**
- Modify: `backend/app/semantic_rag_engine.py`

**Step 1：擴充 `__init__`——把 ChromaDB client 補上**

在 `__init__` 加入（位置在 embeddings 之後）：
```python
        import chromadb
        from chromadb.utils import embedding_functions

        self.chroma_client = chromadb.PersistentClient(path="./local_chromadb")
        # 注意：ChromaDB 的 embedding function 仍用同一個模型
        # （這樣 semantic 分支與 naive 分支的向量空間一致，切換分支不用重建 DB）
        self.chroma_ef = embedding_functions.GoogleGenerativeAiEmbeddingFunction(
            api_key=self.api_key,
            model_name="models/gemini-embedding-001",
        )
        self.collection = self.chroma_client.get_or_create_collection(
            name="documents_collection",
            embedding_function=self.chroma_ef,
        )

        # 用於 query 時的生成模型（保留 naive 版的用法）
        import google.generativeai as genai
        if self.api_key:
            genai.configure(api_key=self.api_key)
        self.gen_model = genai.GenerativeModel("gemini-2.5-flash")
```

**Step 2：新增 `process_document` 方法**

在類別內新增（簽名要與 `rag_engine.process_document` 完全一致，main.py 才能無縫替換）：
```python
    def process_document(self, doc_id: str, file_path: str, file_name: str) -> None:
        """解析文件 → SemanticChunker 切割 → 雙軌寫入（Chroma + Graph DB）。"""
        from pypdf import PdfReader
        from .graph_db import graph_db
        import asyncio

        try:
            # 1. 讀檔
            text = ""
            if file_name.lower().endswith(".pdf"):
                reader = PdfReader(file_path)
                for page in reader.pages:
                    text += (page.extract_text() or "") + "\n"
            else:
                with open(file_path, "r", encoding="utf-8") as f:
                    text = f.read()

            if not text.strip():
                raise ValueError("無法提取有效的文字內容。")

            # 2. Semantic Chunking
            chunks = self._split_text(text)
            if not chunks:
                return

            # 3. 準備寫入 ChromaDB
            ids, metadatas, documents = [], [], []
            for i, chunk in enumerate(chunks):
                chunk_id = f"{doc_id}_chunk_{i}"
                ids.append(chunk_id)
                documents.append(chunk)
                metadatas.append({
                    "doc_id": doc_id,
                    "file_name": file_name,
                    "chunk_index": i,
                })

            self.collection.add(documents=documents, metadatas=metadatas, ids=ids)
            logger.info(
                "已索引 %d 個 semantic chunks 到 ChromaDB（doc_id=%s）",
                len(chunks), doc_id,
            )

            # 4. Graph 萃取（限制前 3 個 chunk 以控成本；與 naive 版一致）
            for i, chunk in enumerate(chunks[:3]):
                chunk_id = ids[i]
                try:
                    graph_docs = asyncio.run(self._extract_graph(chunk))
                    self._write_graph_to_db(graph_docs, chunk_id)
                except Exception as e:
                    logger.warning("Chunk %s 的圖譜萃取失敗：%s", chunk_id, e)

        except Exception as e:
            logger.error("處理文件 %s 時發生錯誤：%s", file_name, str(e))
            raise

    def _write_graph_to_db(self, graph_docs, chunk_id: str):
        """把 LangChain 的 GraphDocument 寫進專案既有的 SQLite graph_db。"""
        from .graph_db import graph_db

        # 4a. 先把節點連同型別寫入（確保 add_relation 之後不會把 type 蓋回 Unknown）
        for gd in graph_docs:
            for node in gd.nodes:
                graph_db.add_entity(name=node.id, entity_type=node.type)

        # 4b. 寫入關係
        for gd in graph_docs:
            for rel in gd.relationships:
                graph_db.add_relation(
                    source=rel.source.id,
                    target=rel.target.id,
                    relation_type=rel.type,
                    chunk_id=chunk_id,
                )
```

**Step 3：加上 `query`、`get_all_documents`、`delete_document`、`get_chunks_by_ids`、`reset_all`（保持介面與 `rag_engine` 完全一致）**

因為 `main.py` 會呼叫這些方法，最簡作法是**完整 copy** 自 `rag_engine.py` 的對應實作（line 126–246），只把 `mode == "hybrid"` 的 entity 萃取改成 LLMGraphTransformer-friendly 也行，但第一版**直接沿用 naive 版的 query 實作即可**（這不是這條分支的教學重點）。

直接把 `rag_engine.py` 的 `query` / `get_all_documents` / `delete_document` / `get_chunks_by_ids` / `reset_all` 方法複製到 `SemanticRAGEngine`，注意：
- `self.collection` 已經初始化好
- `self.gen_model` / `self.kg_model` 要確認有（`kg_model` 可直接用 `self.llm` 或 fallback 到 `self.gen_model`）
- query 裡的 `mode == "hybrid"` 分支可以暫時用 `self.gen_model` 擷取實體（不走 LangChain），教學重點在 chunking 和 graph 結構，不在 query 邏輯

**Step 4：跑現有測試**

```bash
cd backend
uv run pytest -v
```

預期：4 個測試全 PASS，沒有 import 錯誤。

**Step 5：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 6：實作 process_document、query 等完整介面（雙軌寫入 Chroma+Graph）`

**Gemini CLI Commit Message 建議：**
```
feat(backend): 完成 SemanticRAGEngine 對外介面與雙軌入庫

- process_document 整合 SemanticChunker + LLMGraphTransformer
- _write_graph_to_db：先寫節點（帶 type）再寫關係
- query/delete/reset 介面與 rag_engine 完全一致，確保 main.py 可無縫替換
- 前 3 個 chunk 做圖譜萃取（沿用 naive 版的成本控制策略）
```

---

### Task 7：切換 `main.py` 到新引擎

**目的：** 讓 FastAPI app 跑 semantic 版。

**Files:**
- Modify: `backend/app/main.py:10`（唯一要改的那一行）

**Step 1：修改 import**

把：
```python
from .rag_engine import rag_engine
```
改成：
```python
from .semantic_rag_engine import semantic_rag_engine as rag_engine
```

> 用 `as rag_engine` 避免改動檔案內其餘 10 處 `rag_engine.xxx` 呼叫，maintain 最小 diff。

**Step 2：手動啟動 backend 確認能跑**

```bash
cd backend
uv run uvicorn app.main:app --reload --port 8000
```

預期：看到 `Uvicorn running on http://127.0.0.1:8000`，沒 import 錯誤。按 Ctrl+C 關閉。

**Step 3：Swagger UI 快速 smoke test**

```bash
curl http://127.0.0.1:8000/api/v1/documents
# 開另一個 terminal 時先重啟 uvicorn
```
預期：`{"documents":[]}` 或現有已上傳的清單。

**Step 4：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 7：main.py 切到 semantic_rag_engine`

**Gemini CLI Commit Message 建議：**
```
feat(backend): 後端 API 切換至 SemanticRAGEngine

main.py 唯一一行 import 變更；保留 rag_engine.py 作為對照參考。
```

---

## Phase B：前端改動（Task 8–10）

### Task 8：新增 `GraphLegend.tsx` 圖例元件

**目的：** 左下角顯示 6 種 entity type 與對應顏色，教學張力最大化。

**Files:**
- Create: `frontend/app/components/GraphLegend.tsx`

**Step 1：建立檔案**

```tsx
'use client';

import React from 'react';

export const ENTITY_TYPE_COLORS: Record<string, string> = {
  Person: '#EF4444',       // 紅
  Organization: '#3B82F6', // 藍
  Location: '#10B981',     // 綠
  Concept: '#F59E0B',      // 黃橙
  Event: '#8B5CF6',        // 紫
  Product: '#EC4899',      // 粉
  Unknown: '#6B7280',      // 灰（fallback，避免舊資料噴錯）
};

export default function GraphLegend() {
  const entries = Object.entries(ENTITY_TYPE_COLORS).filter(
    ([key]) => key !== 'Unknown',
  );

  return (
    <div className="absolute bottom-4 left-4 bg-slate-900/80 backdrop-blur-sm border border-slate-700 rounded-lg p-3 text-xs text-slate-200 shadow-lg">
      <div className="font-semibold mb-2 text-slate-100">Entity Types</div>
      <ul className="space-y-1">
        {entries.map(([type, color]) => (
          <li key={type} className="flex items-center gap-2">
            <span
              className="inline-block w-3 h-3 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span>{type}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

**Step 2：（暫時不 import，Task 9 一起接）**

**Step 3：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 8：新增 GraphLegend 元件`

**Gemini CLI Commit Message 建議：**
```
feat(frontend): 新增 GraphLegend 元件以顯示 entity type 色彩對照

配合 Semantic GraphRAG 的 schema 約束，為 6 類 entity 建立視覺圖例。
```

---

### Task 9：改 `GraphView.tsx`——按 entity type 上色

**目的：** 節點依 `node.type` 上色，hover 顯示 type。

**Files:**
- Modify: `frontend/app/components/GraphView.tsx`

**Step 1：import Legend 與色彩表**

在檔案頂端加：
```tsx
import GraphLegend, { ENTITY_TYPE_COLORS } from './GraphLegend';
```

**Step 2：替換 `nodeColor` 邏輯**

把 line 51：
```tsx
nodeColor={(node: any) => highlightedNodes.includes(node.id) ? '#ffd700' : '#818cf8'}
```
改成：
```tsx
nodeColor={(node: any) => {
  if (highlightedNodes.includes(node.id)) return '#ffd700'; // 高亮優先
  return ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown;
}}
```

**Step 3：替換 `nodeCanvasObject` 內的顏色邏輯**

原 line 58：
```tsx
const nodeColor = isHighlighted ? '#ffd700' : '#818cf8';
```
改成：
```tsx
const nodeColor = isHighlighted
  ? '#ffd700'
  : (ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown);
```

**Step 4：nodeLabel hover 顯示 type**

line 49：
```tsx
nodeLabel="name"
```
改成：
```tsx
nodeLabel={(node: any) => `${node.name} [${node.type ?? 'Unknown'}]`}
```

**Step 5：在 JSX 內渲染 Legend**

line 80 `</div>` 前（`</ForceGraph2D>` 後）加：
```tsx
{data.nodes.length > 0 && <GraphLegend />}
```

**Step 6：手動測試**

```bash
cd frontend
npm run dev
```
開 http://127.0.0.1:3000，確認：
- Graph 節點有顏色
- 左下角有 Legend 浮層
- hover 節點能看到 `[Person]` 這類 tag

**Step 7：更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 9：GraphView.tsx 按 entity type 上色，加入 Legend`

**Gemini CLI Commit Message 建議：**
```
feat(frontend): Force Graph 按 entity type 上色，顯示 Legend

- nodeColor / nodeCanvasObject 依 node.type 套用 ENTITY_TYPE_COLORS
- nodeLabel 在 hover 時顯示 [type] 後綴
- 新增 <GraphLegend /> 圖例浮層
```

---

### Task 10：（保留）前端還需動的地方 — 確認無其他破壞

**目的：** 檢查 `frontend/app/page.tsx`（659 行）裡是否有其他對舊 node 結構的假設。

**Files:**
- Review only: `frontend/app/page.tsx`

**Step 1：grep 該檔對 `node` 結構的引用**

```bash
cd frontend
grep -n "node\." app/page.tsx | head -20
grep -n "highlightedNodes" app/page.tsx
```

預期：若只用 `node.id` / `node.name`，不需改動。若有引用 `node.type` 做邏輯判斷才需動。

**Step 2：填寫觀察結果到 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 10：page.tsx 相容性檢查（結論：無需改動 / 有改動如下）`

**Gemini CLI Commit Message 建議：** 若無改動，**不 commit**，直接在 sync 紀錄「N/A」即可。

---

## Phase C：整合測試（Task 11）

### Task 11：手動 E2E 煙霧測試

**目的：** 用真實文件驗證整個 pipeline 跑得通。

**Files:**
- Read only

**Step 1：啟動後端**

```bash
cd backend
uv run uvicorn app.main:app --reload --port 8000
```

**Step 2：啟動前端（另一個 terminal）**

```bash
cd frontend
npm run dev
```

**Step 3：Reset 知識庫（確保乾淨對照）**

於前端 UI 點「Reset Graph」，或 curl：
```bash
curl -X POST http://127.0.0.1:8000/api/v1/graph/reset
```

**Step 4：上傳測試文件**

於前端 UI 上傳一份已知的 PDF（建議用維基條目 PDF 輸出，例如「Elon Musk」條目）。

**Step 5：檢查清單**

- [ ] 上傳明顯比 naive 版慢（embedding 多跑一輪）
- [ ] Graph 出現後，節點至少有 2 種以上顏色
- [ ] hover 節點能看到 `[Person]` 等 tag
- [ ] Legend 顯示在左下角
- [ ] 點節點左側 Grounding 側欄出現原文片段
- [ ] 查詢問題能正常回答、retrieved_context 有內容
- [ ] 再按 Reset Graph → 圖清空 → 再上傳 → 仍能正常重建

**Step 6：失敗處理**

任何一項失敗，於 `.antigravity_sync.md` 的反饋區記錄：
```
- [日期] - Antigravity → Gemini CLI：整合測試項目 X 失敗。症狀：...。請協助除錯。
```
然後暫停。

**Step 7：若全綠，更新 `.antigravity_sync.md`**

- 已完成（新增）：`[x] Task 11：E2E 煙霧測試通過（附觀察截圖於 sync 記錄）`

**Gemini CLI Commit Message 建議：** 無 code 變更不 commit，只做記錄。

---

## Phase D：教學文件（Task 12–16）

> 每個 Task 只寫一個 Phase，避免單次 diff 過大不好 review。每寫完一段就讓 Gemini CLI review + commit。

### Task 12：`walkthrough-semantic.md` Phase 1–2（為什麼 + 安裝依賴）

**Files:**
- Create: `walkthrough-semantic.md`（分支根目錄）

**Step 1：建立檔案，寫入以下章節**

```markdown
# 進階教學：LangChain Semantic GraphRAG（對照組）

> 本教材適用於 `feature/semantic-graphrag` 分支，是 main 分支 naive GraphRAG 的對照組。
> 預計耗時 60–90 分鐘，建議已完成 main 分支的 M0–M7 後再學。

---

## 前置條件

- 已完成 main 分支的 `walkthrough.md` M0–M7
- 已設定 `GOOGLE_API_KEY` 或 `GEMINI_API_KEY` 環境變數
- 已切換到對照組分支：
  ```bash
  git checkout feature/semantic-graphrag
  ```

---

## Phase 1｜為什麼需要「真正的」GraphRAG？（10 分鐘閱讀）

### naive 版的三個癥結

1. **固定字數切割**：`RecursiveCharacterTextSplitter(chunk_size=1000)` 完全不看語意，很容易把同一個論點硬切成兩半。
2. **Entity 型別全是 `"Unknown"`**：`graph_db.add_entity()` 被 `add_relation()` 間接呼叫時沒傳型別，節點全部灰色、不可分類。
3. **Relationship 是自由字串**：Gemini prompt 產出的 `relationship` 字段可能是 `"協助"` / `"associated_with"` / `"合作對象"` ——語意相同但字面不同，無法 aggregate。

### semantic 版怎麼解

| 問題 | naive 版 | semantic 版 |
|---|---|---|
| Chunking | RecursiveCharacterTextSplitter | **SemanticChunker**（embedding 驅動） |
| Graph 萃取 | 手寫 Gemini prompt | **LLMGraphTransformer**（LangChain 標準） |
| Node 型別 | `"Unknown"` | 6 種 schema：Person / Organization / Location / Concept / Event / Product |
| Relation 型別 | 自由字串 | 6 種 schema：WORKS_AT / LOCATED_IN / PART_OF / RELATED_TO / CREATED_BY / HAS_A |

### embedding-based 切割的直覺

SemanticChunker 會：
1. 先把文件切成句子
2. 對每個句子算 embedding
3. 相鄰句子算相似度（餘弦距離）
4. 相似度**突降**的地方就是「主題邊界」，在那裡下刀

所以同一個主題的段落會聚在一起，不會被固定字數切斷。

---

## Phase 2｜安裝依賴（5 分鐘）

### 一行指令

```bash
cd backend
uv add langchain langchain-experimental langchain-google-genai
```

### 三個套件分工

- **`langchain`**：核心抽象（Document、Embeddings、ChatModel...）
- **`langchain-experimental`**：實驗性功能（SemanticChunker、LLMGraphTransformer 在這）
- **`langchain-google-genai`**：Google Gemini 橋接層（embedding + chat model）

為什麼 SemanticChunker 在 experimental？LangChain 認為「embedding 驅動的切割」行為仍可能變動，所以沒放進穩定 API。這提醒我們生產環境要 pin 版本。

### 檢查 uv.lock

```bash
git diff uv.lock | head -30
```
看到大量新增條目就對了。
```

**Step 2：把內容寫進檔案**

**Step 3：更新 `.antigravity_sync.md`**

- 已完成：`[x] Task 12：撰寫 walkthrough-semantic.md Phase 1–2（為什麼 + 安裝）`

**Gemini CLI Commit Message 建議：**
```
docs: 新增 walkthrough-semantic.md Phase 1–2

涵蓋 naive vs semantic 對照表、embedding 切割直覺、依賴安裝說明。
```

---

### Task 13：walkthrough Phase 3（深入 SemanticChunker）

**Files:**
- Modify: `walkthrough-semantic.md`（append）

**Step 1：在檔案末尾 append**

```markdown
---

## Phase 3｜深入 SemanticChunker（15 分鐘）

### 四種 breakpoint 判斷模式

`SemanticChunker(breakpoint_threshold_type=...)` 有 4 種：

| 模式 | 做法 | 適用時機 |
|---|---|---|
| `percentile`（預設） | 取相似度分佈的第 N 百分位做閾值 | 通用文件、首選 |
| `standard_deviation` | 平均 ± N 個標準差 | 文件風格一致、變化穩定 |
| `interquartile` | IQR × 1.5 判定 outlier | 有少數極端段落的文件 |
| `gradient` | 取二階導數突變點 | 長且結構清楚的文件 |

### 本教學選 `percentile` + `95`

```python
SemanticChunker(
    embeddings=...,
    breakpoint_threshold_type="percentile",
    breakpoint_threshold_amount=95,
)
```

含義：「**只有相似度落在最斷裂的 5%** 的相鄰句子才會被當成切點」。值越高 → 切得越少、chunk 越大。

### Mini 實驗

開一個 Python REPL：

```bash
cd backend
uv run python
```

```python
from app.semantic_rag_engine import SemanticRAGEngine

text = """（貼一段 500 字中文文章）"""
engine = SemanticRAGEngine()

for threshold in [85, 90, 95, 99]:
    engine.chunker.breakpoint_threshold_amount = threshold
    chunks = engine._split_text(text)
    print(f"threshold={threshold}: {len(chunks)} chunks")
```

你會看到 threshold 越高、chunk 越少。這直觀展示了切割敏感度。

### 為什麼預設 95 而不是 50

- 中文文章不像英文句子邊界清楚，切太細 embedding 意義稀薄
- 教學示範希望「每份文件切出 3–10 個 chunk」，95 在多數情況符合
- 學生可以自己調 amount 感受差異
```

**Step 2：更新 sync**

- 已完成：`[x] Task 13：walkthrough-semantic.md Phase 3（SemanticChunker 深入）`

**Gemini CLI Commit Message 建議：**
```
docs: walkthrough-semantic.md 新增 Phase 3

解說 4 種 breakpoint 模式、percentile 95 選用理由，附 mini 實驗代碼。
```

---

### Task 14：walkthrough Phase 4（深入 LLMGraphTransformer）

**Files:**
- Modify: `walkthrough-semantic.md`（append）

**Step 1：append 內容**

```markdown
---

## Phase 4｜深入 LLMGraphTransformer（15 分鐘）

### schema 如何被 LLM 遵守？

`LLMGraphTransformer` 的 `allowed_nodes` 與 `allowed_relationships` 會被自動注入到 LLM 的 system prompt。大致長這樣（簡化版）：

> 你是圖譜萃取助手。請從文本中找出以下型別的實體：**Person, Organization, Location, Concept, Event, Product**。只能使用以下關係：**WORKS_AT, LOCATED_IN, PART_OF, RELATED_TO, CREATED_BY, HAS_A**。

這是 **prompt-level 約束**，不是強類型檢查。配合 Gemini 2.5 Flash 的結構化輸出能力，95% 以上會遵守。

### GraphDocument 的原始結構

```python
from langchain_core.documents import Document

engine = SemanticRAGEngine()
docs = await engine._extract_graph("Tim Cook is the CEO of Apple, headquartered in Cupertino.")

for gd in docs:
    for node in gd.nodes:
        print(node.id, node.type)
    for rel in gd.relationships:
        print(rel.source.id, rel.type, rel.target.id)
```

預期輸出（大意）：
```
Tim Cook Person
Apple Organization
Cupertino Location
Tim Cook WORKS_AT Apple
Apple LOCATED_IN Cupertino
```

### schema 限定 vs 不限定

把 `LLMGraphTransformer` 改成：
```python
LLMGraphTransformer(llm=..., allowed_nodes=None, allowed_relationships=None)
```

跑同一句 `Tim Cook is the CEO of Apple...`，可能看到：
```
Tim Cook 執行長
Apple 公司
Tim Cook 擔任 Apple
Apple 位於 Cupertino
```

關係是中文、型別是中文、無法和其他文件的萃取結果合併 —— 這就是 schema 存在的理由。

### 為什麼選 Gemini 2.5 Flash

- 結構化輸出穩定度夠（相對於 2.0 Flash 有明顯進步）
- 成本是 Pro 的 1/10
- 速度快，對教學 loading 體感影響小

教學 repo 用 Flash 已足；生產環境若對精度有高要求可改 Pro。
```

**Step 2：更新 sync**

- 已完成：`[x] Task 14：walkthrough-semantic.md Phase 4（LLMGraphTransformer 深入）`

**Gemini CLI Commit Message 建議：**
```
docs: walkthrough-semantic.md 新增 Phase 4

解說 LLMGraphTransformer 的 schema 注入機制、GraphDocument 結構、對照實驗。
```

---

### Task 15：walkthrough Phase 5–6（前端著色 + 對照實驗）

**Files:**
- Modify: `walkthrough-semantic.md`（append）

**Step 1：append**

```markdown
---

## Phase 5｜前端著色與 Legend（10 分鐘）

### `ENTITY_TYPE_COLORS` 設計思路

選色原則：
- 6 種顏色彼此差異夠大（色相分散在 360° 色環）
- WCAG AA 對比度對黑背景友善
- 紅/藍/綠/黃/紫/粉是通用認知色，不需額外學習

### `GraphLegend.tsx` 結構

```tsx
// frontend/app/components/GraphLegend.tsx
export const ENTITY_TYPE_COLORS: Record<string, string> = {
  Person: '#EF4444', Organization: '#3B82F6', Location: '#10B981',
  Concept: '#F59E0B', Event: '#8B5CF6', Product: '#EC4899',
  Unknown: '#6B7280',
};
```

Legend 用 `absolute bottom-4 left-4` 定位，半透明背景（`bg-slate-900/80 backdrop-blur-sm`），純 Tailwind 不引 library。

### `GraphView.tsx` 改動重點

```tsx
// 舊：一律紫色
nodeColor={(node) => highlightedNodes.includes(node.id) ? '#ffd700' : '#818cf8'}

// 新：查表上色，保留高亮優先級
nodeColor={(node) => {
  if (highlightedNodes.includes(node.id)) return '#ffd700';
  return ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown;
}}
```

注意：`nodeCanvasObject` 內也要同步改，否則 canvas 渲染仍會是舊色。

---

## Phase 6｜對照實驗（20 分鐘）⭐ 教學高潮

### 準備 3 份測試文件

1. **技術文件**：任何 arXiv 論文 abstract（e.g. GraphRAG 論文摘要）
2. **維基條目 PDF**：維基「Elon Musk」條目，列印成 PDF
3. **新聞稿**：任一則 TechCrunch 文章

### 步驟

**A 組（naive 版）**：
```bash
git checkout main
# 重啟 backend / frontend
# Reset Graph → 依序上傳 3 份文件 → 記錄以下觀察
```

**B 組（semantic 版）**：
```bash
git checkout feature/semantic-graphrag
# 重啟 backend / frontend（注意依賴已不同）
cd backend && uv sync  # 確保 lock 同步
# Reset Graph → 依序上傳同樣 3 份文件
```

### 觀察表格

| 觀察項 | naive 版 | semantic 版 |
|---|---|---|
| 每份文件切出幾個 chunk | | |
| Graph 總節點數 | | |
| Graph 總關係數 | | |
| 節點顏色種類 | 1 種（灰） | 期望 4–6 種 |
| 關係型別種類 | 多種模糊自由字串 | 期望 3–6 種（在 6 白名單內） |
| 問題「Who works at Apple?」的答案品質 | | |

### 刻意設計的陷阱問題

準備一份文件，**在 1000 字邊界剛好截斷某個重要論點**（例：第 998 字是「Tesla 的 Austin 工廠」，第 1001 字是「由 Elon Musk 拍板決定」）。

- naive 版：會把這兩句切到不同 chunk，查詢「Austin 工廠是誰決定的？」答錯
- semantic 版：因為相似度判斷會把這兩句放同一 chunk，答對

這是 semantic chunking 最有感的示範。

### 截圖比對

把兩版的 Graph 畫面截圖並排：
- naive 版：一坨灰色節點、邊標註 `associated_with` / `合作` 等雜色
- semantic 版：六色分明、邊是 `WORKS_AT` 等清楚標籤

把截圖存到 `docs/images/compare-naive-vs-semantic.png` 方便日後簡報。
```

**Step 2：更新 sync**

- 已完成：`[x] Task 15：walkthrough-semantic.md Phase 5–6（前端著色 + 對照實驗）`

**Gemini CLI Commit Message 建議：**
```
docs: walkthrough-semantic.md 新增 Phase 5–6

前端著色細節、對照實驗腳本、陷阱問題設計、截圖比對指引。
```

---

### Task 16：walkthrough Phase 7 + 驗證清單

**Files:**
- Modify: `walkthrough-semantic.md`（append）

**Step 1：append**

```markdown
---

## Phase 7｜What's Next：生產級 GraphRAG 的延伸（10 分鐘閱讀）

本教學到此是「理解 GraphRAG」夠用的版本，但生產級系統還需要：

### 1. 真 Graph 資料庫 vs SQLite

- **SQLite**：教學展示夠，但 3 跳以上 traversal 效能差
- **Neo4j / NebulaGraph**：生產首選，Cypher/nGQL 查詢表達力強
- **Amazon Neptune / TigerGraph**：雲端託管選項

### 2. Community Detection

真實文件會產生成百上千個節點，需要自動群集：
- **Leiden 演算法**：比 Louvain 更穩定，微軟 GraphRAG 默認用這
- **應用**：回答「整份文件的高層主題有哪些？」——在 community 層生成摘要後再檢索

### 3. Hybrid Search

- **Dense**（向量相似度）：語意匹配強，但未必對專有名詞精準
- **Sparse**（BM25 / TF-IDF）：對關鍵字精準，但不懂語意
- **Hybrid**：兩者加權混合，RRF（Reciprocal Rank Fusion）是常見融合法

### 4. 延伸閱讀

- [Microsoft GraphRAG 論文](https://arxiv.org/abs/2404.16130)
- [LangChain GraphRAG 官方 blog](https://blog.langchain.dev/enhancing-rag-based-applications-accuracy-by-constructing-and-leveraging-knowledge-graphs/)
- [Neo4j + LangChain cookbook](https://neo4j.com/developer-blog/langchain-graph-rag/)

---

## 附錄｜手動驗證清單

完成教學後請逐項確認：

- [ ] `git branch --show-current` 顯示 `feature/semantic-graphrag`
- [ ] `backend/pyproject.toml` 含 `langchain-experimental` 依賴
- [ ] `backend/app/semantic_rag_engine.py` 存在且被 `main.py` import
- [ ] `backend/app/rag_engine.py` **仍存在**（供對照參考）
- [ ] `uv run pytest -v` 測試全綠
- [ ] 上傳文件後 loading 明顯比 naive 版慢
- [ ] 前端 Graph 節點至少 2 種以上顏色
- [ ] hover 節點顯示 `[Person]` 等 type 後綴
- [ ] 左下角 GraphLegend 浮層存在
- [ ] Reset Graph 後重傳仍能重建彩色圖譜
- [ ] Grounding 側欄、Chat about this Concept 功能沒壞（M7 回歸）

### 結語

恭喜完成 Semantic GraphRAG 對照組！現在你體驗過 2 種 GraphRAG 實作方式：

- **main**：從零打造、技術棧最精簡、適合理解「GraphRAG 到底在做什麼」
- **feature/semantic-graphrag**：LangChain 標準堆疊、schema 約束、適合當生產雛形起點

兩份都是有價值的教學素材。
```

**Step 2：更新 sync**

- 已完成：`[x] Task 16：walkthrough-semantic.md Phase 7 + 驗證清單`

**Gemini CLI Commit Message 建議：**
```
docs: walkthrough-semantic.md 完成 Phase 7 與驗證清單

涵蓋 Neo4j / community detection / hybrid search 延伸主題與手動驗證 checklist。
```

---

## Phase E：收尾（Task 17）

### Task 17：清理 + 推上遠端（optional）

**Files:**
- Modify: `.antigravity_sync.md`

**Step 1：確認全部測試過**

```bash
cd backend && uv run pytest -v
```

**Step 2：更新 `.antigravity_sync.md` 為「專案完成」狀態**

把「當前階段」改為：
```
已完成 feature/semantic-graphrag 分支全部 17 個 Task。
分支永不合併回 main，作為教學對照組永久保留。
```

把「Antigravity 後續任務」與「Gemini CLI 後續任務」都標記 `[ ] N/A - 本分支開發完成`。

**Step 3：（選）推上 GitHub**

```bash
git push -u origin feature/semantic-graphrag
```

**Step 4：告知使用者**

「Semantic GraphRAG 對照組分支全部完成，可以開始教學示範。」

---

## 附：全 Task 一覽

| # | Task | 主要檔案 | Commit Prefix |
|---|---|---|---|
| 1 | 安裝依賴、測試框架 | `backend/pyproject.toml` | `chore` |
| 2 | SemanticChunker 紅燈測試 | `backend/tests/test_semantic_rag_engine.py` | `test` |
| 3 | SemanticRAGEngine 骨架 | `backend/app/semantic_rag_engine.py` | `feat` |
| 4 | LLMGraphTransformer 紅燈測試 | 同上測試檔 | `test` |
| 5 | LLMGraphTransformer 實作 | `semantic_rag_engine.py` | `feat` |
| 6 | process_document + 雙軌寫入 | 同上 | `feat` |
| 7 | main.py 切換 | `backend/app/main.py` | `feat` |
| 8 | GraphLegend 元件 | `frontend/app/components/GraphLegend.tsx` | `feat` |
| 9 | GraphView 著色 | `frontend/app/components/GraphView.tsx` | `feat` |
| 10 | page.tsx 相容性檢查 | Read only | N/A |
| 11 | E2E 煙霧測試 | Read only | N/A |
| 12 | walkthrough Phase 1–2 | `walkthrough-semantic.md` | `docs` |
| 13 | walkthrough Phase 3 | 同上 | `docs` |
| 14 | walkthrough Phase 4 | 同上 | `docs` |
| 15 | walkthrough Phase 5–6 | 同上 | `docs` |
| 16 | walkthrough Phase 7 + 清單 | 同上 | `docs` |
| 17 | 收尾與 push | `.antigravity_sync.md` | N/A |

---

## 風險紀錄

| 風險 | 緩解 |
|---|---|
| SemanticChunker 對中文斷句不穩定 | fallback 到 RecursiveCharacterTextSplitter |
| LLMGraphTransformer 違反 schema | prompt 有強約束；若違反就 skip 該 chunk |
| Gemini API 速率限制 | 前 3 個 chunk 才萃圖譜（沿用 naive 版策略） |
| 測試無 API key 會 skip | `conftest.py` auto-skip，local dev 記得設 |
| ChromaDB collection 與 main 分支共用 | 不同 checkout 不會同時跑；切分支前記得 reset |
