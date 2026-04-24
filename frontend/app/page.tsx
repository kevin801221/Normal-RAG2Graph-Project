'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Send,
  RefreshCw,
  FileText,
  MessageSquare,
  Database,
  Trash2,
  Search,
  Loader2,
  CheckCircle2,
  File,
  ChevronRight,
  Network
} from 'lucide-react';
import dynamic from 'next/dynamic';

const GraphView = dynamic(() => import('./components/GraphView'), { ssr: false });

// --- Types ---
type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  references?: string[];
};

type Document = {
  id: string;
  name: string;
  time: string;
  status: 'Indexed' | 'Processing' | 'Failed';
};

type RetrievedChunk = {
  id: string;
  source: string;
  score: number;
  text_snippet: string;
};

type UploadState = 'idle' | 'parsing' | 'chunking' | 'vectorizing' | 'completed';

const API_BASE_URL = 'http://127.0.0.1:8000/api/v1';

export default function SmartRAG() {
  const [activeTab, setActiveTab] = useState<'chat' | 'documents'>('chat');
  const [messages, setMessages] = useState<Message[]>([
    { id: 'm1', role: 'assistant', content: 'Hello! I am your Smart RAG assistant. I can answer questions based on the documents you have uploaded. What would you like to know?' }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [retrievedChunks, setRetrievedChunks] = useState<RetrievedChunk[]>([]);
  const [rightPanelMode, setRightPanelMode] = useState<'vector' | 'hybrid'>('vector');
  const [highlightedNodes, setHighlightedNodes] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState<any>(null);
  const [nodeGrounding, setNodeGrounding] = useState<any[]>([]);
  const [isLoadingGrounding, setIsLoadingGrounding] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 把 answer 文字依 references 陣列切成「純文字 / 可點實體 span」交錯清單
  const renderAnswerWithReferences = (content: string, references?: string[]) => {
    if (!references || references.length === 0) return content;
    const sorted = [...references].sort((a, b) => b.length - a.length);
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(${sorted.map(escape).join('|')})`, 'gi');
    const parts = content.split(pattern);
    return parts.map((part, idx) => {
      const matched = sorted.find((name) => name.toLowerCase() === part.toLowerCase());
      if (matched) {
        return (
          <span
            key={idx}
            className="bg-indigo-500/20 text-indigo-200 px-1 py-0.5 rounded cursor-pointer hover:bg-indigo-500/40 transition-colors underline decoration-dotted underline-offset-2"
            onClick={() => handleReferenceClick(matched)}
            title={`點擊在 Graph 高亮：${matched}`}
          >
            {part}
          </span>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  // 點擊 chat 中的實體 → 在 Graph 聚焦該節點 + 抓 grounding
  const handleReferenceClick = async (entityName: string) => {
    await handleNodeClick({ id: entityName, name: entityName, type: 'Unknown' });
  };

  // Handle node click from GraphView
  const handleNodeClick = async (node: any) => {
    setSelectedNode(node);
    setActiveTab('documents'); // Switch to documents tab area to show grounding
    setIsLoadingGrounding(true);
    try {
      const res = await fetch(`${API_BASE_URL}/graph/node/${node.id}/chunks`);
      const data = await res.json();
      setNodeGrounding(data.chunks || []);
    } catch (err) {
      console.error("Failed to fetch grounding", err);
    } finally {
      setIsLoadingGrounding(false);
    }
  };

  const handleResetGraph = async () => {
    if (!confirm("Are you sure you want to clear the entire knowledge base? This will delete all documents and the graph.")) return;
    
    try {
      const res = await fetch(`${API_BASE_URL}/graph/reset`, { method: 'POST' });
      if (res.ok) {
        setDocuments([]);
        setRetrievedChunks([]);
        setHighlightedNodes([]);
        setSelectedNode(null);
        alert("Knowledge base reset successfully.");
        // Force refresh graph by window reload or state change if needed
        window.location.reload();
      }
    } catch (err) {
      console.error(err);
      alert("Failed to reset graph.");
    }
  };

  const handleChatAboutConcept = (concept: string) => {
    setInput(`Tell me more about ${concept}`);
    setActiveTab('chat');
    setSelectedNode(null);
  };

  // Fetch documents on load
  const fetchDocuments = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/documents`);
      const data = await res.json();
      if (data.documents) {
        const docs = data.documents.map((d: any) => ({
          id: d.doc_id,
          name: d.file_name,
          time: 'Indexed',
          status: 'Indexed'
        }));
        setDocuments(docs);
      }
    } catch (error) {
      console.error("Failed to fetch documents", error);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const queryText = input;
    const newUserMsg: Message = { id: Date.now().toString(), role: 'user', content: queryText };
    setMessages(prev => [...prev, newUserMsg]);
    setInput('');
    setIsTyping(true);
    setRetrievedChunks([]); // Clear previous chunks
    
    try {
      const res = await fetch(`${API_BASE_URL}/chat/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryText, mode: rightPanelMode })
      });
      const data = await res.json();
      
      setRetrievedChunks(data.retrieved_context || []);
      setHighlightedNodes(data.highlighted_node_ids || []);

      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.answer,
        references: data.referenced_node_ids || [],
      }]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { 
        id: (Date.now() + 1).toString(), 
        role: 'assistant', 
        content: 'Sorry, I encountered an error while processing your request.' 
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleUploadClick = () => {
    if (uploadState !== 'idle') return;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setUploadState('parsing');
    const formData = new FormData();
    formData.append('file', file);
    
    try {
      const res = await fetch(`${API_BASE_URL}/documents/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      const jobId = data.job_id;
      
      // Polling the status
      const pollId = setInterval(async () => {
        try {
          const statusRes = await fetch(`${API_BASE_URL}/documents/status/${jobId}`);
          const statusData = await statusRes.json();
          
          if (statusData.status === 'completed') {
            clearInterval(pollId);
            setUploadState('completed');
            fetchDocuments();
            setTimeout(() => {
              setUploadState('idle');
              if (fileInputRef.current) fileInputRef.current.value = '';
            }, 2000);
          } else if (statusData.status === 'failed') {
            clearInterval(pollId);
            setUploadState('idle');
            alert(`Upload failed: ${statusData.error}`);
            if (fileInputRef.current) fileInputRef.current.value = '';
          } else {
            // cycle parsing states for visual effect while processing
            setUploadState((prev) => 
               prev === 'parsing' ? 'chunking' : 
               prev === 'chunking' ? 'vectorizing' : 'parsing'
            );
          }
        } catch (err) {
          clearInterval(pollId);
          setUploadState('idle');
        }
      }, 1000);

    } catch (err) {
      console.error(err);
      setUploadState('idle');
      alert('Network error while uploading');
    }
  };

  const handleDeleteDoc = async (id: string) => {
    try {
      await fetch(`${API_BASE_URL}/documents/${id}`, { method: 'DELETE' });
      setDocuments(prev => prev.filter(doc => doc.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const truncateText = (text: string, maxLength: number) => {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength) + '...';
  };

  return (
    <div className="flex h-screen w-full bg-slate-950 text-slate-50 font-sans overflow-hidden selection:bg-indigo-500/30">
      
      {/* File Input */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileChange} 
        className="hidden" 
        accept=".pdf,.txt,.docx"
      />

      {/* LEFT PANEL: Fixed 450px */}
      <div className="w-[450px] flex-shrink-0 flex flex-col border-r border-slate-700/50 bg-slate-900/50 backdrop-blur-xl z-10">
        
        {/* Header */}
        <div className="p-6 border-b border-slate-700/50">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent tracking-tight">
            Smart RAG
          </h1>
          <p className="text-slate-400 text-sm mt-1 font-medium tracking-wide flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-400" />
            Document Q&A Engine
          </p>
        </div>

        {/* Tabs */}
        <div className="flex px-6 pt-4 border-b border-slate-700/50 gap-6">
          <button
            onClick={() => setActiveTab('chat')}
            className={`pb-3 text-sm font-medium transition-colors relative ${
              activeTab === 'chat' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              Chat
            </div>
            {activeTab === 'chat' && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-500 rounded-t-full shadow-[0_0_8px_rgba(99,102,241,0.8)]" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('documents')}
            className={`pb-3 text-sm font-medium transition-colors relative ${
              activeTab === 'documents' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Documents
              <span className="bg-slate-800 text-xs py-0.5 px-2 rounded-full text-slate-300 border border-slate-700">
                {documents.length}
              </span>
            </div>
            {activeTab === 'documents' && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-500 rounded-t-full shadow-[0_0_8px_rgba(99,102,241,0.8)]" />
            )}
          </button>
        </div>

        {/* Tab Content Area */}
        <div className="flex-1 overflow-hidden relative">
          
          {/* --- CHAT TAB --- */}
          {activeTab === 'chat' && (
            <div className="absolute inset-0 flex flex-col">
              {/* Messages Area */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-slate-700 [&::-webkit-scrollbar-thumb]:rounded-full">
                {messages.map((msg) => (
                  <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] p-4 leading-relaxed shadow-lg ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white rounded-2xl rounded-tr-sm'
                          : 'bg-slate-800/80 backdrop-blur-sm border border-slate-700/50 text-slate-200 rounded-2xl rounded-tl-sm'
                      }`}
                    >
                      {msg.role === 'assistant'
                        ? <div className="whitespace-pre-wrap">{renderAnswerWithReferences(msg.content, msg.references)}</div>
                        : msg.content}
                    </div>
                  </div>
                ))}
                
                {/* Typing Indicator */}
                {isTyping && (
                  <div className="flex justify-start">
                    <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/50 p-4 rounded-2xl rounded-tl-sm flex items-center gap-1.5 shadow-lg">
                      <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input Area */}
              <div className="p-4 border-t border-slate-700/50 bg-slate-900/80 backdrop-blur-md">
                <form onSubmit={handleSendMessage} className="relative flex items-center">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a question about your documents..."
                    className="w-full bg-slate-950 border border-slate-700/50 rounded-full py-3.5 pl-5 pr-14 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all shadow-inner placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || isTyping}
                    className="absolute right-2 p-2 bg-indigo-500 hover:bg-indigo-400 text-white rounded-full transition-colors disabled:opacity-50 disabled:hover:bg-indigo-500"
                  >
                    <Send className="w-4 h-4 ml-0.5" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* --- DOCUMENTS TAB / GROUNDING SIDEBAR --- */}
          {activeTab === 'documents' && (
            <div className="absolute inset-0 flex flex-col overflow-hidden bg-slate-900/30">
              {selectedNode ? (
                /* Grounding Sidebar View */
                <div className="flex-1 flex flex-col animate-in slide-in-from-left duration-300">
                  <div className="p-6 border-b border-slate-700/50 bg-slate-800/40">
                    <button 
                      onClick={() => setSelectedNode(null)}
                      className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 mb-4 transition-colors"
                    >
                      <ChevronRight className="w-3 h-3 rotate-180" />
                      Back to Documents
                    </button>
                    <div className="flex items-start justify-between">
                      <div>
                        <h2 className="text-2xl font-bold text-slate-100">{selectedNode.name}</h2>
                        <span className="inline-block mt-2 px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-medium uppercase tracking-wider">
                          {selectedNode.type || 'Entity'}
                        </span>
                      </div>
                      <button 
                        onClick={() => handleChatAboutConcept(selectedNode.name)}
                        className="p-2.5 bg-indigo-500 hover:bg-indigo-400 text-white rounded-xl transition-all shadow-lg shadow-indigo-500/20"
                        title="Chat about this"
                      >
                        <MessageSquare className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 space-y-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-slate-700 [&::-webkit-scrollbar-thumb]:rounded-full">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Supporting Chunks</h3>
                    
                    {isLoadingGrounding ? (
                      <div className="flex flex-col items-center justify-center py-10 gap-3 text-slate-500">
                        <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                        <span className="text-xs">Fetching evidence...</span>
                      </div>
                    ) : nodeGrounding.length > 0 ? (
                      nodeGrounding.map((chunk, idx) => (
                        <div key={idx} className="p-4 rounded-xl bg-slate-800/50 border border-slate-700/50 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                              <File className="w-3 h-3" />
                              {chunk.source}
                            </span>
                            <div className="w-20 h-1 bg-slate-950 rounded-full overflow-hidden">
                              <div className="h-full bg-indigo-500 w-[75%]" /> {/* Mock salience for UI */}
                            </div>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300 italic">
                            &quot;{chunk.text_snippet}&quot;
                          </p>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-10 text-slate-600 text-xs italic">
                        No direct evidence chunks found for this entity.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Normal Documents View */
                <div className="flex-1 overflow-y-auto p-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-slate-700 [&::-webkit-scrollbar-thumb]:rounded-full">
                  {/* Upload Button */}
                  <button 
                    onClick={handleUploadClick}
                    disabled={uploadState !== 'idle'}
                    className="w-full group relative overflow-hidden rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 p-[1px] transition-all hover:shadow-[0_0_20px_rgba(99,102,241,0.3)] disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center justify-center gap-3 bg-slate-900/40 backdrop-blur-sm py-4 rounded-xl group-hover:bg-slate-900/20 transition-colors">
                      <Upload className="w-5 h-5 text-white" />
                      <span className="font-medium text-white tracking-wide">Upload New Document</span>
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]" />
                  </button>
                  <p className="text-center text-xs text-slate-500 mt-3 mb-8">Supported formats: .pdf, .docx, .txt</p>

                  {/* Processing State Card */}
                  {uploadState !== 'idle' && (
                    <div className="mb-8 bg-slate-800/60 border border-indigo-500/30 rounded-xl p-5 shadow-[0_0_15px_rgba(99,102,241,0.1)] backdrop-blur-md">
                      <div className="flex items-center gap-4 mb-4">
                        {uploadState === 'completed' ? (
                          <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                        ) : (
                          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
                        )}
                        <div>
                          <h3 className="text-sm font-medium text-slate-200">Processing Document</h3>
                          <p className="text-xs text-slate-400">Extracting and indexing contents...</p>
                        </div>
                      </div>
                      
                      {/* Progress Steps */}
                      <div className="space-y-3 pl-2">
                        {[
                          { id: 'parsing', label: 'Parsing text content' },
                          { id: 'chunking', label: 'Chunking document' },
                          { id: 'vectorizing', label: 'Generating embeddings' }
                        ].map((step) => {
                          const states = ['idle', 'parsing', 'chunking', 'vectorizing', 'completed'];
                          const currentIndex = states.indexOf(uploadState);
                          const stepIndex = states.indexOf(step.id);
                          
                          let statusColor = 'text-slate-600';
                          let icon = <div className="w-1.5 h-1.5 rounded-full bg-slate-600" />;
                          
                          if (currentIndex > stepIndex) {
                            statusColor = 'text-emerald-400';
                            icon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
                          } else if (currentIndex === stepIndex) {
                            statusColor = 'text-indigo-400';
                            icon = <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />;
                          }

                          return (
                            <div key={step.id} className={`flex items-center gap-3 text-xs ${statusColor} transition-colors duration-300`}>
                              <div className="w-4 flex justify-center">{icon}</div>
                              <span>{step.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Document List */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">Indexed Documents</h3>
                    {documents.map((doc) => (
                      <div 
                        key={doc.id} 
                        className="group flex items-center justify-between p-4 rounded-xl bg-slate-800/40 border border-slate-700/50 hover:bg-slate-800/80 hover:border-slate-600 transition-all cursor-default"
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="p-2 bg-slate-900 rounded-lg text-indigo-400 group-hover:text-indigo-300 group-hover:scale-110 transition-all">
                            <File className="w-4 h-4" />
                          </div>
                          <div className="overflow-hidden">
                            <h4 className="text-sm font-medium text-slate-200 truncate">{doc.name}</h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] text-slate-500">{doc.time}</span>
                              <span className="w-1 h-1 rounded-full bg-slate-700" />
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                {doc.status}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button 
                          onClick={() => handleDeleteDoc(doc.id)}
                          className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-400/10 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                          title="Delete document"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    
                    {documents.length === 0 && (
                      <div className="text-center py-10 text-slate-500 text-sm border border-dashed border-slate-700/50 rounded-xl">
                        No documents indexed yet.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT PANEL: Retrieved Context */}
      <div className="flex-1 flex flex-col bg-slate-950 relative overflow-hidden">
        
        {/* Subtle background decoration */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-indigo-500/5 blur-[120px] rounded-full pointer-events-none" />

        <div className="p-6 border-b border-slate-800/50 bg-slate-950/80 backdrop-blur-md z-10 flex items-center justify-between">
          <div className="flex gap-4 items-center">
            <button 
              onClick={() => setRightPanelMode('vector')} 
              className={`text-lg font-medium flex items-center gap-2 transition-colors ${rightPanelMode === 'vector' ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'}`}
            >
              <Search className="w-5 h-5" />
              Retrieved Context
            </button>
            <div className="w-px h-6 bg-slate-800"></div>
            <button 
              onClick={() => setRightPanelMode('hybrid')} 
              className={`text-lg font-medium flex items-center gap-2 transition-colors ${rightPanelMode === 'hybrid' ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'}`}
            >
              <Network className="w-5 h-5" />
              Knowledge Graph
            </button>
          </div>
          {rightPanelMode === 'vector' && retrievedChunks.length > 0 && (
            <span className="text-xs font-medium text-slate-400 bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
              Top {retrievedChunks.length} chunks
            </span>
          )}
          {rightPanelMode === 'hybrid' && highlightedNodes.length > 0 && (
            <span className="text-xs font-medium text-yellow-400 bg-slate-900 px-3 py-1 rounded-full border border-slate-800 shadow-[0_0_10px_rgba(250,204,21,0.2)]">
              {highlightedNodes.length} linked nodes
            </span>
          )}
          {rightPanelMode === 'hybrid' && (
            <button 
              onClick={handleResetGraph}
              className="ml-4 p-2 text-slate-500 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all flex items-center gap-2 text-xs font-medium"
              title="Clear all data"
            >
              <Trash2 className="w-4 h-4" />
              Reset Graph
            </button>
          )}
        </div>

        {rightPanelMode === 'vector' ? (
          <div className="flex-1 overflow-y-auto p-8 z-10 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:bg-slate-800 [&::-webkit-scrollbar-thumb]:rounded-full">
            
            {/* Empty State */}
            {retrievedChunks.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 animate-in fade-in duration-700">
              <div className="w-20 h-20 mb-6 rounded-2xl bg-slate-900/50 border border-slate-800 flex items-center justify-center shadow-inner">
                <FileText className="w-8 h-8 text-slate-600" />
              </div>
              <p className="text-lg font-medium text-slate-400">Ask a question to see retrieved chunks here</p>
              <p className="text-sm mt-2 max-w-md text-center text-slate-600">
                The system will perform a vector search across your indexed documents and display the most relevant text snippets used to generate the answer.
              </p>
            </div>
          ) : (
            /* Retrieved Chunks List */
            <div className="max-w-4xl mx-auto space-y-6 pb-10">
              {retrievedChunks.map((chunk, idx) => (
                <div 
                  key={chunk.id} 
                  className="group relative bg-slate-800/40 backdrop-blur-md border border-slate-700/50 rounded-2xl p-6 hover:border-indigo-500/40 hover:shadow-[0_0_30px_rgba(99,102,241,0.1)] transition-all duration-500 animate-in slide-in-from-bottom-4 fade-in"
                  style={{ animationFillMode: 'both', animationDelay: `${idx * 100}ms` }}
                >
                  {/* Shimmer border effect on hover */}
                  <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-indigo-500/0 via-indigo-500/10 to-purple-500/0 opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none" />
                  
                  <div className="relative z-10">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 bg-slate-900 rounded text-indigo-400 border border-slate-700/50">
                          <FileText className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-sm font-medium text-slate-300">{chunk.source}</span>
                      </div>
                      
                      {/* Relevance Score */}
                      <div className="flex flex-col items-end gap-1.5 w-32">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-300">
                          <span>Score: {(chunk.score * 100).toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                          <div 
                            className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full"
                            style={{ width: `${chunk.score * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    
                    <div className="relative">
                      <ChevronRight className="absolute -left-5 top-1 w-3 h-3 text-slate-600" />
                      <p className="text-slate-300 text-sm leading-relaxed font-light tracking-wide">
                        &quot;{truncateText(chunk.text_snippet, 200)}&quot;
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        ) : (
          <div className="flex-1 w-full h-full z-10">
            <GraphView
              highlightedNodes={highlightedNodes}
              onNodeClick={handleNodeClick}
              focusedNodeId={selectedNode?.id}
            />
          </div>
        )}
      </div>
      
    </div>
  );
}
