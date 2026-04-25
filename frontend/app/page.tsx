'use client';

/**
 * Normal-RAG2Graph-Project Frontend — 起手式骨架
 *
 * 這是 starter-kit 分支的最小 Next.js 頁面，等學生在 Stage 1（普通 RAG）
 * 親手把它擴充成完整的 RAG UI。
 *
 * 啟動方式：
 *   cd frontend
 *   npm install      ← 第一次才需要
 *   npm run dev
 *
 * 然後開 http://localhost:3000
 */

import React from 'react';

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-8">
      <div className="max-w-2xl w-full bg-slate-900 border border-slate-700 rounded-2xl p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <span className="text-3xl">🚀</span>
          <h1 className="text-3xl font-bold text-indigo-400">
            Normal-RAG2Graph-Project
          </h1>
        </div>

        <p className="text-slate-300 mb-6 leading-relaxed">
          歡迎來到 <span className="font-semibold text-indigo-300">starter-kit</span> 分支。
          這是一個從零開始學 RAG 的教學專案，會帶你走過三個階段：
        </p>

        <ol className="space-y-3 text-slate-200">
          <li className="flex gap-3">
            <span className="text-indigo-400 font-bold">1.</span>
            <div>
              <span className="font-semibold">Stage 1：普通 RAG</span>
              <span className="text-slate-400 ml-2">— 現在你看到的這個畫面就會被你親手擴充成 RAG UI。</span>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-indigo-400 font-bold">2.</span>
            <div>
              <span className="font-semibold">Stage 2：LLM Wiki</span>
              <span className="text-slate-400 ml-2">— 在 <code className="text-amber-300">wiki-project/</code> 裡跟 Antigravity + Gemini CLI 共建。</span>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-indigo-400 font-bold">3.</span>
            <div>
              <span className="font-semibold">Stage 3：Semantic GraphRAG</span>
              <span className="text-slate-400 ml-2">— <code className="text-amber-300">git checkout feature/semantic-graphrag</code> 看完成版。</span>
            </div>
          </li>
        </ol>

        <div className="mt-8 p-4 bg-slate-950 border border-slate-700 rounded-lg">
          <p className="text-sm text-slate-400">
            👉 從根目錄的 <code className="text-amber-300">walkthrough.md</code> 開始。
          </p>
        </div>
      </div>
    </main>
  );
}
