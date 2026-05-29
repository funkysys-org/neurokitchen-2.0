import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, Trash2, MessageSquare, Bot, User, Loader2, Plus, X, ChevronDown } from 'lucide-react';
import { chatGetSessions, chatCreateSession, chatGetMessages, chatDeleteSession, authHeaders, ChatMessage, ChatSession } from '../api/client';

function renderMarkdown(text: string): string {
  return text
    .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>')
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/^(?!<[hbulocpb])(.+)$/gm, (match) => {
      if (match.startsWith('<')) return match;
      return match;
    });
}

export function Chat() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const loadSessions = useCallback(async () => {
    try {
      const data = await chatGetSessions();
      setSessions(data);
      return data;
    } catch {
      return [];
    }
  }, []);

  const loadMessages = useCallback(async (sessionId: number) => {
    try {
      const data = await chatGetMessages(sessionId);
      setMessages(data);
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const data = await loadSessions();
      if (data.length > 0) {
        setActiveSession(data[0]);
        await loadMessages(data[0].id);
      }
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamContent]);

  const createNewSession = async () => {
    const session = await chatCreateSession();
    setSessions(prev => [session, ...prev]);
    setActiveSession(session);
    setMessages([]);
    setMobileDrawerOpen(false);
  };

  const switchSession = async (session: ChatSession) => {
    setActiveSession(session);
    setMessages([]);
    setMobileDrawerOpen(false);
    await loadMessages(session.id);
  };

  const deleteSession = async (sessionId: number) => {
    await chatDeleteSession(sessionId);
    const updated = sessions.filter(s => s.id !== sessionId);
    setSessions(updated);
    if (activeSession?.id === sessionId) {
      if (updated.length > 0) {
        setActiveSession(updated[0]);
        await loadMessages(updated[0].id);
      } else {
        setActiveSession(null);
        setMessages([]);
      }
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || streaming) return;

    let session = activeSession;
    if (!session) {
      session = await chatCreateSession();
      setSessions(prev => [session!, ...prev]);
      setActiveSession(session);
    }

    const userMessage = input.trim();
    setInput('');
    // Reset textarea height
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
    setMessages(prev => [...prev, {
      id: Date.now(),
      session_id: session!.id,
      role: 'user',
      content: userMessage,
      created_at: new Date().toISOString(),
    }]);

    setStreaming(true);
    setStreamContent('');

    try {
      const response = await fetch(`/api/chat/sessions/${session.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ message: userMessage }),
      });

      if (!response.body) throw new Error('No response body');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.startsWith('data: '));

        for (const line of lines) {
          const data = line.slice(6);
          if (data === '[DONE]') continue;
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              accumulated = `Error: ${parsed.error}`;
              setStreamContent(accumulated);
              break;
            }
            if (parsed.delta) {
              accumulated += parsed.delta;
              setStreamContent(accumulated);
            }
          } catch {
            // skip malformed
          }
        }
      }

      if (accumulated) {
        setMessages(prev => [...prev, {
          id: Date.now() + 1,
          session_id: session!.id,
          role: 'assistant',
          content: accumulated,
          created_at: new Date().toISOString(),
        }]);
      }
    } catch {
      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        session_id: session!.id,
        role: 'assistant',
        content: 'Sorry, I could not reach the Hermes agent. Please check that the service is running.',
        created_at: new Date().toISOString(),
      }]);
    } finally {
      setStreaming(false);
      setStreamContent('');
      await loadSessions();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const sessionLabel = activeSession
    ? (activeSession.message_count > 0 ? `${activeSession.message_count} messages` : 'New chat')
    : 'New chat';

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-4 animate-fade-in">
      {/* Desktop sessions sidebar */}
      <div className="hidden md:flex w-52 flex-shrink-0 flex-col gap-2">
        <button onClick={createNewSession} className="btn-primary w-full justify-center">
          <Plus className="w-4 h-4" />
          New Chat
        </button>
        <div className="flex-1 overflow-y-auto space-y-1">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 bg-surface-100 rounded-lg animate-pulse" />
            ))
          ) : sessions.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-4">No conversations yet</p>
          ) : (
            sessions.map(session => (
              <button
                key={session.id}
                onClick={() => switchSession(session)}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-all duration-150 group ${
                  activeSession?.id === session.id
                    ? 'bg-primary-50 border border-primary-200 text-primary-700'
                    : 'hover:bg-surface-50 text-gray-600 border border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="text-xs font-medium truncate">
                      {session.message_count > 0 ? `${session.message_count} messages` : 'New chat'}
                    </span>
                  </div>
                  <button
                    onClick={e => { e.stopPropagation(); deleteSession(session.id); }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:text-danger-500 transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                {session.last_message_at && (
                  <span className="text-xs text-gray-400 mt-0.5 block">
                    {new Date(session.last_message_at).toLocaleDateString()}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col card overflow-hidden min-w-0">
        {/* Mobile top bar */}
        <div className="md:hidden flex items-center gap-2 px-3 py-2 border-b border-surface-100">
          <button
            onClick={() => setMobileDrawerOpen(true)}
            className="flex items-center gap-2 flex-1 min-w-0 px-3 py-2 rounded-lg bg-surface-50 border border-surface-200 text-sm text-gray-600 text-left"
          >
            <MessageSquare className="w-3.5 h-3.5 flex-shrink-0 text-gray-400" />
            <span className="truncate flex-1">{sessionLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 flex-shrink-0 text-gray-400" />
          </button>
          <button onClick={createNewSession} className="btn-primary px-3 py-2 flex-shrink-0">
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-3 md:space-y-4">
          {!activeSession || messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-8 px-4">
              <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center mb-4">
                <Bot className="w-7 h-7 text-primary-500" />
              </div>
              <h3 className="font-semibold text-gray-700 mb-1">Hermes AI Assistant</h3>
              <p className="text-sm text-gray-400 max-w-xs leading-relaxed">
                Ask me anything about your groceries, recipes, meal plans, or what to cook tonight.
              </p>
              <div className="mt-6 grid grid-cols-1 gap-2 w-full max-w-sm">
                {[
                  "What's expiring soon in my inventory?",
                  "Suggest a recipe for dinner with what I have",
                  "Plan meals for this week",
                ].map(suggestion => (
                  <button
                    key={suggestion}
                    onClick={() => { setInput(suggestion); inputRef.current?.focus(); }}
                    className="text-left text-sm px-4 py-2.5 rounded-xl bg-surface-50 hover:bg-surface-100 border border-surface-200 text-gray-600 transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.filter(m => m.role !== 'system').map(msg => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              {streaming && streamContent && (
                <div className="flex gap-2 md:gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Bot className="w-3.5 h-3.5 text-primary-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="inline-block px-3 md:px-4 py-3 rounded-2xl rounded-tl-sm bg-white border border-surface-200 shadow-sm max-w-[92%] md:max-w-[85%]">
                      <div
                        className="text-sm text-gray-700 leading-relaxed prose-chat"
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(streamContent) }}
                      />
                      <span className="inline-block w-1 h-4 bg-primary-400 ml-0.5 animate-pulse-soft align-middle" />
                    </div>
                  </div>
                </div>
              )}
              {streaming && !streamContent && (
                <div className="flex gap-2 md:gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                    <Bot className="w-3.5 h-3.5 text-primary-600" />
                  </div>
                  <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-white border border-surface-200 shadow-sm">
                    <div className="flex gap-1.5 items-center h-5">
                      <span className="w-2 h-2 rounded-full bg-primary-300 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-2 h-2 rounded-full bg-primary-300 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-2 h-2 rounded-full bg-primary-300 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="border-t border-surface-100 p-3 md:p-4">
          <div className="flex gap-2 md:gap-3 items-end">
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Hermes anything..."
              rows={1}
              className="input flex-1 resize-none min-h-[42px] max-h-32 overflow-y-auto leading-relaxed py-2.5 text-base md:text-sm"
              style={{ height: 'auto' }}
              onInput={e => {
                const target = e.target as HTMLTextAreaElement;
                target.style.height = 'auto';
                target.style.height = `${Math.min(target.scrollHeight, 128)}px`;
              }}
              disabled={streaming}
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || streaming}
              className="btn-primary px-3 py-2.5 flex-shrink-0"
            >
              {streaming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
          <p className="hidden md:block text-xs text-gray-400 mt-2">Press Enter to send, Shift+Enter for new line</p>
        </div>
      </div>

      {/* Mobile sessions drawer */}
      {mobileDrawerOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-40 md:hidden"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-0 z-50 md:hidden bg-white rounded-t-2xl shadow-2xl max-h-[70vh] flex flex-col animate-slide-up">
            <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100">
              <span className="font-semibold text-gray-800 text-sm">Conversations</span>
              <button
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-surface-100 text-gray-400 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-3 space-y-1">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-14 bg-surface-100 rounded-xl animate-pulse" />
                ))
              ) : sessions.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-6">No conversations yet</p>
              ) : (
                sessions.map(session => (
                  <div
                    key={session.id}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-150 ${
                      activeSession?.id === session.id
                        ? 'bg-primary-50 border border-primary-200'
                        : 'bg-surface-50 border border-surface-100'
                    }`}
                  >
                    <button
                      onClick={() => switchSession(session)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <MessageSquare className={`w-3.5 h-3.5 flex-shrink-0 ${activeSession?.id === session.id ? 'text-primary-500' : 'text-gray-400'}`} />
                        <span className={`text-sm font-medium truncate ${activeSession?.id === session.id ? 'text-primary-700' : 'text-gray-700'}`}>
                          {session.message_count > 0 ? `${session.message_count} messages` : 'New chat'}
                        </span>
                      </div>
                      {session.last_message_at && (
                        <span className="text-xs text-gray-400 mt-0.5 block ml-5">
                          {new Date(session.last_message_at).toLocaleDateString()}
                        </span>
                      )}
                    </button>
                    <button
                      onClick={() => deleteSession(session.id)}
                      className="p-2 rounded-lg hover:bg-danger-50 hover:text-danger-500 text-gray-300 transition-colors flex-shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex gap-2 md:gap-3 items-start ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
        isUser ? 'bg-primary-600' : 'bg-primary-100'
      }`}>
        {isUser
          ? <User className="w-3.5 h-3.5 text-white" />
          : <Bot className="w-3.5 h-3.5 text-primary-600" />
        }
      </div>
      <div className={`flex-1 min-w-0 flex ${isUser ? 'justify-end' : 'justify-start'}`}>
        <div className={`px-3 md:px-4 py-3 rounded-2xl max-w-[92%] md:max-w-[85%] ${
          isUser
            ? 'bg-primary-600 text-white rounded-tr-sm'
            : 'bg-white border border-surface-200 shadow-sm rounded-tl-sm'
        }`}>
          {isUser ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div
              className="text-sm text-gray-700 leading-relaxed prose-chat"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
