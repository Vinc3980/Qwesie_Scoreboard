import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus, X } from 'lucide-react';
import { courtsApi, matchApi, venuesApi } from '../services/api';
import { Button } from './ui/Button.js';
import { Input, Label } from './ui/Input.js';
import { useNotification } from '../contexts/NotificationContext.js';

type Venue = any;
type Court = any;

export type VenueCourtValue = {
  venueId: string | null;
  venueName: string;
  courtId: string | null;
  courtName: string;
  venueType: string;
  rememberVenueCourt: boolean;
};

function norm(s: string) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function uniqBy<T>(arr: T[], key: (t: T) => string) {
  const seen = new Set<string>(); const out: T[] = [];
  for (const item of arr) { const k = key(item); if (!k || seen.has(k)) continue; seen.add(k); out.push(item); }
  return out;
}

type PickerProps = {
  value: VenueCourtValue;
  onChange: (next: VenueCourtValue) => void;
  label?: string;
  allowCourt?: boolean;
  showRememberToggle?: boolean;
  className?: string;
};

function useOutsideClose(ref: React.RefObject<HTMLElement | null>, onClose: () => void, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose, ref]);
}

function ComboBox(props: {
  label: string;
  placeholder: string;
  value: string;
  onInput: (v: string) => void;
  onSelectOption: (opt: any) => void;
  options: Array<{ key: string; label: string; sub?: string; kind: 'record' | 'recent' | 'use'; value: any }>;
  onAdd?: () => void;
  addLabel?: string;
  disabled?: boolean;
  emptyText?: string;
  testId?: string;
}) {
  const { label, placeholder, value, onInput, onSelectOption, options, onAdd, addLabel, disabled, emptyText, testId } = props;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useOutsideClose(rootRef, () => setOpen(false), open);
  useEffect(() => { setActive(0); }, [value, open]);
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-idx="${active}"]`) as HTMLElement | null;
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [active, open]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { setOpen(true); e.preventDefault(); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { setActive(i => Math.min(options.length - 1, i + 1)); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setActive(i => Math.max(0, i - 1)); e.preventDefault(); }
    else if (e.key === 'Enter') {
      if (options[active]) { onSelectOption(options[active]); setOpen(false); e.preventDefault(); }
    } else if (e.key === 'Escape') { setOpen(false); e.preventDefault(); }
  };

  return (
    <div ref={rootRef} className="relative">
      <Label>{label}</Label>
      <div className="relative">
        <Input
          data-testid={testId}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => { onInput(e.target.value); setOpen(true); }}
          onKeyDown={onKeyDown}
          autoComplete="off"
        />
        <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg" tabIndex={-1}
          onMouseDown={(e) => { e.preventDefault(); setOpen(o => !o); }} aria-label={`Toggle ${label} options`}>
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>
      {open && (
        <div ref={listRef} className="absolute z-50 mt-1 w-full rounded-md border border-border-strong bg-surface shadow-lg max-h-72 overflow-auto">
          {onAdd && (
            <button type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-surface-alt text-accent font-semibold border-b border-border"
              onMouseDown={(e) => { e.preventDefault(); setOpen(false); onAdd(); }}>
              <span className="inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{addLabel}</span>
            </button>
          )}
          {options.length === 0 ? (
            <div className="px-3 py-3 text-sm text-fg-muted">
              {emptyText || 'No options'}
              {onAdd && <button type="button" className="ml-2 text-accent underline" onMouseDown={(e) => { e.preventDefault(); setOpen(false); onAdd(); }}>{addLabel}</button>}
            </div>
          ) : options.map((opt, idx) => (
            <button
              type="button"
              key={opt.key}
              data-idx={idx}
              className={`w-full text-left px-3 py-2 text-sm hover:bg-surface-alt ${idx === active ? 'bg-surface-alt' : ''} ${opt.kind === 'use' ? 'border-t border-border text-accent font-semibold' : ''}`}
              onMouseEnter={() => setActive(idx)}
              onMouseDown={(e) => { e.preventDefault(); onSelectOption(opt); setOpen(false); }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">{opt.label}</span>
                {opt.sub ? <span className="text-[11px] text-fg-muted shrink-0">{opt.sub}</span> : null}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type ComboOption = { key: string; label: string; sub?: string; kind: 'record' | 'recent' | 'use'; value: any };

export function VenueCourtPicker({ value, onChange, label = 'Venue & Court', allowCourt = true, showRememberToggle = true, className }: PickerProps) {
  const qc = useQueryClient();
  const notify = useNotification();
  const venuesQ = useQuery({ queryKey: ['venues'], queryFn: venuesApi.list, staleTime: 15000 });
  const courtsQ = useQuery({ queryKey: ['courts'], queryFn: courtsApi.list, staleTime: 15000 });
  const matchesQ = useQuery({ queryKey: ['matches'], queryFn: matchApi.listMatches, staleTime: 30000 });
  const venues: Venue[] = (venuesQ.data || []) as any[];
  const courts: Court[] = (courtsQ.data || []) as any[];

  const [addingVenue, setAddingVenue] = useState(false);
  const [addingCourt, setAddingCourt] = useState(false);
  const [venueForm, setVenueForm] = useState({ name: '', city: '', address: '', capacity: '', defaultVenueType: 'INDOOR' });
  const [courtForm, setCourtForm] = useState({ name: '', code: '', surface: '' });

  const selectedVenue = useMemo(() => venues.find(v => v.id === value.venueId) || null, [venues, value.venueId]);
  const venueCourts = useMemo(() => courts.filter(c => !value.venueId || c.venueId === value.venueId), [courts, value.venueId]);

  const recentVenues = useMemo(() => {
    const rows = (matchesQ.data || []) as any[];
    const items: Array<{ name: string; venueId: string | null; venueType?: string }> = [];
    for (const m of rows) {
      const vname = String(m?.venue?.name || '').trim();
      const cname = String(m?.court || '').trim();
      if (vname) items.push({ name: vname, venueId: m.venueId || m?.venue?.id || null, venueType: m.venueType || m?.venue?.defaultVenueType || undefined });
      else if (cname && !vname) {
        // no venue name available
      }
    }
    return uniqBy(items, x => norm(x.name)).slice(0, 8);
  }, [matchesQ.data]);

  const recentCourts = useMemo(() => {
    const rows = (matchesQ.data || []) as any[];
    return uniqBy(rows.map((m: any) => ({
      name: String(m?.courtRef?.name || m?.court || '').trim(),
      courtId: m?.courtId || m?.courtRef?.id || null,
      venueId: m?.venueId || m?.courtRef?.venueId || null,
      venueName: String(m?.venue?.name || '').trim(),
    })).filter((x: any) => x.name && (!value.venueId || !x.venueId || x.venueId === value.venueId)), (x: any) => norm(x.name)).slice(0, 8);
  }, [matchesQ.data, value.venueId]);

  const venueOptions = useMemo<ComboOption[]>(() => {
    const q = norm(value.venueName);
    const activeFirst = [...venues].sort((a, b) => (a.active === b.active ? String(a.name).localeCompare(String(b.name)) : a.active ? -1 : 1));
    const records: ComboOption[] = activeFirst
      .filter(v => v.active || v.id === value.venueId)
      .filter(v => !q || norm(v.name).includes(q) || norm(v.city).includes(q))
      .map(v => ({ key: `v:${v.id}`, label: v.name, sub: [v.city, `${(v.courts || []).length} court${(v.courts || []).length === 1 ? '' : 's'}`].filter(Boolean).join(' · '), kind: 'record' as const, value: v }));
    const recents: ComboOption[] = recentVenues
      .filter(r => !q || norm(r.name).includes(q))
      .filter(r => !records.some(o => norm(o.label) === norm(r.name)))
      .map(r => ({ key: `rv:${norm(r.name)}`, label: r.name, sub: 'Recent', kind: 'recent' as const, value: r }));
    const opts: ComboOption[] = [...records];
    if (recents.length) opts.push(...recents);
    const typed = String(value.venueName || '').trim();
    if (typed && !opts.some(o => norm(o.label) === norm(typed))) {
      opts.push({ key: `use-v:${norm(typed)}`, label: `Use "${typed}"`, sub: 'New venue', kind: 'use' as const, value: { name: typed } });
    }
    return opts;
  }, [venues, value.venueName, value.venueId, recentVenues]);

  const courtOptions = useMemo<ComboOption[]>(() => {
    const q = norm(value.courtName);
    const records: ComboOption[] = venueCourts
      .filter(c => c.active || c.id === value.courtId)
      .filter(c => !q || norm(c.name).includes(q) || norm(c.code).includes(q))
      .map(c => ({ key: `c:${c.id}`, label: c.name, sub: [c.code, c.venue?.name && !value.venueId ? c.venue.name : null].filter(Boolean).join(' · '), kind: 'record' as const, value: c }));
    const recents: ComboOption[] = recentCourts
      .filter(r => !q || norm(r.name).includes(q))
      .filter(r => !records.some(o => norm(o.label) === norm(r.name)))
      .map(r => ({ key: `rc:${norm(r.name)}`, label: r.name, sub: r.venueName ? `Recent · ${r.venueName}` : 'Recent', kind: 'recent' as const, value: r }));
    const opts: ComboOption[] = [...records];
    if (recents.length) opts.push(...recents);
    const typed = String(value.courtName || '').trim();
    if (typed && !opts.some(o => norm(o.label) === norm(typed))) {
      opts.push({ key: `use-c:${norm(typed)}`, label: `Use "${typed}"`, sub: 'New court', kind: 'use' as const, value: { name: typed } });
    }
    return opts;
  }, [venueCourts, value.courtName, value.courtId, recentCourts, value.venueId]);

  const selectVenue = (opt: any) => {
    const v = opt.value;
    if (opt.kind === 'use') {
      onChange({ ...value, venueId: null, venueName: String(v.name || '').trim(), courtId: null, courtName: value.courtName });
      return;
    }
    if (opt.kind === 'recent') {
      // try to resolve to real venue
      const match = venues.find(x => norm(x.name) === norm(v.name));
      if (match) {
        const nextType = value.venueType || match.defaultVenueType || 'INDOOR';
        const courtStillValid = !value.courtId || courts.some(c => c.id === value.courtId && (!match.id || c.venueId === match.id));
        onChange({ ...value, venueId: match.id, venueName: match.name, venueType: match.defaultVenueType || value.venueType, courtId: courtStillValid ? value.courtId : null, courtName: courtStillValid ? value.courtName : '' });
        return;
      }
      onChange({ ...value, venueId: null, venueName: String(v.name || '').trim() });
      return;
    }
    // record
    const courtStillValid = !value.courtId || courts.some(c => c.id === value.courtId && c.venueId === v.id);
    onChange({
      ...value,
      venueId: v.id,
      venueName: v.name,
      venueType: v.defaultVenueType || value.venueType || 'INDOOR',
      courtId: courtStillValid ? value.courtId : null,
      courtName: courtStillValid ? value.courtName : '',
    });
  };

  const selectCourt = (opt: any) => {
    const c = opt.value;
    if (opt.kind === 'use') {
      onChange({ ...value, courtId: null, courtName: String(c.name || '').trim() });
      return;
    }
    if (opt.kind === 'recent') {
      const match = courts.find(x => norm(x.name) === norm(c.name) && (!value.venueId || x.venueId === value.venueId));
      if (match) {
        const venue = venues.find(v => v.id === match.venueId);
        onChange({ ...value, courtId: match.id, courtName: match.name, venueId: match.venueId || value.venueId, venueName: venue?.name || value.venueName, venueType: venue?.defaultVenueType || value.venueType });
        return;
      }
      onChange({ ...value, courtId: null, courtName: String(c.name || '').trim() });
      return;
    }
    const venue = venues.find(v => v.id === c.venueId);
    onChange({
      ...value,
      courtId: c.id,
      courtName: c.name,
      venueId: c.venueId || value.venueId,
      venueName: venue?.name || value.venueName,
      venueType: venue?.defaultVenueType || value.venueType,
    });
  };

  const createVenue = async () => {
    const name = venueForm.name.trim();
    if (!name) return notify.error('Venue name is required');
    try {
      const v = await venuesApi.create({ name, city: venueForm.city || null, address: venueForm.address || null, capacity: venueForm.capacity ? Number(venueForm.capacity) : null, defaultVenueType: venueForm.defaultVenueType || null });
      await qc.invalidateQueries({ queryKey: ['venues'] });
      await qc.invalidateQueries({ queryKey: ['courts'] });
      setAddingVenue(false);
      setVenueForm({ name: '', city: '', address: '', capacity: '', defaultVenueType: 'INDOOR' });
      onChange({ ...value, venueId: v?.id || null, venueName: v?.name || name, venueType: v?.defaultVenueType || value.venueType || 'INDOOR' });
      notify.success('Venue saved');
    } catch (e: any) { notify.error(e?.message || 'Failed to create venue'); }
  };

  const createCourt = async () => {
    const name = courtForm.name.trim();
    if (!name) return notify.error('Court name is required');
    try {
      const c = await courtsApi.create({ name, code: courtForm.code || null, surface: courtForm.surface || null, venueId: value.venueId || null });
      await qc.invalidateQueries({ queryKey: ['courts'] });
      await qc.invalidateQueries({ queryKey: ['venues'] });
      setAddingCourt(false);
      setCourtForm({ name: '', code: '', surface: '' });
      onChange({ ...value, courtId: c?.id || null, courtName: c?.name || name, venueId: c?.venueId || value.venueId, venueName: value.venueName });
      notify.success('Court saved');
    } catch (e: any) { notify.error(e?.message || 'Failed to create court'); }
  };

  return (
    <div className={className}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <ComboBox
            label={allowCourt ? 'Venue' : label}
            placeholder="Venue name"
            value={value.venueName}
            onInput={(v) => onChange({ ...value, venueId: null, venueName: v })}
            onSelectOption={selectVenue}
            options={venueOptions}
            onAdd={() => { setVenueForm(f => ({ ...f, name: value.venueName || '' })); setAddingVenue(true); }}
            addLabel="Add venue"
            emptyText="No venues yet"
            testId="venue-combobox"
          />
          {addingVenue && (
            <div className="mt-2 rounded-md border border-border bg-surface-alt p-3 space-y-2">
              <div className="flex items-center justify-between"><div className="text-xs font-semibold">Add venue</div><button type="button" onClick={() => setAddingVenue(false)} className="text-fg-muted hover:text-fg"><X className="w-4 h-4" /></button></div>
              <Input placeholder="Name" value={venueForm.name} onChange={e => setVenueForm({ ...venueForm, name: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="City" value={venueForm.city} onChange={e => setVenueForm({ ...venueForm, city: e.target.value })} />
                <Input placeholder="Capacity" type="number" value={venueForm.capacity} onChange={e => setVenueForm({ ...venueForm, capacity: e.target.value })} />
              </div>
              <Input placeholder="Address" value={venueForm.address} onChange={e => setVenueForm({ ...venueForm, address: e.target.value })} />
              <div>
                <Label>Default venue type</Label>
                <select className="input-field" value={venueForm.defaultVenueType} onChange={e => setVenueForm({ ...venueForm, defaultVenueType: e.target.value })}>
                  <option value="INDOOR">Indoor</option><option value="OUTDOOR">Outdoor</option><option value="BEACH">Beach</option>
                </select>
              </div>
              <div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" onClick={() => setAddingVenue(false)}>Cancel</Button><Button type="button" size="sm" onClick={createVenue}>Save venue</Button></div>
            </div>
          )}
        </div>

        {allowCourt && (
          <div>
            <ComboBox
              label="Court"
              placeholder={value.venueId ? 'Court name' : 'Court name'}
              value={value.courtName}
              onInput={(v) => onChange({ ...value, courtId: null, courtName: v })}
              onSelectOption={selectCourt}
              options={courtOptions}
              onAdd={() => { setCourtForm(f => ({ ...f, name: value.courtName || '' })); setAddingCourt(true); }}
              addLabel="Add court"
              emptyText={value.venueId ? 'No courts for this venue yet' : 'No courts yet'}
              testId="court-combobox"
            />
            {addingCourt && (
              <div className="mt-2 rounded-md border border-border bg-surface-alt p-3 space-y-2">
                <div className="flex items-center justify-between"><div className="text-xs font-semibold">Add court</div><button type="button" onClick={() => setAddingCourt(false)} className="text-fg-muted hover:text-fg"><X className="w-4 h-4" /></button></div>
                <Input placeholder="Name" value={courtForm.name} onChange={e => setCourtForm({ ...courtForm, name: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="Code (optional)" value={courtForm.code} onChange={e => setCourtForm({ ...courtForm, code: e.target.value })} />
                  <Input placeholder="Surface (optional)" value={courtForm.surface} onChange={e => setCourtForm({ ...courtForm, surface: e.target.value })} />
                </div>
                {!value.venueId && <div className="text-[11px] text-fg-muted">Tip: select a venue first to link this court to it.</div>}
                <div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" onClick={() => setAddingCourt(false)}>Cancel</Button><Button type="button" size="sm" onClick={createCourt}>Save court</Button></div>
              </div>
            )}
          </div>
        )}
      </div>

      {showRememberToggle && (
        <label className="mt-3 inline-flex items-center gap-2 text-sm text-fg-muted">
          <input type="checkbox" checked={value.rememberVenueCourt !== false} onChange={e => onChange({ ...value, rememberVenueCourt: e.target.checked })} />
          <span>Save this venue and court for next time</span>
        </label>
      )}
    </div>
  );
}

export default VenueCourtPicker;
