import React, { useEffect, useState } from 'react';
import Navbar from '../components/layout/Navbar';
import { dt, formatChatHtml, rawFetch } from '../lib/api';

export default function Team() {
  const [pw, setPw] = useState('');
  const [tok, setTok] = useState(() => {
    try {
      return localStorage.getItem('bb_team_tok') || '';
    } catch {
      return '';
    }
  });
  const [err, setErr] = useState('');
  const [dash, setDash] = useState(null);
  const [sel, setSel] = useState(null);
  const [reply, setReply] = useState('');

  async function load(t = tok) {
    if (!t) return;
    try {
      const [chats, overview] = await Promise.all([
        rawFetch('/api/team/chats', 'GET', null, t),
        rawFetch('/api/team/overview', 'GET', null, t)
      ]);
      setDash({ conversations: chats, metrics: overview });
    } catch (e) {
      if (e.status === 401) {
        setTok('');
        try {
          localStorage.removeItem('bb_team_tok');
        } catch {}
      }
    }
  }

  useEffect(() => {
    if (!tok) return;
    load(tok);
    const id = setInterval(() => load(tok), 5000);
    return () => clearInterval(id);
  }, [tok]);

  async function login(e) {
    e.preventDefault();
    setErr('');
    try {
      const r = await rawFetch('/api/team/login', 'POST', { password: pw });
      setTok(r.token);
      try {
        localStorage.setItem('bb_team_tok', r.token);
      } catch {}
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function sendReply(e) {
    e.preventDefault();
    if (!reply.trim() || !sel) return;
    await rawFetch(`/api/team/chats/${sel.id}/reply`, 'POST', { text: reply }, tok);
    setReply('');
    load();
  }

  async function setStatus(status) {
    if (!sel) return;
    await rawFetch(`/api/team/chats/${sel.id}/status`, 'POST', { status }, tok);
    load();
  }

  const activeConv = dash?.conversations?.find((c) => c.id === sel?.id) || sel;

  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <Navbar
        showCta={false}
        rightSlot={
          <>
            <span className="text-xs font-h uppercase tracking-wider text-[var(--on-steel-mut)]">Team Ops</span>
            {tok && (
              <button
                type="button"
                onClick={() => {
                  setTok('');
                  try { localStorage.removeItem('bb_team_tok'); } catch {}
                }}
                className="px-2.5 py-1 rounded text-xs font-semibold text-[var(--on-steel)] border border-white/20 cursor-pointer"
              >
                Log out
              </button>
            )}
          </>
        }
      />

      <main className="max-w-6xl mx-auto px-4 py-8">
        {!tok ? (
          <form onSubmit={login} className="max-w-sm mx-auto bg-[var(--surface)] border border-[var(--line)] rounded p-6 space-y-4">
            <h1 className="text-2xl">BoxBhar Team Login</h1>
            <input
              type="password"
              className="bb-input"
              placeholder="Team password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
            {err && <p className="text-xs text-[var(--alarm)]">{err}</p>}
            <button type="submit" className="w-full py-2.5 rounded bg-[var(--signal)] text-[var(--on-signal)] text-sm font-semibold cursor-pointer">
              Enter Ops Inbox
            </button>
          </form>
        ) : (
          <div className="space-y-6">
            {dash?.metrics && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['Visitors', dash.metrics.visits],
                  ['Slider users', dash.metrics.sliderUsers],
                  ['Chat threads', dash.conversations?.length || 0],
                  ['Signups', dash.metrics.signups]
                ].map(([l, v]) => (
                  <div key={l} className="bg-[var(--surface)] border border-[var(--line)] rounded p-4">
                    <div className="text-2xl font-h num">{v ?? 0}</div>
                    <div className="text-xs text-[var(--muted)]">{l}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid md:grid-cols-12 gap-4">
              <div className="md:col-span-5 bg-[var(--surface)] border border-[var(--line)] rounded overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--line)] font-h text-sm">Support Conversations</div>
                <div className="divide-y divide-[var(--line)] max-h-[480px] overflow-y-auto">
                  {(dash?.conversations || []).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSel(c)}
                      className={`w-full text-left px-4 py-3 hover:bg-[var(--surface-2)] cursor-pointer ${
                        activeConv?.id === c.id ? 'bg-[var(--surface-2)]' : ''
                      }`}
                    >
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold">#{String(c.id)} · {c.name || c.phone}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--signal-wash)] text-[var(--signal)] font-semibold">{c.status}</span>
                      </div>
                      <div className="text-xs text-[var(--muted)] truncate mt-1">
                        {c.messages?.[c.messages.length - 1]?.text || 'No messages'}
                      </div>
                    </button>
                  ))}
                  {(!dash?.conversations || dash.conversations.length === 0) && (
                    <div className="p-4 text-sm text-[var(--muted)]">No conversations yet.</div>
                  )}
                </div>
              </div>

              <div className="md:col-span-7 bg-[var(--surface)] border border-[var(--line)] rounded flex flex-col min-h-[420px]">
                {!activeConv ? (
                  <div className="p-6 text-sm text-[var(--muted)]">Select a conversation to reply.</div>
                ) : (
                  <>
                    <div className="px-4 py-3 border-b border-[var(--line)] flex justify-between items-center">
                      <span className="font-h text-sm">Thread #{String(activeConv.id)} · {activeConv.topic || ''}</span>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setStatus('answered')} className="px-2.5 py-1 rounded border border-[var(--line-2)] text-xs cursor-pointer">Mark answered</button>
                        <button type="button" onClick={() => setStatus('open')} className="px-2.5 py-1 rounded border border-[var(--line-2)] text-xs cursor-pointer">Reopen</button>
                        <button type="button" onClick={() => setStatus('closed')} className="px-2.5 py-1 rounded border border-[var(--line-2)] text-xs cursor-pointer">Close</button>
                      </div>
                    </div>
                    <div className="p-4 space-y-2 flex-1 overflow-y-auto max-h-[340px] text-sm">
                      {(activeConv.messages || []).map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-2.5 rounded max-w-[85%] ${
                            m.sender === 'visitor' ? 'bg-[var(--surface-2)]' : 'ml-auto bg-[var(--steel)] text-white'
                          }`}
                        >
                          <div className="text-[10px] opacity-70 mb-0.5">{m.sender} · {dt(m.ts)}</div>
                          <div dangerouslySetInnerHTML={{ __html: formatChatHtml(m.text) }} />
                        </div>
                      ))}
                    </div>
                    <form onSubmit={sendReply} className="p-3 border-t border-[var(--line)] flex gap-2">
                      <input
                        className="bb-input text-sm"
                        placeholder="Reply to visitor..."
                        value={reply}
                        onChange={(e) => setReply(e.target.value)}
                      />
                      <button type="submit" className="px-4 py-2 rounded bg-[var(--signal)] text-[var(--on-signal)] text-xs font-semibold cursor-pointer">Send</button>
                    </form>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
