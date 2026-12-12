import {
  customizationFromPayload,
  customizationToPayload,
  normalizeTemplateCustomization,
  templateCustomizationSupport,
  type TemplatePreset,
  type TemplatePresetState,
} from '@qwesie/shared';
import { prisma } from '../config/database.js';

const SETTING_KEY = 'broadcast.templatePresets';

function asId(value: unknown, fallback: string): string {
  const s = String(value || '').trim();
  return s ? s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || fallback : fallback;
}

function sanitizePreset(input: any, index: number): TemplatePreset | null {
  const template = String(input?.template || '').trim().toUpperCase();
  if (!template) return null;
  const id = asId(input?.id, `${template}-${index + 1}`);
  const customization = input?.customization
    ? normalizeTemplateCustomization(input.customization, template)
    : customizationFromPayload(input?.payload || {}, template);
  return {
    id,
    template,
    label: String(input?.label || template).trim().slice(0, 80) || template,
    customization,
    payload: customizationToPayload(customization),
    updatedAt: input?.updatedAt ? new Date(input.updatedAt).toISOString() : new Date().toISOString(),
    createdAt: input?.createdAt ? new Date(input.createdAt).toISOString() : undefined,
  };
}

export function sanitizeTemplatePresetState(input: any): TemplatePresetState {
  const raw = input && typeof input === 'object' ? input : {};
  const presets: TemplatePreset[] = [];
  const seen = new Set<string>();
  (Array.isArray(raw.presets) ? raw.presets : []).forEach((row: any, index: number) => {
    const preset = sanitizePreset(row, index);
    if (!preset) return;
    let id = preset.id;
    let n = 1;
    while (seen.has(id)) id = `${preset.id}-${n++}`;
    seen.add(id);
    presets.push({ ...preset, id });
  });
  const active: Record<string, string | null> = {};
  const rawActive = raw.active && typeof raw.active === 'object' ? raw.active : {};
  for (const [template, id] of Object.entries(rawActive)) {
    const key = String(template || '').toUpperCase();
    if (!key) continue;
    const value = id == null ? null : String(id);
    if (value && presets.some((p) => p.template === key && p.id === value)) active[key] = value;
    else active[key] = null;
  }
  // Saving a preset without an explicit active flag makes it active for that
  // template. This keeps the designer useful without a second step.
  for (const template of new Set(presets.map((p) => p.template))) {
    if (!(template in active)) {
      const latest = presets.filter((p) => p.template === template).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      active[template] = latest?.id || null;
    }
  }
  return { version: 2, presets, active, updatedAt: raw.updatedAt || new Date().toISOString() };
}

export async function getTemplatePresetState(): Promise<TemplatePresetState> {
  try {
    const row = await (prisma as any).systemSetting.findUnique({ where: { key: SETTING_KEY } });
    return sanitizeTemplatePresetState(row?.value || {});
  } catch {
    return sanitizeTemplatePresetState({});
  }
}

export async function setTemplatePresetState(input: any): Promise<TemplatePresetState> {
  const state = sanitizeTemplatePresetState(input);
  state.updatedAt = new Date().toISOString();
  await (prisma as any).systemSetting.upsert({
    where: { key: SETTING_KEY },
    update: { value: state },
    create: { key: SETTING_KEY, value: state },
  });
  return state;
}

/** Payload of the active preset for a template, or {} when none is applied. */
export async function getActiveTemplatePresetPayload(template?: string | null): Promise<Record<string, any>> {
  const id = String(template || '').toUpperCase();
  if (!id) return {};
  const state = await getTemplatePresetState();
  const activeId = state.active[id];
  if (!activeId) return {};
  const preset = state.presets.find((p) => p.template === id && p.id === activeId);
  if (!preset) return {};
  // Re-derive from the structured object so older saved documents cannot
  // drift from the current renderer keys.
  return customizationToPayload(preset.customization);
}

/**
 * Merge the applied preset under an explicit cue payload. Explicit cue values
 * win, which keeps live data and operator choices intact.
 */
export async function mergeActiveTemplatePreset(template: string | null | undefined, payload: any): Promise<Record<string, any>> {
  const base = payload && typeof payload === 'object' && !Array.isArray(payload) ? { ...payload } : {};
  const preset = await getActiveTemplatePresetPayload(template);
  if (!Object.keys(preset).length) return base;
  // Nested objects (e.g. resolved Starting Six data) must never be clobbered.
  return { ...preset, ...base };
}

export function templateSupports(template?: string | null) {
  return templateCustomizationSupport(template);
}
