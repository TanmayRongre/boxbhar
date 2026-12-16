import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { formatChatHtml, rawFetch } from '../../lib/api';

/** Floating "Ask BoxBhar AI" support chat, with conversation persisted in localStorage. */
export default function SupportChat() {
  const [chatOpen, setChatOpen] = useState(false);
  const [convId, setConvId] = useState(() => {
    try {
      return localStorage.getItem('bb_chat_id');
    } catch {
      return null;
    }
  });
  const [msgs, setMsgs] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const chatBodyRef = useRef(null);

  useEffect(() => {
    if (!chatOpen || !convId) return;
    let active = true;
    const load = async () => {
      try {
        const d = await rawFetch('/api/chat/' + convId);
        if (active && Array.isArray(d.messages)) setMsgs(d.messages);
      } catch {}
    };
    load();
    const id = setInterval(load, 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [chatOpen, convId]);

  useEffect(() => {
    if (chatBodyRef.current) {
      chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
    }
  }, [msgs, chatOpen]);

  async function sendChat(e) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sending) return;
    setChatInput('');
    setMsgs((prev) => [...prev, { sender: 'visitor', text }]);
    setSending(true);
    try {
      const r = await rawFetch('/api/chat', 'POST', { convId, text }, '');
      if (r.convId && r.convId !== convId) {
        setConvId(r.convId);
        try {
          localStorage.setItem('bb_chat_id', String(r.convId));
        } catch {}
      }
      if (Array.isArray(r.messages)) setMsgs(r.messages);
    } catch (err) {
      setMsgs((prev) => [...prev, { sender: 'team', text: err.message || 'Could not reach assistant. Please try again.' }]);
    }
    setSending(false);
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!chatOpen ? (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="px-4 py-2.5 rounded-full bg-[var(--signal)] hover:bg-[var(--signal-2)] text-white text-sm font-semibold shadow-lg cursor-pointer flex items-center gap-2 transition-colors"
        >
          <MessageCircle className="w-4 h-4" aria-hidden="true" />
          Ask BoxBhar AI
        </button>
      ) : (
        <div className="w-80 sm:w-96 bg-[var(--surface)] border border-[var(--line)] rounded-[var(--r)] shadow-[var(--lift)] overflow-hidden flex flex-col max-h-[460px]">
          <div className="bg-[var(--steel)] text-white px-4 py-3 flex justify-between items-center">
            <span className="font-h text-sm">BoxBhar Assistant</span>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="text-white/70 hover:text-white cursor-pointer"
              aria-label="Close support chat"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div ref={chatBodyRef} className="p-3 space-y-2 overflow-y-auto flex-1 min-h-[220px] text-sm">
            {msgs.length === 0 && (
              <p className="text-[var(--muted)] text-xs">Ask about pricing, GSTIN/e-Way bill rules, or type "human" for BoxBhar Ops.</p>
            )}
            {msgs.map((m, i) => (
              <div
                key={i}
                className={`px-3 py-2 rounded-[var(--r)] max-w-[85%] ${
                  m.sender === 'visitor'
                    ? 'ml-auto bg-[var(--signal)] text-[var(--on-signal)]'
                    : 'mr-auto bg-[var(--surface-2)] text-[var(--ink)]'
                }`}
                dangerouslySetInnerHTML={{ __html: formatChatHtml(m.text) }}
              />
            ))}
          </div>
          <form onSubmit={sendChat} className="p-2 border-t border-[var(--line)] flex gap-2">
            <input
              className="bb-input text-sm"
              placeholder="Ask a question..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              aria-label="Ask a question"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-3 py-2 rounded-[var(--r)] bg-[var(--signal)] hover:bg-[var(--signal-2)] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              Send
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
