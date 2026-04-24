"""pytest 共用 fixture"""
import os

import pytest


@pytest.fixture(autouse=True)
def _ensure_api_key():
    """沒設 GEMINI_API_KEY 就 skip，避免 CI 或無金鑰環境硬跑失敗。"""
    if not os.environ.get("GEMINI_API_KEY") and not os.environ.get("GOOGLE_API_KEY"):
        pytest.skip("GEMINI_API_KEY / GOOGLE_API_KEY 未設定，跳過需要 Gemini API 的測試。")
