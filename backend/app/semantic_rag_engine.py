"""
Semantic GraphRAG 引擎（LangChain 版對照組）

與 naive 版（rag_engine.py）差異：
  - Chunking: SemanticChunker（embedding 驅動）取代 RecursiveCharacterTextSplitter
  - Graph 萃取: LLMGraphTransformer（schema-constrained）取代自寫 Gemini prompt
  - Entity/Relation 帶真實型別，不再統一 "Unknown"
"""
import os
import json
import logging
from typing import List, Dict, Any

import chromadb
from chromadb.utils import embedding_functions
import google.generativeai as genai
from pypdf import PdfReader

from langchain_core.documents import Document
from langchain_experimental.graph_transformers import LLMGraphTransformer
from langchain_experimental.text_splitter import SemanticChunker
from langchain_google_genai import GoogleGenerativeAIEmbeddings, ChatGoogleGenerativeAI
from langchain_text_splitters import RecursiveCharacterTextSplitter

from .graph_db import graph_db

logger = logging.getLogger(__name__)

# Schema 約束：6 種節點 + 6 種關係
ALLOWED_NODES = ["Person", "Organization", "Location", "Concept", "Event", "Product"]
ALLOWED_RELATIONSHIPS = [
    "WORKS_AT", "LOCATED_IN", "PART_OF",
    "RELATED_TO", "CREATED_BY", "HAS_A",
]


class SemanticRAGEngine:
    def __init__(self):
        self.api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if not self.api_key:
            logger.warning("GEMINI_API_KEY / GOOGLE_API_KEY 尚未設定。")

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

        self.llm = ChatGoogleGenerativeAI(
            model="gemini-2.5-flash",
            temperature=0,
            google_api_key=self.api_key,
        )
        self.graph_transformer = LLMGraphTransformer(
            llm=self.llm,
            allowed_nodes=ALLOWED_NODES,
            allowed_relationships=ALLOWED_RELATIONSHIPS,
        )

        # ChromaDB：sem 分支與 naive 分支共用 collection（不同 checkout 不同時跑）
        self.chroma_client = chromadb.PersistentClient(path="./local_chromadb")
        self.chroma_ef = embedding_functions.GoogleGenerativeAiEmbeddingFunction(
            api_key=self.api_key,
            model_name="models/gemini-embedding-001",
        )
        self.collection = self.chroma_client.get_or_create_collection(
            name="documents_collection",
            embedding_function=self.chroma_ef,
        )

        # 直接走 google-generativeai 的生成模型（query 時用；與 naive 版一致）
        if self.api_key:
            genai.configure(api_key=self.api_key)
        self.gen_model = genai.GenerativeModel("gemini-2.5-flash")
        self.kg_model = genai.GenerativeModel(
            "gemini-2.5-flash",
            generation_config={"response_mime_type": "application/json"},
        )

    def _extract_graph(self, text: str):
        """用 LLMGraphTransformer 做 schema-constrained 圖譜萃取（sync）。

        回傳 List[GraphDocument]。用 sync 版 convert_to_graph_documents，
        避免在 FastAPI BackgroundTasks thread 裡起 asyncio event loop。
        """
        if not text or not text.strip():
            return []
        docs = [Document(page_content=text)]
        return self.graph_transformer.convert_to_graph_documents(docs)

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

    def _write_graph_to_db(self, graph_docs, chunk_id: str) -> None:
        """把 LangChain GraphDocument 寫進既有 SQLite graph_db。

        順序很重要：先寫 entity（帶 type），再寫 relation。
        因為 graph_db.add_entity 是 INSERT OR IGNORE，節點已存在就不覆蓋；
        而 add_relation 內部會呼叫 add_entity(name) 不傳 type，
        若節點尚未建立，會被標成 Unknown。
        """
        for gd in graph_docs:
            for node in gd.nodes:
                graph_db.add_entity(name=node.id, entity_type=node.type)
        for gd in graph_docs:
            for rel in gd.relationships:
                graph_db.add_relation(
                    source=rel.source.id,
                    target=rel.target.id,
                    relation_type=rel.type,
                    chunk_id=chunk_id,
                )

    def process_document(self, doc_id: str, file_path: str, file_name: str) -> None:
        """解析 → SemanticChunker 切割 → 雙軌寫入（Chroma + Graph DB）。"""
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

            # 3. 寫入 ChromaDB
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

            # 4. Graph 萃取（限前 3 個 chunk 控成本，與 naive 版策略一致）
            for i, chunk in enumerate(chunks[:3]):
                chunk_id = ids[i]
                try:
                    graph_docs = self._extract_graph(chunk)
                    self._write_graph_to_db(graph_docs, chunk_id)
                except Exception as e:
                    logger.warning("Chunk %s 的圖譜萃取失敗：%s", chunk_id, e)

        except Exception as e:
            logger.error("處理文件 %s 時發生錯誤：%s", file_name, str(e))
            raise

    def get_all_documents(self) -> List[Dict[str, str]]:
        results = self.collection.get(include=["metadatas"])
        docs: Dict[str, str] = {}
        if results["metadatas"]:
            for meta in results["metadatas"]:
                if meta and "doc_id" in meta:
                    docs[meta["doc_id"]] = meta["file_name"]
        return [{"doc_id": k, "file_name": v} for k, v in docs.items()]

    def delete_document(self, doc_id: str) -> None:
        results = self.collection.get(where={"doc_id": doc_id})
        chunk_ids = results["ids"] if results and "ids" in results else []
        graph_db.delete_by_chunk_id(chunk_ids)
        self.collection.delete(where={"doc_id": doc_id})
        logger.info("已刪除文件及對應圖譜: doc_id %s", doc_id)

    def get_chunks_by_ids(self, chunk_ids: List[str]) -> List[Dict[str, Any]]:
        if not chunk_ids:
            return []
        results = self.collection.get(
            ids=chunk_ids, include=["documents", "metadatas"]
        )
        retrieved = []
        if results["documents"]:
            for idx, doc in enumerate(results["documents"]):
                meta = results["metadatas"][idx]
                retrieved.append({
                    "id": results["ids"][idx],
                    "source": meta.get("file_name", "Unknown"),
                    "text_snippet": doc,
                })
        return retrieved

    def reset_all(self) -> None:
        """重置 Chroma + SQLite。"""
        # ChromaDB 1.x 不允許 delete(where={})；改成先抓所有 id 再刪
        try:
            all_items = self.collection.get()
            if all_items["ids"]:
                self.collection.delete(ids=all_items["ids"])
        except Exception as e:
            logger.warning("清空 Chroma 失敗：%s", e)
        graph_db.reset_db()
        logger.info("Semantic 引擎已全面重置。")

    def query(self, user_query: str, mode: str = "vector") -> Dict[str, Any]:
        """向量檢索 + Gemini 生成，mode=hybrid 時額外回傳高亮節點。"""
        try:
            results = self.collection.query(
                query_texts=[user_query],
                n_results=5,
                include=["documents", "metadatas", "distances"],
            )

            retrieved_chunks: List[Dict[str, Any]] = []
            context_text = ""
            highlighted_node_ids: List[str] = []

            if results["documents"] and results["documents"][0]:
                for idx, doc in enumerate(results["documents"][0]):
                    meta = results["metadatas"][0][idx]
                    distance = (
                        results["distances"][0][idx]
                        if results.get("distances") else 0.0
                    )
                    source_name = meta.get("file_name", "Unknown Source")
                    chunk_id = results["ids"][0][idx]
                    retrieved_chunks.append({
                        "id": chunk_id,
                        "source": source_name,
                        "score": 1.0 - distance,
                        "text_snippet": doc[:200] + "..." if len(doc) > 200 else doc,
                    })
                    context_text += f"\n\n--- 來源: {source_name} ---\n{doc}"

            if mode == "hybrid":
                try:
                    p = (
                        "從以下使用者的問題中擷取最關鍵的名詞實體，用 JSON 陣列表示，"
                        '例如 ["機器學習", "蘋果公司"]。問題：' + user_query
                    )
                    res = self.kg_model.generate_content(p)
                    entities = json.loads(res.text)
                    if isinstance(entities, list):
                        highlighted_node_ids = entities
                except Exception as e:
                    logger.warning("Hybrid 模式高亮關鍵字擷取失敗: %s", e)

            system_prompt = (
                "你是一個精準且專業的問答助手。請根據以下檢索到的「參考上下文」"
                "來回答使用者的問題。如果參考上下文中沒有足夠的資訊，"
                "請誠實地回答您不知道，不要編造資訊。"
                "無論使用者的問題語言為何，請一律使用繁體中文（zh-TW）來回答。\n\n"
                "【參考上下文開始】"
                f"{context_text}\n"
                "【參考上下文結束】\n"
            )
            prompt = system_prompt + f"\n使用者問題: {user_query}\n回答: "
            response = self.gen_model.generate_content(prompt)
            answer = response.text

            # 反查 answer 中提到的 graph 實體（子字串 match）
            referenced_node_ids = self._find_referenced_entities(answer)

            return {
                "answer": answer,
                "retrieved_context": retrieved_chunks,
                "highlighted_node_ids": highlighted_node_ids,
                "referenced_node_ids": referenced_node_ids,
            }
        except Exception as e:
            logger.error("查詢失敗：%s", str(e))
            return {
                "answer": f"抱歉，系統在處理查詢時發生錯誤: {str(e)}",
                "retrieved_context": [],
                "highlighted_node_ids": [],
                "referenced_node_ids": [],
            }

    def _find_referenced_entities(self, answer_text: str) -> List[str]:
        """用 substring match 從答案中挑出 graph 裡真實存在的 entity。

        規則：
          - 跳過長度 < 2 的實體名（避免誤中文字雜訊）
          - 大小寫不敏感
          - 答案裡同一實體重複出現只算一次
          - 按名稱長度 desc 排序，優先 match 長名稱避免「Apple」先中而遮蔽「Apple Inc.」
        """
        if not answer_text:
            return []
        names = [n for n in graph_db.get_all_entity_names() if n and len(n) >= 2]
        names_sorted = sorted(names, key=len, reverse=True)
        lower_answer = answer_text.lower()
        matched: List[str] = []
        seen: set[str] = set()
        for name in names_sorted:
            if name in seen:
                continue
            if name.lower() in lower_answer:
                matched.append(name)
                seen.add(name)
        return matched


# 匯出 singleton（與 rag_engine.py 風格一致）
semantic_rag_engine = SemanticRAGEngine()
