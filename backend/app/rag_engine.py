import os
import uuid
import logging
import json
from typing import List, Dict, Any

from pypdf import PdfReader
from langchain_text_splitters import RecursiveCharacterTextSplitter
import chromadb
import google.generativeai as genai
from chromadb.utils import embedding_functions

from .graph_db import graph_db

logger = logging.getLogger(__name__)

class RagEngine:
    def __init__(self):
        self.api_key = os.environ.get("GEMINI_API_KEY")
        if not self.api_key:
            logger.warning("GEMINI_API_KEY 尚未設定，建立 RAG 引擎可能會失敗。")
        else:
            genai.configure(api_key=self.api_key)
        
        self.chroma_client = chromadb.PersistentClient(path="./local_chromadb")
        
        # 使用 Google Generative AI 的 Embedding Function
        self.embedding_function = embedding_functions.GoogleGenerativeAiEmbeddingFunction(
            api_key=self.api_key,
            # 根據憲法規定，絕對強制使用以下字串
            model_name="models/gemini-embedding-001"
        )
        
        self.collection = self.chroma_client.get_or_create_collection(
            name="documents_collection",
            embedding_function=self.embedding_function
        )
        
        # 用於生成的 Model (Gemini 2.5 Flash)
        self.gen_model = genai.GenerativeModel("gemini-2.5-flash")
        # 用於結構化萃取 KG 的 Model
        self.kg_model = genai.GenerativeModel('gemini-2.5-flash', generation_config={"response_mime_type": "application/json"})
        
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=200
        )

    def extract_and_store_kg(self, chunk_text: str, chunk_id: str):
        """利用 Gemini 解析段落中的實體與關係，寫入 SQLite GraphDB"""
        prompt = f"""
請從以下文本中提取出核心實體 (Entity) 以及實體間的關係 (Relationship)。
將結果封裝為 JSON 格式，如下所示：
{{
    "relations": [
        {{"source": "實體A", "target": "實體B", "relationship": "關係描述"}}
    ]
}}
文本：
{chunk_text}
"""
        try:
            response = self.kg_model.generate_content(prompt)
            data = json.loads(response.text)
            relations = data.get("relations", [])
            for rel in relations:
                source = rel.get("source")
                target = rel.get("target")
                relation_type = rel.get("relationship", "associated_with")
                if source and target:
                    graph_db.add_relation(source, target, relation_type, chunk_id)
        except Exception as e:
            logger.warning(f"針對 Chunk {chunk_id} 萃取知識圖譜失敗: {e}")

    def process_document(self, doc_id: str, file_path: str, file_name: str) -> None:
        """解析文件、分塊、並存入 ChromaDB，外加知識圖譜萃取"""
        try:
            # 1. Parsing
            text = ""
            if file_name.lower().endswith(".pdf"):
                reader = PdfReader(file_path)
                for page in reader.pages:
                    text += page.extract_text() + "\n"
            else:
                # 預設為純文字
                with open(file_path, "r", encoding="utf-8") as f:
                    text = f.read()
                    
            if not text.strip():
                raise ValueError("無法提取有效的文字內容。")

            # 2. Chunking
            chunks = self.text_splitter.split_text(text)
            if not chunks:
                return

            # 3. 準備寫入 ChromaDB
            ids = []
            metadatas = []
            documents = []
            
            for i, chunk in enumerate(chunks):
                chunk_id = f"{doc_id}_chunk_{i}"
                ids.append(chunk_id)
                documents.append(chunk)
                metadatas.append({
                    "doc_id": doc_id,
                    "file_name": file_name,
                    "chunk_index": i
                })
                # 執行 KG 抽取與入庫 (限制僅抽取前 3 個 Chunk 以免等太久或被 API 限速)
                if i < 3:
                    self.extract_and_store_kg(chunk, chunk_id)
                
            # 寫入 ChromaDB
            self.collection.add(
                documents=documents,
                metadatas=metadatas,
                ids=ids
            )
            logger.info(f"成功處理並索引文件: {file_name} (doc_id: {doc_id}), 總計 {len(chunks)} 個 chunks。")
        except Exception as e:
            logger.error(f"處理文件 {file_name} 時發生錯誤: {str(e)}")
            raise

    def get_all_documents(self) -> List[Dict[str, str]]:
        """取得目前索引的所有文件列表 (利用 Metadata)"""
        results = self.collection.get(include=["metadatas"])
        docs = {}
        if results["metadatas"]:
            for meta in results["metadatas"]:
                if meta and "doc_id" in meta:
                    docs[meta["doc_id"]] = meta["file_name"]
                
        return [{"doc_id": k, "file_name": v} for k, v in docs.items()]

    def delete_document(self, doc_id: str) -> None:
        """刪除特定文件，包含其 Chroma 向量及 Graph 中的關係"""
        # 1. 找出該文件包含的 chunk id
        results = self.collection.get(where={"doc_id": doc_id})
        chunk_ids = results["ids"] if results and "ids" in results else []
        
        # 2. 刪除 SQLite 內的關係
        graph_db.delete_by_chunk_id(chunk_ids)
        
        # 3. 刪除 Chroma
        self.collection.delete(where={"doc_id": doc_id})
        logger.info(f"已刪除文件及對應圖譜: doc_id {doc_id}")

    def get_chunks_by_ids(self, chunk_ids: List[str]) -> List[Dict[str, Any]]:
        """透過 ID 清單從 ChromaDB 抓取原始片段內容"""
        if not chunk_ids:
            return []
        
        results = self.collection.get(
            ids=chunk_ids,
            include=["documents", "metadatas"]
        )
        
        retrieved = []
        if results["documents"]:
            for idx, doc in enumerate(results["documents"]):
                meta = results["metadatas"][idx]
                retrieved.append({
                    "id": results["ids"][idx],
                    "source": meta.get("file_name", "Unknown"),
                    "text_snippet": doc
                })
        return retrieved

    def reset_all(self) -> None:
        """重置整個系統：清空 Chroma 與 SQLite"""
        # 1. 清空 Chroma 集合內容
        self.collection.delete(where={})
        
        # 2. 清空 SQLite
        graph_db.reset_db()
        logger.info("系統已全面重置。")

    def query(self, user_query: str, mode: str = "vector") -> Dict[str, Any]:
        """檢索與問答"""
        try:
            # 1. 檢索 (Retrieval)
            results = self.collection.query(
                query_texts=[user_query],
                n_results=5,
                include=["documents", "metadatas", "distances"]
            )
            
            retrieved_chunks = []
            context_text = ""
            highlighted_node_ids = []
            
            if results["documents"] and len(results["documents"]) > 0 and len(results["documents"][0]) > 0:
                for idx, doc in enumerate(results["documents"][0]):
                    meta = results["metadatas"][0][idx]
                    distance = results["distances"][0][idx] if "distances" in results and results["distances"] else 0.0
                    source_name = meta.get("file_name", "Unknown Source")
                    chunk_id = results["ids"][0][idx]
                    
                    retrieved_chunks.append({
                        "id": chunk_id,
                        "source": source_name,
                        "score": 1.0 - distance, # Chroma 預設距離 L2 等轉換，這裡僅作示意
                        "text_snippet": doc[:200] + "..." if len(doc) > 200 else doc
                    })
                    
                    context_text += f"\n\n--- 來源: {source_name} ---\n{doc}"

            # 如果啟用了 Hybrid 模式，透過簡單的 LLM 實體萃取，找出在 Graph 的關聯 Node IDs 高亮
            if mode == "hybrid":
                try:
                    p = f"從以下使用者的問題中擷取最關鍵的名詞實體，用 JSON 陣列表示，例如 [\"機器學習\", \"蘋果公司\"]。問題：{user_query}"
                    res = self.kg_model.generate_content(p)
                    entities = json.loads(res.text)
                    if isinstance(entities, list):
                        highlighted_node_ids = entities
                except Exception as e:
                    logger.warning(f"Hybrid 模式高亮關鍵字擷取失敗: {e}")
            
            # 2. 生成 (Generation)
            system_prompt = f"""你是一個精準且專業的問答助手。請根據以下檢索到的「參考上下文」來回答使用者的問題。
如果參考上下文中沒有足夠的資訊，請誠實地回答您不知道，不要編造資訊。
無論使用者的問題語言為何，請一律使用繁體中文（zh-TW）來回答。

【參考上下文開始】
{context_text}
【參考上下文結束】
"""
            # 使用 Gemini 產生回覆
            prompt = system_prompt + f"\n使用者問題: {user_query}\n回答: "
            response = self.gen_model.generate_content(prompt)
            answer = response.text
            
            return {
                "answer": answer,
                "retrieved_context": retrieved_chunks,
                "highlighted_node_ids": highlighted_node_ids
            }
        except Exception as e:
            logger.error(f"查詢失敗: {str(e)}")
            return {
                "answer": f"抱歉，系統在處理查詢時發生錯誤: {str(e)}",
                "retrieved_context": [],
                "highlighted_node_ids": []
            }

rag_engine = RagEngine()
