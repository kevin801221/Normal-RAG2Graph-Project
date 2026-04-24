"""SemanticRAGEngine 單元測試"""
import pytest


DIFFERENT_TOPICS_TEXT = """
Python is a high-level programming language known for its readability and versatility.
It supports multiple programming paradigms including object-oriented and functional programming.
Python has a vast ecosystem of libraries for data science and machine learning.
Developers love Python for rapid prototyping and production deployment alike.

The Eiffel Tower is a wrought-iron lattice tower located in Paris, France.
It was completed in 1889 and stands 330 metres tall.
Millions of tourists visit the Eiffel Tower every year to admire the city from its observation decks.
The tower was originally intended as a temporary exhibit for the 1889 World's Fair.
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


GRAPH_SAMPLE_TEXT = (
    "Elon Musk is the CEO of Tesla, which is headquartered in Austin, Texas. "
    "Tesla produces electric cars including the Model S and Model 3."
)


def test_graph_transformer_respects_allowed_nodes():
    """所有萃取出來的 node.type 必須在 ALLOWED_NODES 內。"""
    from app.semantic_rag_engine import SemanticRAGEngine, ALLOWED_NODES

    engine = SemanticRAGEngine()
    graph_docs = engine._extract_graph(GRAPH_SAMPLE_TEXT)

    all_types = {node.type for gd in graph_docs for node in gd.nodes}
    assert all_types, "應該要萃取出至少一個 node"
    invalid = all_types - set(ALLOWED_NODES)
    assert not invalid, f"出現超出 schema 的 node type：{invalid}"


def test_graph_transformer_respects_allowed_relationships():
    """所有萃取出來的 relationship.type 必須在 ALLOWED_RELATIONSHIPS 內。"""
    from app.semantic_rag_engine import SemanticRAGEngine, ALLOWED_RELATIONSHIPS

    engine = SemanticRAGEngine()
    graph_docs = engine._extract_graph(GRAPH_SAMPLE_TEXT)

    all_types = {rel.type for gd in graph_docs for rel in gd.relationships}
    # 允許某段文本沒萃出 relationship；若有萃出就必須合規
    invalid = all_types - set(ALLOWED_RELATIONSHIPS)
    assert not invalid, f"出現超出 schema 的 relationship type：{invalid}"
