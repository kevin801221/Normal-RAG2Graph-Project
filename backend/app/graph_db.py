import sqlite3
import json
import logging
from typing import List, Dict, Any

logger = logging.getLogger(__name__)

class GraphDB:
    def __init__(self, db_path: str = "./local_graph.db"):
        self.db_path = db_path
        self._init_db()

    def _get_conn(self):
        return sqlite3.connect(self.db_path)

    def _init_db(self):
        conn = self._get_conn()
        cursor = conn.cursor()
        
        # 建立 Entities 表
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS entities (
                id TEXT PRIMARY KEY,
                name TEXT UNIQUE,
                type TEXT
            )
        ''')
        
        # 建立 Relations 表
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS relations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_name TEXT,
                target_name TEXT,
                relation_type TEXT,
                chunk_id TEXT,
                FOREIGN KEY(source_name) REFERENCES entities(name),
                FOREIGN KEY(target_name) REFERENCES entities(name)
            )
        ''')
        
        conn.commit()
        conn.close()

    def add_entity(self, name: str, entity_type: str = "Unknown"):
        if not name: return
        conn = self._get_conn()
        cursor = conn.cursor()
        try:
            cursor.execute(
                "INSERT OR IGNORE INTO entities (id, name, type) VALUES (?, ?, ?)",
                (name, name, entity_type)
            )
            conn.commit()
        except sqlite3.Error as e:
            logger.error(f"Failed to add entity: {e}")
        finally:
            conn.close()

    def add_relation(self, source: str, target: str, relation_type: str, chunk_id: str):
        if not source or not target: return
        
        # 確保節點存在
        self.add_entity(source)
        self.add_entity(target)
        
        conn = self._get_conn()
        cursor = conn.cursor()
        try:
            cursor.execute(
                "INSERT INTO relations (source_name, target_name, relation_type, chunk_id) VALUES (?, ?, ?, ?)",
                (source, target, relation_type, chunk_id)
            )
            conn.commit()
        except sqlite3.Error as e:
            logger.error(f"Failed to add relation: {e}")
        finally:
            conn.close()

    def delete_by_chunk_id(self, chunk_ids: List[str]):
        """在刪除文件時，刪除其產生的關係。孤立實體暫不清理以求簡化。"""
        if not chunk_ids: return
        conn = self._get_conn()
        cursor = conn.cursor()
        try:
            placeholders = ','.join('?' * len(chunk_ids))
            cursor.execute(f"DELETE FROM relations WHERE chunk_id IN ({placeholders})", chunk_ids)
            conn.commit()
        except sqlite3.Error as e:
            logger.error(f"Failed to delete relations: {e}")
        finally:
            conn.close()

    def get_graph_data(self) -> Dict[str, Any]:
        """打包成前端 force-graph 需要的 {nodes, links} 格式"""
        conn = self._get_conn()
        cursor = conn.cursor()
        
        # 為了避免資料過大，這裡取限制或群組
        cursor.execute("SELECT name, type FROM entities")
        nodes_rows = cursor.fetchall()
        
        cursor.execute("SELECT source_name, target_name, relation_type FROM relations")
        links_rows = cursor.fetchall()
        conn.close()
        
        nodes = [{"id": row[0], "name": row[0], "type": row[1], "val": 1} for row in nodes_rows]
        links = [{"source": row[0], "target": row[1], "name": row[2]} for row in links_rows]
        
        return {
            "nodes": nodes,
            "links": links
        }

    def get_chunk_ids_by_node(self, node_name: str) -> List[str]:
        """找出所有與該節點名稱相關的 chunk_id"""
        conn = self._get_conn()
        cursor = conn.cursor()
        cursor.execute(
            "SELECT DISTINCT chunk_id FROM relations WHERE source_name = ? OR target_name = ?",
            (node_name, node_name)
        )
        rows = cursor.fetchall()
        conn.close()
        return [row[0] for row in rows]

    def get_all_entity_names(self) -> List[str]:
        """取得所有 entity 名稱，供 chat 反查字串比對。"""
        conn = self._get_conn()
        cursor = conn.cursor()
        cursor.execute("SELECT name FROM entities")
        rows = cursor.fetchall()
        conn.close()
        return [row[0] for row in rows if row[0]]

    def reset_db(self):
        """完全清空圖譜資料表"""
        conn = self._get_conn()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM relations")
        cursor.execute("DELETE FROM entities")
        conn.commit()
        conn.close()
        logger.info("已清空 SQLite 圖譜資料庫")

graph_db = GraphDB()
