'use client';

import { useEffect, useState } from 'react';
import type { Note, NoteTarget } from '@/lib/types';

const when = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function NoteButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button className={`note-btn ${count > 0 ? 'has-open' : ''}`} onClick={onClick} title="ملاحظة للوسي على الحاجة دي">
      ✎ ملاحظة{count > 0 ? ` · ${count}` : ''}
    </button>
  );
}

export function NoteStrip({ notes }: { notes: Note[] }) {
  if (notes.length === 0) return null;
  return (
    <div className="note-strip">
      {notes.map((n) => (
        <div key={n.id} className={`note-item ${n.status === 'answered' ? 'answered' : ''}`}>
          <span>{n.text}</span>
          <span className="note-meta mono">{when(n.createdAt)}</span>
          {n.status === 'answered' && n.reply ? <div className="note-reply">رد لوسي: {n.reply}</div> : <div className="note-reply">مستنية لوسي</div>}
        </div>
      ))}
    </div>
  );
}

export function NoteDialog({
  target,
  notes,
  onClose,
  onSend,
}: {
  target: NoteTarget | null;
  notes: Note[];
  onClose: () => void;
  onSend: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    setText('');
    setErr('');
  }, [target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!target) return null;

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr('');
    try {
      await onSend(t);
      setText('');
      onClose();
    } catch {
      setErr('مش عارفة أبعتها. جرّب تاني.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <h3>ملاحظة للوسي</h3>
            <div className="where">{target.label}</div>
          </div>
          <button className="iconbtn" onClick={onClose} title="اقفل">×</button>
        </div>
        <div className="dialog-body">
          <textarea
            autoFocus
            placeholder="اكتب اللي عايز لوسي تعمله أو تعرفه…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send();
            }}
          />
          <div className="dialog-foot">
            <button className="btn-sm primary" onClick={send} disabled={busy}>
              {busy ? '…' : 'ابعتها'}
            </button>
            <button className="btn-sm" onClick={onClose}>إلغاء</button>
            {err && <span className="login-err">{err}</span>}
          </div>
          {notes.length > 0 && (
            <div className="notes-queue">
              {notes.map((n) => (
                <div key={n.id} className="queue-row">
                  <div className="q-text">{n.text}</div>
                  <div className="q-when mono">{when(n.createdAt)}</div>
                  <div className="note-reply">{n.status === 'answered' && n.reply ? `رد لوسي: ${n.reply}` : 'مستنية لوسي'}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

