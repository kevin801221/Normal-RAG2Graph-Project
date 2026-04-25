"""
Normal-RAG2Graph-Project Backend — 起手式骨架

這是 starter-kit 分支的最小 FastAPI 應用，等學生在 Stage 1（普通 RAG）
親手把它擴充成完整的後端。

啟動方式（依 .agents/rules.md，後端一律使用 uv）：

    cd backend
    uv run uvicorn app.main:app --reload

成功後可開瀏覽器：
    - http://127.0.0.1:8000/health  ← 健康檢查
    - http://127.0.0.1:8000/docs    ← Swagger UI
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Normal RAG2Graph Backend (starter-kit)", version="0.0.1")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    """健康檢查。學生會在 Stage 1 把更多 endpoint 加進來。"""
    return {"status": "ok", "stage": "starter-kit"}
