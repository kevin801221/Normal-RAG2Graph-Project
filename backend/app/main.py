import os
import uuid
import shutil
from typing import Dict, Any, Optional

from fastapi import FastAPI, UploadFile, File, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .semantic_rag_engine import semantic_rag_engine as rag_engine
from .graph_db import graph_db

app = FastAPI(title="Normal RAG2Graph Backend", version="0.1.0")

# 設定 CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # 這裡為了雛形簡單起見允許所有來源，後續可限制為前端位置
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 用來模擬簡單的 job storage (在記憶體內) 
# TODO: 實際上線可改為 SQLite 追蹤
job_store: Dict[str, Dict[str, Any]] = {}

# Pydantic 請求與回應模型
class QueryRequest(BaseModel):
    query: str
    mode: str = "vector"

class ChatResponse(BaseModel):
    answer: str
    retrieved_context: list
    highlighted_node_ids: list
    referenced_node_ids: list = []

def process_file_background(job_id: str, doc_id: str, file_path: str, file_name: str):
    """
    於背景執行的檔案處理任務
    """
    try:
        job_store[job_id]["status"] = "processing"
        
        # 呼叫 rag_engine 進行處理
        rag_engine.process_document(doc_id=doc_id, file_path=file_path, file_name=file_name)
        
        job_store[job_id]["status"] = "completed"
    except Exception as e:
        job_store[job_id]["status"] = "failed"
        job_store[job_id]["error"] = str(e)
    finally:
        # 清除暫存檔 (根據設計若不保留檔案原始檔)
        if os.path.exists(file_path):
            os.remove(file_path)

@app.post("/api/v1/documents/upload")
async def upload_document(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    """接收檔案上傳並啟動背景處理"""
    if not file.filename:
        raise HTTPException(status_code=400, detail="必須提供檔案。")
        
    doc_id = str(uuid.uuid4())
    job_id = f"job_{doc_id}"
    
    # 建立上傳暫存目錄
    temp_dir = "./temp_uploads"
    os.makedirs(temp_dir, exist_ok=True)
    temp_file_path = os.path.join(temp_dir, f"{doc_id}_{file.filename}")
    
    # 寫入暫存檔
    with open(temp_file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    # 初始化 Job 紀錄
    job_store[job_id] = {
        "job_id": job_id,
        "doc_id": doc_id,
        "file_name": file.filename,
        "status": "pending"
    }
    
    # 指派給 BackgroundTasks
    background_tasks.add_task(
        process_file_background,
        job_id=job_id,
        doc_id=doc_id,
        file_path=temp_file_path,
        file_name=file.filename
    )
    
    return {"job_id": job_id, "doc_id": doc_id}

@app.get("/api/v1/documents/status/{job_id}")
async def get_document_status(job_id: str):
    """查詢任務進度與狀態"""
    if job_id not in job_store:
        raise HTTPException(status_code=404, detail="找不到指定的 job_id")
    return job_store[job_id]

@app.get("/api/v1/documents")
async def get_documents():
    """回傳所有已索引的文件列表"""
    docs = rag_engine.get_all_documents()
    return {"documents": docs}

@app.delete("/api/v1/documents/{doc_id}")
async def delete_document(doc_id: str):
    """刪除文件及其在資料庫中的所有 Chunk 記錄"""
    try:
        rag_engine.delete_document(doc_id)
        return {"status": "success", "message": f"Doc {doc_id} 已移除"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/v1/chat/query", response_model=ChatResponse)
async def chat_query(request: QueryRequest):
    """使用者問答請求"""
    # 目前先支援純向量模式 (Vector)
    # 若未來要切換 GraphRAG, 可以判斷 request.mode == "hybrid"
    
    result = rag_engine.query(user_query=request.query, mode=request.mode)
    
    return ChatResponse(
        answer=result["answer"],
        retrieved_context=result["retrieved_context"],
        highlighted_node_ids=result["highlighted_node_ids"],
        referenced_node_ids=result.get("referenced_node_ids", []),
    )

@app.get("/api/v1/graph")
async def get_graph():
    """回傳所有知識圖譜的 Nodes 和 Links供前端 Force Graph 渲染"""
    return graph_db.get_graph_data()

@app.get("/api/v1/graph/node/{node_id}/chunks")
async def get_node_chunks(node_id: str):
    """回傳與特定節點相關的所有原始原文片段"""
    chunk_ids = graph_db.get_chunk_ids_by_node(node_id)
    chunks = rag_engine.get_chunks_by_ids(chunk_ids)
    return {"chunks": chunks}

@app.post("/api/v1/graph/reset")
async def reset_graph():
    """全面重置知識庫"""
    try:
        rag_engine.reset_all()
        return {"status": "success", "message": "知識庫已成功重置"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
