# Product Requirements Document (PRD)

## 1. 產品概述 (Product Overview)
本專案目標為開發一個可擴展的**文件知識庫與對話引擎 (Hybrid RAG 平台)**。
第一階段（目前）為基礎的「Vector Only」純向量檢索模式，使用者可以上傳常見文件 (`.docx`, `.pdf`, `.txt`) 建立個人化知識庫，並透過對話視窗向內文進行提問並查驗原始資料；後續階段，系統保留了「知識圖譜 (GraphRAG)」擴充準備，允許系統自主構建知識圖結構並切換模式展示更強大的關聯分析功能。

## 2. 目標使用者 (Target Users)
企業內部員工、研究人員或擁有大量文件的知識工作者，需要從複雜文本中快速爬梳答案、了解資訊間關聯，並尋求來源出處背書的進階讀者。

## 3. 核心功能規格 (Core Features)

### 3.1 文件管理與上傳模組
- **上傳檔案**：透過直覺的按鈕進行文件上傳，支援小於 50MB 的純文本、Word 及 PDF 檔。
- **進度回饋**：提供視覺化處理進度 (Parsing -> Chunking -> Vectorizing -> Completed)。過程為背景非同步作業，不阻塞使用者瀏覽器。
- **狀態列表顯示**：右側或 Tab 清單展示已索引文件的清單（包含檔名、索引時間、狀態標籤）。
- **刪除管理**：允許透過 UI 一鍵徹底刪除不需的文件（包含資料庫 Vectors 及關聯 Chunks 一併清理乾淨）。

### 3.2 智慧對話系統模組 (Chatbot Module)
- **聊天對話 (Chat Interface)**：氣泡式的對話窗呈現，包含打字機等待（三個小點跳動）與訊息對話紀錄。
- **回答產生**：利用高效的大型語言模型 (Google Gemini) 解答使用者問題。
- **上下文呈現 (Retrieved Context Panel)**：當使用者提問後，系統右半邊動態帶出系統認定最相關的文字切塊 (Top-5 Chunks)。這部分幫助使用者了解生成的邏輯與段落依據，避免機器幻覺。

### 3.3 Graph 擴充預備 (For Future Extensibility)
- 已經定義好預留的 `mode="hybrid"` 切換參數。
- 介面將保留完整的 Force Graph 組件區域，為後續導入 GraphRAG 模式（點與線視覺化、關聯高亮）提供空間。

## 4. UI / UX 設計標準
- 介面強制遵循 "Smart RAG" 深色主題 (Dark-mode, 背景配置 `slate-950`)。
- 全站使用 Glassmorphism 半透明毛玻璃視覺效果。
- Icons 配置一律依賴 `lucide-react`。
- 排版上為穩固的雙面板：左側負責業務邏輯的文字互動，右側視覺重心交給檢索回報或未來的資料可視化。
