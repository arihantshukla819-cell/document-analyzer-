import React, { useState, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import "./App.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const ACTIONS = [
  { id: "summary", label: "Summary", hint: "The short version" },
  { id: "extraction", label: "Extraction", hint: "Facts, dates, entities" },
  { id: "rewrite", label: "Rewrite", hint: "Clearer, tighter" },
  { id: "explanation", label: "Explain", hint: "Plain-language walkthrough" },
];

export default function App() {
  const [action, setAction] = useState("summary");
  const [file, setFile] = useState(null);
  const [pastedText, setPastedText] = useState("");
  const [mode, setMode] = useState("upload"); // "upload" | "paste"
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState("idle"); // idle | streaming | done | error
  const [errorMsg, setErrorMsg] = useState("");
  const dropRef = useRef(null);

  const wordCount = pastedText.trim() ? pastedText.trim().split(/\s+/).length : 0;

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    dropRef.current?.classList.remove("dragging");
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setFile(f);
      setMode("upload");
    }
  }, []);

  const handleAnalyze = async () => {
    if (status === "streaming") return;
    setOutput("");
    setErrorMsg("");
    setStatus("streaming");

    try {
      const form = new FormData();
      form.append("action", action);
      if (mode === "upload" && file) {
        form.append("file", file);
      } else if (mode === "paste" && pastedText.trim()) {
        form.append("text", pastedText);
      } else {
        setErrorMsg("Add a document first — upload a file or paste some text.");
        setStatus("error");
        return;
      }

      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: "POST",
        body: form,
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split("\n\n");
        buffer = parts.pop(); // keep incomplete chunk for next read

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          try {
            const payload = JSON.parse(jsonStr);
            if (payload.delta) {
              setOutput((prev) => prev + payload.delta);
            } else if (payload.error) {
              setErrorMsg(payload.error);
              setStatus("error");
            } else if (payload.done) {
              setStatus("done");
            }
          } catch {
            // ignore malformed keep-alive fragments
          }
        }
      }
      setStatus((s) => (s === "streaming" ? "done" : s));
    } catch (err) {
      setErrorMsg(err.message || "Something went wrong.");
      setStatus("error");
    }
  };

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>Marginal</h1>
            <p className="tagline">Read between every line.</p>
          </div>
        </div>
        <a
          className="repo-link"
          href="https://github.com/"
          target="_blank"
          rel="noreferrer"
        >
          Source
        </a>
      </header>

      <main className="workspace">
        <section className="pane pane-input">
          <div className="pane-header">
            <span className="pane-eyebrow">01 — The document</span>
          </div>

          <div className="input-toggle" role="tablist" aria-label="Document input mode">
            <button
              role="tab"
              aria-selected={mode === "upload"}
              className={mode === "upload" ? "active" : ""}
              onClick={() => setMode("upload")}
            >
              Upload file
            </button>
            <button
              role="tab"
              aria-selected={mode === "paste"}
              className={mode === "paste" ? "active" : ""}
              onClick={() => setMode("paste")}
            >
              Paste text
            </button>
          </div>

          {mode === "upload" ? (
            <div
              ref={dropRef}
              className="dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                dropRef.current?.classList.add("dragging");
              }}
              onDragLeave={() => dropRef.current?.classList.remove("dragging")}
              onDrop={handleDrop}
            >
              <input
                id="file-input"
                type="file"
                accept=".pdf,.txt,.doc,.docx"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <label htmlFor="file-input">
                {file ? (
                  <span className="file-chip">
                    <strong>{file.name}</strong>
                    <span className="mono">{(file.size / 1024).toFixed(0)} KB</span>
                  </span>
                ) : (
                  <>
                    <span className="drop-title">Drop a PDF, DOCX, or TXT here</span>
                    <span className="drop-sub">or click to browse</span>
                  </>
                )}
              </label>
            </div>
          ) : (
            <div className="paste-wrap">
              <textarea
                placeholder="Paste your document text here…"
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
              />
              <span className="mono word-count">{wordCount} words</span>
            </div>
          )}

          <div className="pane-header" style={{ marginTop: "1.75rem" }}>
            <span className="pane-eyebrow">02 — What should it do</span>
          </div>
          <div className="action-tabs">
            {ACTIONS.map((a) => (
              <button
                key={a.id}
                className={`action-tab ${action === a.id ? "active" : ""}`}
                onClick={() => setAction(a.id)}
              >
                <span className="action-label">{a.label}</span>
                <span className="action-hint">{a.hint}</span>
              </button>
            ))}
          </div>

          <button
            className="analyze-btn"
            onClick={handleAnalyze}
            disabled={status === "streaming"}
          >
            {status === "streaming" ? "Reading…" : "Analyze document"}
          </button>
        </section>

        <section className="pane pane-output">
          <div className="pane-header">
            <span className="pane-eyebrow">03 — The reading</span>
            {status === "streaming" && <span className="live-dot" aria-hidden="true" />}
          </div>

          <div className={`output-sheet ${status}`}>
            {status === "idle" && !output && (
              <p className="placeholder">
                Your analysis will appear here, highlighted line by line as it's written.
              </p>
            )}
            {status === "error" && <p className="error-text">{errorMsg}</p>}
            {output && (
              <div className="markdown-body">
                <ReactMarkdown>{output}</ReactMarkdown>
                {status === "streaming" && <span className="cursor-highlight" />}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="foot">
        <span className="mono">No document text is stored — this session only.</span>
      </footer>
    </div>
  );
}
