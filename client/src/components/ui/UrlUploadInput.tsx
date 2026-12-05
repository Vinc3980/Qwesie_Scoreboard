import React, { useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { uploadsApi } from '../../services/api.js';
import { Input, Label } from './Input.js';

type Scope = 'player-photo' | 'team-logo' | 'team-coach' | 'team-photo' | 'generic';

type Props = {
  label?: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  scope?: Scope;
  placeholder?: string;
  accept?: string;
  helpText?: string;
  disabled?: boolean;
  className?: string;
  /** Show a small thumbnail preview when the value looks like an image. */
  preview?: boolean;
};

/**
 * A URL text box with an upload button. Uploaded files are written to
 * `/uploads` via the generic uploads endpoint and the returned URL is placed
 * in the text box.
 */
export const UrlUploadInput: React.FC<Props> = ({
  label,
  value,
  onChange,
  scope = 'generic',
  placeholder = 'https://... or /uploads/...',
  accept = 'image/*',
  helpText,
  disabled = false,
  className,
  preview = true,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const res = await uploadsApi.upload(file, scope, (p) => setProgress(p));
      onChange(res.url || res.thumbUrl || null);
    } catch (e: any) {
      setError(e?.message || 'Upload failed');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const showThumb = preview && !!value && /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(value);

  return (
    <div className={className}>
      {label ? <Label>{label}</Label> : null}
      <div className="flex items-center gap-2">
        {showThumb ? (
          <div className="h-9 w-9 flex-none rounded border border-border bg-surface-sunken overflow-hidden flex items-center justify-center">
            <img src={value as string} alt="" className="max-h-full max-w-full object-contain" loading="lazy" decoding="async" />
          </div>
        ) : null}
        <Input
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
          placeholder={placeholder}
          disabled={disabled}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={disabled || busy}
          className="inline-flex flex-none items-center gap-1.5 rounded-[10px] border border-border-strong bg-surface-sunken px-2.5 py-2 text-xs font-semibold text-fg hover:bg-surface-alt disabled:opacity-60 disabled:cursor-not-allowed"
          title="Upload a file to /uploads"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {busy ? `${progress}%` : 'Upload'}
        </button>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            disabled={disabled || busy}
            className="inline-flex flex-none items-center justify-center rounded-[10px] border border-border bg-surface-sunken p-2 text-fg-muted hover:bg-surface-alt disabled:opacity-60"
            title="Clear"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0] || null)}
      />
      {error ? <div className="mt-1 text-[11px] text-danger">{error}</div> : helpText ? <div className="mt-1 text-[11px] text-fg-muted">{helpText}</div> : null}
    </div>
  );
};

export default UrlUploadInput;
