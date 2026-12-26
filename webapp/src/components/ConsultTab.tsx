import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, ChevronDown, MessageCircle } from 'lucide-react';
import { api, type ConsultMessage } from '../api/client';
import type { Language } from '../i18n/translations';
import { PageHeader } from './ui';

const urlRe = /(https?:\/\/[^\s)]+)/g;
const refSplitRe = /\n\n(Rujukan|References)\n((?:https?:\/\/\S+\n?)+)\s*$/;

function ReferencesDisclosure({ refUrls, id }: { refUrls: string[]; id: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="meal-tools-disclosure" style={{ marginTop: 8, fontSize: 12 }}>
      <button type="button" className="disclosure-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span>{id ? `Sumber rujukan (${refUrls.length})` : `References (${refUrls.length})`}</span>
        <ChevronDown size={15} className={open ? 'is-open' : ''} aria-hidden="true" />
      </button>
      {open && (
        <ul style={{ margin: '6px 0 0', paddingLeft: 16 }}>
          {refUrls.map((url, idx) => (
            <li key={idx}><a className="chat-link" href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\/(?:www\.)?/, '').split('/')[0]}</a></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function renderChatText(text: string, id: boolean) {
  const refMatch = refSplitRe.exec(text);
  const body = refMatch ? text.slice(0, refMatch.index) : text;
  const refUrls = refMatch ? refMatch[2].trim().split(/\n+/).filter(Boolean) : [];
  const parts = body.split(urlRe);
  return <>
    <p>{parts.map((part, index) => (
      /^https?:\/\/[^\s)]+$/.test(part)
        ? <a key={index} className="chat-link" href={part} target="_blank" rel="noopener noreferrer">{part}</a>
        : part
    ))}</p>
    {refUrls.length > 0 && <ReferencesDisclosure refUrls={refUrls} id={id} />}
  </>;
}

export function ConsultTab({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ConsultMessage[]>([]);
  const [pending, setPending] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'history' | 'reply'>();
  const [historyVersion, setHistoryVersion] = useState(0);
  const thread = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const time = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en', { hour: '2-digit', minute: '2-digit' });
  const dayLabel = (iso: string) => {
    const dt = new Date(iso);
    const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    if (key(dt) === key(today)) return id ? 'Hari ini' : 'Today';
    if (key(dt) === key(yesterday)) return id ? 'Kemarin' : 'Yesterday';
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en', { day: 'numeric', month: 'short', year: dt.getFullYear() !== today.getFullYear() ? 'numeric' : undefined }).format(dt);
  };

  useEffect(() => {
    const controller = new AbortController();
    void api.getConsultHistory(controller.signal).then(({ messages: saved }) => {
      if (!controller.signal.aborted) setMessages(saved);
    }).catch(() => { if (!controller.signal.aborted) setError('history'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [historyVersion]);

  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages, pending, loading]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = question.trim();
    if (!text || pending || loading) return;
    setPending(text);
    setQuestion('');
    setError(undefined);
    const sentAt = new Date().toISOString();
    try {
      const { answer } = await api.consult(text);
      setMessages((saved) => [...saved, { id: `sent-${sentAt}`, role: 'user', text, createdAt: sentAt },
        { id: `reply-${sentAt}`, role: 'assistant', text: answer, createdAt: new Date().toISOString() }]);
    } catch {
      setQuestion(text);
      setError('reply');
    } finally { setPending(undefined); }
  };

  return <div className="dashboard-page">
    <PageHeader title={id ? 'Konsultasi' : 'Consult'} />
    <section className="card consult-card" aria-labelledby="kalre-chat-title">
      <header className="consult-header"><img src="/logo.png" alt="" /><div><strong id="kalre-chat-title">Kalre</strong>
        <p>{id ? 'Asisten nutrisi pribadimu' : 'Your nutrition assistant'}</p></div></header>
    <div className="consult-thread" ref={thread} role="log" aria-label={id ? 'Riwayat percakapan' : 'Conversation history'}>
      {loading && <p className="consult-empty" role="status">{id ? 'Memuat percakapan…' : 'Loading conversation…'}</p>}
      {!loading && !messages.length && !pending && error !== 'history' && <div className="consult-empty"><MessageCircle size={28} />
        <p>{id ? 'Tanyakan soal makanan, target kalori, atau kebiasaan sehari-hari.' : 'Ask about meals, calorie targets, or everyday habits.'}</p></div>}
      {messages.map((message, index) => {
        const currentDay = new Date(message.createdAt).toDateString();
        const prevDay = index > 0 ? new Date(messages[index - 1]!.createdAt).toDateString() : '';
        return <div key={message.id} style={{ display: 'contents' }}>
          {currentDay !== prevDay && (
            <div className="section-meta" style={{ textAlign: 'center', margin: '8px 0 4px', fontSize: 12 }} aria-label={dayLabel(message.createdAt)}>
              {dayLabel(message.createdAt)}
            </div>
          )}
          <div className={`chat-message chat-${message.role}`}>
            {message.role === 'assistant' && <img src="/logo.png" alt="Kalre" />}
            <div className="chat-bubble">{renderChatText(message.text, id)}<time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time></div>
          </div>
        </div>;
      })}
      {pending && <><div className="chat-message chat-user"><div className="chat-bubble"><p>{pending}</p></div></div>
        <div className="chat-message chat-assistant" role="status"><img src="/logo.png" alt="" /><div className="chat-bubble chat-typing">{id ? 'Kalre sedang mengetik…' : 'Kalre is typing…'}</div></div></>}
    </div>
    <div className="chat-compose">
      {error && <div className="chat-error" role="alert">{error === 'reply' ? (id ? 'Pesan belum terjawab. Coba kirim lagi.' : 'No reply yet. Try sending again.') : <>
        {id ? 'Riwayat belum termuat.' : 'Could not load history.'} <button type="button" onClick={() => { setError(undefined); setLoading(true); setHistoryVersion((version) => version + 1); }}>{id ? 'Coba lagi' : 'Try again'}</button></>}</div>}
      <form className="consult-form" ref={form} onSubmit={(event) => void submit(event)}>
        <textarea className="input" aria-label={id ? 'Pertanyaanmu' : 'Your question'} value={question} onChange={(event) => setQuestion(event.target.value)}
          rows={2} maxLength={1200} disabled={Boolean(pending)} placeholder={id ? 'Tulis pesan…' : 'Type a message…'} required
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); form.current?.requestSubmit(); } }} />
        <button className="btn btn-primary" disabled={!question.trim() || Boolean(pending) || loading} aria-label={id ? 'Kirim pertanyaan' : 'Send question'}><ArrowUp size={21} /></button>
      </form>
      <p className="muted consult-disclaimer">{id ? 'Untuk diagnosis atau penanganan, hubungi tenaga kesehatan.' : 'For diagnosis or treatment, consult a healthcare professional.'}</p>
    </div>
  </section>
  </div>;
}
