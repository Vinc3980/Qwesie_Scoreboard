import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../ui/Avatar.js';

export type PickerPlayer = {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  jerseyNumber?: number | null;
  position?: string | null;
  isCaptain?: boolean | null;
  isLibero?: boolean | null;
  photoUrl?: string | null;
  thumbUrl?: string | null;
  photoKey?: string | null;
  thumbKey?: string | null;
};

type Props = {
  players: PickerPlayer[];
  selectedPlayerId?: string;
  usedPlayerIds: Set<string>;
  valueName: string;
  onSelectPlayer: (p: PickerPlayer) => void;
  onClear: () => void;
  onNameChange: (name: string) => void;
  onCreateNew?: (name: string) => void;
  onAddImport?: () => void;
  placeholder?: string;
  disabled?: boolean;
};

export const PlayerPickerCombobox: React.FC<Props> = ({
  players, selectedPlayerId, usedPlayerIds, valueName, onSelectPlayer, onClear, onNameChange, onCreateNew, onAddImport, placeholder = 'Type name or search player...', disabled
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => { const id = window.setTimeout(() => setDebouncedQuery(query), 150); return () => window.clearTimeout(id); }, [query]);
  const [showUsed, setShowUsed] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => { if (!open) setQuery(''); }, [open]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return (players || []).filter((p) => {
      const used = usedPlayerIds.has(p.id) && p.id !== selectedPlayerId;
      if (used && !showUsed) return false;
      if (!q) return true;
      const name = (p.displayName || `${p.firstName || ''} ${p.lastName || ''}`).trim().toLowerCase();
      const jersey = p.jerseyNumber == null ? '' : String(p.jerseyNumber);
      return name.includes(q) || jersey.includes(q) || (p.position || '').toLowerCase().includes(q);
    }).slice(0, 120);
  }, [players, debouncedQuery, usedPlayerIds, showUsed, selectedPlayerId]);

  useEffect(() => { setActive(0); }, [debouncedQuery, showUsed, open]);

  const pick = (p: PickerPlayer) => {
    const used = usedPlayerIds.has(p.id) && p.id !== selectedPlayerId;
    if (used) return;
    onSelectPlayer(p);
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) { setOpen(true); e.preventDefault(); return; }
    if (!open) return;
    if (e.key === 'Escape') { setOpen(false); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setActive(a => Math.min(a + 1, Math.max(filtered.length - 1, 0))); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setActive(a => Math.max(a - 1, 0)); e.preventDefault(); }
    if (e.key === 'Enter') {
      const p = filtered[active];
      if (p) { pick(p); e.preventDefault(); }
      else setOpen(false);
    }
  };

  const selected = selectedPlayerId ? players.find(p => p.id === selectedPlayerId) : null;

  return (
    <div className="space-y-1" ref={rootRef}>
      <div className="flex items-center gap-1">
        <input
          className="w-full rounded border border-border-strong px-2 py-1 bg-surface-sunken text-fg text-sm"
          value={open ? query : valueName}
          onChange={e => {
            const v = e.target.value;
            if (!open) setOpen(true);
            setQuery(v);
            if (!selectedPlayerId) onNameChange(v);
          }}
          onFocus={() => { if (!selectedPlayerId) { setOpen(true); setQuery(valueName); } }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label="Player name or search"
          readOnly={!!selectedPlayerId && !open}
          disabled={disabled}
        />
        {selectedPlayerId ? (
          <button type="button" className="text-[10px] px-1.5 py-1 rounded border border-border text-fg-muted hover:text-fg" onClick={() => { onClear(); setQuery(''); setOpen(false); }}>Unlink</button>
        ) : null}
      </div>

      {selectedPlayerId && selected && (
        <div className="text-[10px] text-success">Linked: #{selected.jerseyNumber ?? '—'} {(selected.displayName || `${selected.firstName || ''} ${selected.lastName || ''}`).trim()}</div>
      )}
      {!selectedPlayerId && valueName.trim() && <div className="text-[10px] text-fg-muted">Guest/manual name</div>}

      {open && !selectedPlayerId && (
        <div className="relative">
          <div className="absolute z-30 mt-1 w-full max-h-72 overflow-auto rounded-lg border border-border bg-surface shadow-lg">
            <div className="sticky top-0 bg-surface border-b border-border p-2 flex items-center justify-between gap-2">
              <span className="text-[10px] text-fg-muted">{filtered.length} shown{players.length ? ` / ${players.length}` : ''}</span>
              <label className="text-[10px] text-fg-muted inline-flex items-center gap-1"><input type="checkbox" checked={showUsed} onChange={e => setShowUsed(e.target.checked)} />Show used</label>
            </div>
            {filtered.length === 0 && <div className="p-2 text-xs text-fg-muted">No available players. Add/import players in Teams/Players.</div>}
            {filtered.map((p, idx) => {
              const used = usedPlayerIds.has(p.id) && p.id !== selectedPlayerId;
              const name = (p.displayName || `${p.firstName || ''} ${p.lastName || ''}`).trim() || 'Unnamed';
              const marks = [p.isCaptain ? 'C' : null, (p.isLibero || p.position === 'L') ? 'L' : null].filter(Boolean).join('/');
              return (
                <button
                  type="button"
                  key={p.id}
                  disabled={used}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => pick(p)}
                  className={`w-full text-left px-2 py-2 border-b border-border/50 last:border-b-0 flex items-center gap-2 ${idx === active ? 'bg-surface-alt' : ''} ${used ? 'opacity-50 cursor-not-allowed' : 'hover:bg-surface-alt'}`}
                >
                  <Avatar src={p.thumbUrl || p.photoUrl} name={name} size={26} />
                  <span className="text-xs font-semibold w-8 shrink-0">#{p.jerseyNumber ?? '—'}</span>
                  <span className="text-xs flex-1 min-w-0 truncate">{name}</span>
                  <span className="text-[10px] text-fg-muted shrink-0">{p.position || ''}{marks ? ` ${marks}` : ''}{used ? ' • In roster' : ''}</span>
                </button>
              );
            })}
            <button type="button" className="w-full text-left px-2 py-2 text-xs text-fg-muted hover:bg-surface-alt border-t border-border" onMouseDown={(e)=>e.preventDefault()} onClick={() => { onNameChange(query || valueName); setOpen(false); }}>
              Use typed name as guest player
            </button>
            {onCreateNew && (query || valueName).trim() && (
              <button type="button" className="w-full text-left px-2 py-2 text-xs text-fg hover:bg-surface-alt border-t border-border" onMouseDown={(e)=>e.preventDefault()} onClick={() => { onCreateNew((query || valueName).trim()); setOpen(false); }}>
                Create "{(query || valueName).trim()}" as new team player
              </button>
            )}
            {onAddImport && (
              <button type="button" className="w-full text-left px-2 py-2 text-xs text-fg-muted hover:bg-surface-alt border-t border-border" onMouseDown={(e)=>e.preventDefault()} onClick={() => { onAddImport(); setOpen(false); }}>
                Add/import players…
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
