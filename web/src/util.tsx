import { useEffect, useState, type DependencyList, type ReactNode } from 'react';
import type { EDClient, FileRef } from './api/ed';
import { Icon, useToast } from './ui';
import DOMPurify from 'dompurify';

export function useLoad<T>(fn: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (e) => alive && setState({ error: e?.message ?? String(e), loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Renders HTML coming from EcoleDirecte after sanitizing it (anti-XSS). */
export function SafeHtml({ html }: { html: string }) {
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
  return <div className="rich" dangerouslySetInnerHTML={{ __html: clean }} />;
}

/** Saves a file downloaded from EcoleDirecte under its original name. */
export function saveBlob(blob: Blob, name: string) {
  // Extension inferred from the file type if the name has none.
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
    const ext = ({ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'application/zip': 'zip', 'text/plain': 'txt' } as Record<string, string>)[blob.type.split(';')[0]];
    if (ext) name = `${name}.${ext}`;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Human-readable size: 1,2 Mo, 340 Ko (French units). */
export function fileSize(n?: number) {
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} Ko`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

/** Downloadable file row (same look everywhere: documents, attachments, lessons…). */
export function FileRow({ client, file, meta, icon = 'file' }: { client: EDClient; file: FileRef; meta?: ReactNode; icon?: 'file' | 'paperclip' | 'utensils' }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const get = async () => {
    if (busy) return;
    setBusy(true);
    try {
      saveBlob(await client.download(file), file.name);
    } catch (e: any) {
      toast({ text: e?.message || 'Téléchargement impossible', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="file-row" onClick={get} disabled={busy} title={`Télécharger « ${file.name} »`}>
      <span className="file-icon">
        <Icon name={icon} size={18} />
      </span>
      <span className="file-text">
        <span className="file-name">{file.name}</span>
        {meta && <span className="muted small">{meta}</span>}
      </span>
      <span className="file-action">{busy ? <span className="spinner" /> : <Icon name="download" size={18} />}</span>
    </button>
  );
}
