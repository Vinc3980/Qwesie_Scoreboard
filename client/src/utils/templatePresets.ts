export type TemplatePreset = {
  template: string;
  label?: string;
  payload?: Record<string, any>;
  updatedAt?: string;
};

const STORAGE_KEY = 'qwesie.templateDesigner.presets';

export function loadTemplatePresets(): Record<string, TemplatePreset> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}

export function getTemplatePresetPayload(template?: string | null): Record<string, any> {
  if (!template) return {};
  const p = loadTemplatePresets()[String(template).toUpperCase()];
  return (p?.payload && typeof p.payload === 'object') ? p.payload : {};
}

export function mergeTemplatePresetPayload<T extends { template?: string | null; payload?: Record<string, any> }>(cue: T): T {
  const template = cue?.template ? String(cue.template).toUpperCase() : null;
  if (!template) return cue;
  const preset = getTemplatePresetPayload(template);
  if (!preset || Object.keys(preset).length === 0) return cue;
  return { ...cue, template, payload: { ...preset, ...(cue.payload || {}) } };
}
