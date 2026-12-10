"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, BrainCircuit, Check, ChevronDown, FileImage, Menu, Plus, Search, Sparkles, Trash2, X, Paperclip, GitCompareArrows, Globe2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Comparison = { requestedModel: string; model?: string; reply?: string; ok: boolean; error?: string };
type Source = { title: string; url: string };
type Message = { role: "user" | "assistant"; content: string; image?: string; sources?: Source[]; comparison?: Comparison[] };
type Chat = { id: string; title: string; messages: Message[]; updatedAt: number };
const DEFAULT_MODEL = "meta-llama/llama-3.3-70b-instruct:free";
const prompts = ["Explain a difficult topic simply", "Help me debug some code", "Build me a learning roadmap", "Compare two ideas objectively"];

async function readApiResponse(response: Response): Promise<any> {
  const body = await response.text();
  try { return body ? JSON.parse(body) : {}; }
  catch {
    const preview = body.replace(/\\s+/g, " ").slice(0, 180);
    throw new Error(`Server returned a non-JSON response (HTTP ${response.status}): ${preview || "empty response"}`);
  }
}

export default function Home() {
  const [historyReady, setHistoryReady] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState("");
  const [models, setModels] = useState<{id:string;name:string}[]>([]);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [competitionModels, setCompetitionModels] = useState<string[]>([]);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [menu, setMenu] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const active = chats.find(c => c.id === activeId);
  const messages = active?.messages ?? [];

  useEffect(() => {
    try {
      const loaded: Chat[] = JSON.parse(localStorage.getItem("nova-ai-chats") || "[]");
      if (Array.isArray(loaded) && loaded.length) { setChats(loaded); setActiveId(loaded[0].id); }
      else { const first = { id: crypto.randomUUID(), title: "New conversation", messages: [], updatedAt: Date.now() }; setChats([first]); setActiveId(first.id); }
    } catch { const first = { id: crypto.randomUUID(), title: "New conversation", messages: [], updatedAt: Date.now() }; setChats([first]); setActiveId(first.id); }
    setHistoryReady(true);
  }, []);

  useEffect(() => {
    if (historyReady) {
      try { localStorage.setItem("nova-ai-chats", JSON.stringify(chats)); }
      catch { setError("Browser storage is full. Delete some old conversations to continue."); }
    }
  }, [chats, historyReady]);

  useEffect(() => {
    fetch("/api/models").then(r => r.json()).then(d => {
      setConfigured(d.configured);
      if (d.models?.length) {
        setModels(d.models);
        const primary = d.models.some((m: any) => m.id === model) ? model : d.models[0].id;
        setModel(primary);
        setCompetitionModels((current: string[]) => {
          const valid = current.filter(id => d.models.some((m: any) => m.id === id));
          return valid.length >= 2 ? valid : d.models.slice(0, Math.min(3, d.models.length)).map((m: any) => m.id);
        });
      }
    }).catch(() => setConfigured(false));
  }, []);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, busy]);

  function newChat() {
    const chat = { id: crypto.randomUUID(), title: "New conversation", messages: [], updatedAt: Date.now() };
    setChats(prev => [chat, ...prev]); setActiveId(chat.id); setInput(""); setError(""); setMobile(false);
  }

  async function saveMessages(next: Message[]) {
    const current = chats.find(c => c.id === activeId);
    const title = current?.messages.length ? current.title : (next[0]?.content.slice(0, 38) || "New conversation");
    const updatedAt = Date.now();
    setChats(prev => prev.map(c => c.id === activeId ? { ...c, title, messages: next, updatedAt } : c));
  }

  async function send(text = input) {
    if ((!text.trim() && !file) || busy) return;
    setError(""); setBusy(true);
    try {
      let image: string | undefined;
      if (file) {
        if (!file.type.startsWith("image/")) throw new Error("Only image uploads are enabled in this version.");
        image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file);
        });
      }
      const userMessage: Message = { role: "user", content: text.trim() || (image ? "Analyze this image." : ""), image };
      const next = [...messages, userMessage];
      setInput(""); setFile(null);
      if (image) {
        setAnalyzing(true);
        const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl: image, prompt: text.trim() || "Describe and analyze this image in detail." }) });
        const data = await readApiResponse(response);
        if (!response.ok) throw new Error(data.error || "Image analysis failed");
        await saveMessages([...next, { role: "assistant", content: data.analysis }]);
      } else if (compareEnabled) {
        if (competitionModels.length < 2) throw new Error("Select at least two chatbots for Competition.");
        const response = await fetch("/api/compare", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            models: competitionModels, prompt: text.trim(),
            messages: next.map(m => ({ role: m.role, content: m.content })),
            webSearch,
          }),
        });
        const data = await readApiResponse(response);
        if (!response.ok) throw new Error(data.error || "Comparison failed");
        const results: Comparison[] = data.results ?? [];
        await saveMessages([...next, { role: "assistant", content: "Two-model comparison", comparison: results }]);
      } else {
        const response = await fetch("/api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: next.map(m => ({ role: m.role, content: m.content })), webSearch }),
        });
        const data = await readApiResponse(response);
        if (!response.ok) throw new Error(data.error || "Chat request failed");
        await saveMessages([...next, { role: "assistant", content: data.reply, sources: data.sources ?? [] }]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); setAnalyzing(false); }
  }

  async function deleteChat(id: string) {
    const remaining = chats.filter(c => c.id !== id);
    if (!remaining.length) {
      const fresh = { id: crypto.randomUUID(), title: "New conversation", messages: [], updatedAt: Date.now() };
      setChats([fresh]); setActiveId(fresh.id);
    } else {
      setChats(remaining);
      if (activeId === id) setActiveId(remaining[0].id);
    }
  }

  return <main className="shell">
    <aside className={"sidebar " + (mobile ? "open" : "")}>
      <div className="brand"><div className="brand-icon"><BrainCircuit size={21}/></div><span>NOVA AI</span><button className="mobile-close" onClick={() => setMobile(false)}><X size={18}/></button></div>
      <button className="new-chat" onClick={newChat}><Plus size={17}/> New chat</button>
      <div className="section-label">RECENT CHATS</div>
      <div className="history">{chats.map(c => <div className={"history-row " + (c.id === activeId ? "active" : "")} key={c.id}>
        <button className="history-title" onClick={() => {setActiveId(c.id);setMobile(false);}}><span className="history-dot"/>{c.title}</button>
        <button className="delete" aria-label="Delete chat" onClick={() => deleteChat(c.id)}><Trash2 size={14}/></button>
      </div>)}</div>
      <div className="side-bottom"><div className="workspace-card"><Sparkles size={17}/><div><b>NOVA AI</b><small>Saved on this device</small></div></div>
        
      </div>
    </aside>
    {mobile && <button className="scrim" onClick={() => setMobile(false)} aria-label="Close sidebar"/>}
    <section className="main">
      <header className="topbar"><div className="top-left"><button className="menu-btn" onClick={() => setMobile(true)}><Menu size={19}/></button><span>NOVA AI</span></div><div className="top-right"><span className={"provider " + (configured ? "connected" : "")}><b/> {configured ? "Provider connected" : "Setup required"}</span></div></header>
      <section className="conversation">
        {messages.length === 0 ? <div className="welcome"><div className="hero-icon"><BrainCircuit size={31}/><span/></div><h1>Think it through<br/><em>with NOVA</em></h1><p>A focused space to make decisions, understand ideas, and turn plans into action.</p><div className="prompt-grid">{prompts.map((p,i) => <button key={p} onClick={() => send(p)}><span>{["✳","⌘","↗","◈"][i]}</span>{p}<ArrowUp size={14}/></button>)}</div></div> : <div className="messages">{messages.map((m,i) => <article className={"message " + m.role} key={i}>
          <div className="avatar">{m.role === "assistant" ? <BrainCircuit size={17}/> : "Y"}</div><div className="message-content"><div className="message-label">{m.role === "assistant" ? "NOVA AI" : "YOU"}{m.role === "assistant" && <small>{m.comparison ? "COMPETITION" : model.split("/").pop()}</small>}</div>
          {m.image && <img className="uploaded-image" src={m.image} alt="Uploaded image"/>}
          {m.comparison ? <div className="competition-track" aria-label="Chatbot competition answers">{m.comparison.map(result => <section className="comparison-card" key={result.requestedModel}><div className="comparison-heading"><b>{models.find(item => item.id === result.requestedModel)?.name ?? result.requestedModel.split("/").pop()}</b><span>{result.ok ? "Response" : "Unavailable"}</span></div>{result.ok ? <div className="markdown competition-answer"><ReactMarkdown remarkPlugins={[remarkGfm]}>{result.reply ?? ""}</ReactMarkdown></div> : <p className="comparison-error">{result.error}</p>}</section>)}</div> : <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>}
          {m.sources?.length ? <div className="source-list"><b>Sources</b>{m.sources.map(source => <a href={source.url} target="_blank" rel="noreferrer" key={source.url}>{source.title}</a>)}</div> : null}
        </div></article>)}</div>}
        {busy && <article className="message assistant"><div className="avatar"><BrainCircuit size={17}/></div><div className="message-content"><div className="message-label">NOVA AI</div><div className="thinking"><span/><span/><span/>{analyzing ? "Analyzing image…" : compareEnabled ? "Running the chatbot competition…" : webSearch ? "Searching the web and thinking…" : "Thinking…"}</div></div></article>}
        {error && <div className="error"><span>{error}</span><button onClick={() => setError("")}><X size={15}/></button></div>}
        <div ref={bottom}/>
      </section>
      <footer className="composer-area"><div className="composer">
        <div className="composer-head"><div className="model-wrap"><button className="model-button" onClick={() => setMenu(!menu)}><span>✳</span>{models.find(m => m.id === model)?.name ?? model.split("/").pop()}<ChevronDown size={14}/></button>{menu && <div className="model-menu">{(models.length ? models : [{id:DEFAULT_MODEL,name:"Llama 3.3 70B (Free)"}]).map(m => <button key={m.id} onClick={() => {setModel(m.id);setMenu(false);}}>{m.name}{model === m.id && <Check size={14}/>}</button>)}</div>}</div><small>AI can make mistakes. Verify important information.</small></div>
        <div className="feature-toggles">
          <button className={"feature-toggle " + (compareEnabled ? "enabled" : "")} onClick={() => {setCompareEnabled(v => !v);setWebSearch(false);}} aria-pressed={compareEnabled}><GitCompareArrows size={14}/> Competition <span>{compareEnabled ? "ON" : "OFF"}</span></button>
          <button className={"feature-toggle " + (webSearch ? "enabled" : "")} onClick={() => {setWebSearch(v => !v);setCompareEnabled(false);}} aria-pressed={webSearch}><Globe2 size={14}/> Web search <span>{webSearch ? "ON" : "OFF"}</span></button>
        </div>
        {compareEnabled && <div className="competition-select"><div className="competition-select-head"><b>Select chatbots</b><small>{competitionModels.length} selected · choose 2 or more</small></div><div className="competition-options">{models.map(m => <label className="competition-option" key={m.id}><input type="checkbox" checked={competitionModels.includes(m.id)} onChange={e => setCompetitionModels(current => e.target.checked ? [...current, m.id] : current.filter(id => id !== m.id))}/><span>{m.name}</span></label>)}</div><small className="competition-hint">Every selected chatbot receives the same question at the same time. Scroll sideways to compare their answers.</small></div>}
        {webSearch && <div className="search-note"><Search size={13}/> Web search can add provider search charges. It stays OFF unless you enable it.</div>}
        {file && <div className="file-chip"><FileImage size={15}/>{file.name}<button onClick={() => setFile(null)}><X size={14}/></button></div>}
        <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => {if (e.key === "Enter" && !e.shiftKey) {e.preventDefault();send();}}} placeholder="Message NOVA AI…" rows={2}/>
        <div className="composer-foot"><div className="attach-area"><button onClick={() => fileInput.current?.click()}><Paperclip size={16}/> Attach</button><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => setFile(e.target.files?.[0] ?? null)}/><small>Images · PNG, JPG, WEBP</small></div><button className="send" disabled={busy || (!input.trim() && !file)} onClick={() => send()}>{busy ? "…" : <ArrowUp size={18}/>}</button></div>
      </div><div className="mobile-disclaimer">NOVA AI may produce inaccurate information.</div></footer>
    </section>
  </main>;
}
