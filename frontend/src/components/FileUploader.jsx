import { useEffect, useRef, useState } from 'react';
import { toast } from './Toast.jsx';
import Button from './Button.jsx';

const sizeText = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const IMAGES = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

// Checks type and size in the browser first (the server checks again). The chosen file is shown with a
// preview, its name, type and size, and is sent to onUpload(file) only when the person clicks Upload.
// The server limits are the ones in settings. These props just mirror them for a friendly message.
export default function FileUploader({ onUpload, allowed = ['pdf', 'jpg', 'jpeg', 'png'], maxMb = 10, label = 'Choose a file or drop it here' }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);

  const ext = file ? file.name.split('.').pop().toLowerCase() : '';

  // A small picture for images. The address is released when the file changes.
  useEffect(() => {
    if (!file || !IMAGES.includes(ext)) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(picked) {
    if (!picked) return;
    const e = picked.name.split('.').pop().toLowerCase();
    if (!allowed.includes(e)) return toast('error', `Only ${allowed.join(', ').toUpperCase()} files are allowed.`);
    if (picked.size > maxMb * 1024 * 1024) return toast('error', `That file is bigger than ${maxMb} MB.`);
    setFile(picked);
  }

  async function send() {
    setBusy(true);
    try {
      await onUpload(file);
      setFile(null);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  function clear() {
    setFile(null);
    if (input.current) input.current.value = '';
  }

  const pick = () => !busy && input.current.click();

  return (
    <div
      role={file ? undefined : 'button'}
      tabIndex={file || busy ? -1 : 0}
      className={`rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm ${file ? '' : busy ? 'cursor-wait' : 'cursor-pointer hover:border-secondary'} ${over ? 'border-secondary bg-sky-50' : 'border-slate-300'}`}
      onClick={() => !file && pick()}
      onKeyDown={(e) => { if (!file && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) choose(e.dataTransfer.files[0]); }}
    >
      <input ref={input} type="file" className="hidden" onClick={(e) => e.stopPropagation()} onChange={(e) => choose(e.target.files[0])} />
      {file ? (
        <div className="flex flex-wrap items-center gap-3 text-left">
          {preview ? (
            <img src={preview} alt="Preview of the chosen file" className="h-16 w-16 rounded border border-slate-200 object-cover" />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded border border-slate-200 bg-surface text-xs font-bold text-primary">{ext.toUpperCase()}</div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium" title={file.name}>{file.name}</div>
            <div className="text-xs text-slate-500">{ext.toUpperCase()} file, {sizeText(file.size)}</div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy} onClick={clear}>Remove</Button>
            <Button disabled={busy} onClick={send}>{busy ? 'Uploading...' : 'Upload'}</Button>
          </div>
        </div>
      ) : (
        <>
          <span className="font-medium text-primary">{label}</span>
          <div className="mt-1 text-xs text-slate-500">{allowed.join(', ').toUpperCase()} up to {maxMb} MB</div>
        </>
      )}
    </div>
  );
}
