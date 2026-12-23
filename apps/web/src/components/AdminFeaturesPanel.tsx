import React, { useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw, Sliders, History, AlertTriangle } from 'lucide-react';
import type { FeatureCategory } from '@sportup/shared';
import { adminApi } from '../utils/adminApi';

const FEATURE_CATEGORIES: readonly FeatureCategory[] = [
  'CORE',
  'SAFETY',
  'COMMUNITY',
  'RETENTION',
  'GROWTH',
  'PREMIUM',
];

const CATEGORY_LABELS: Record<FeatureCategory, string> = {
  CORE: 'Core',
  SAFETY: 'Safety & Privacy',
  COMMUNITY: 'Community',
  RETENTION: 'Retention',
  GROWTH: 'Growth',
  PREMIUM: 'Premium',
};

interface Props {
  onNotify: (msg: string) => void;
  onError: (err: unknown) => void;
}

export const AdminFeaturesPanel: React.FC<Props> = ({ onNotify, onError }) => {
  const [features, setFeatures] = useState<any[]>([]);
  const [presets, setPresets] = useState<Record<string, Record<string, boolean>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any | null>(null);
  const [draftRollout, setDraftRollout] = useState(100);
  const [draftAllow, setDraftAllow] = useState('');
  const [draftDeny, setDraftDeny] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<any[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminApi.listFeatures();
      setFeatures(res.data || []);
      setPresets(res.presets || null);
    } catch (err) {
      onError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<FeatureCategory, any[]>();
    for (const c of FEATURE_CATEGORIES) map.set(c, []);
    for (const f of features) {
      const list = map.get(f.category as FeatureCategory) || [];
      list.push(f);
      map.set(f.category as FeatureCategory, list);
    }
    return map;
  }, [features]);

  const handleToggle = async (flag: any) => {
    if (flag.lockedOn) return;
    const next = !flag.enabled;
    const deps: string[] = [];
    if (!next && flag.hardDependents?.length) {
      deps.push(`Hard dependents also disabled: ${flag.hardDependents.join(', ')}`);
    }
    if (!next && flag.softDependents?.length) {
      deps.push(`Soft dependents hide sub-sections: ${flag.softDependents.join(', ')}`);
    }
    const ok = window.confirm(
      `${next ? 'Enable' : 'Disable'} "${flag.label.en}"?\n${deps.join('\n')}`
    );
    if (!ok) return;
    try {
      const res = await adminApi.updateFeature(flag.key, { enabled: next });
      onNotify(
        res?.warnings?.message
          ? `Updated ${flag.key}. ${res.warnings.message}`
          : `Updated ${flag.key} to ${next ? 'ON' : 'OFF'}.`
      );
      await load();
    } catch (err) {
      onError(err);
    }
  };

  const handlePreset = async (preset: 'MINIMAL' | 'STANDARD' | 'FULL') => {
    const map = presets?.[preset];
    if (!map) return;
    const changes = features
      .filter((f) => !f.lockedOn && Boolean(map[f.key]) !== Boolean(f.enabled))
      .map((f) => `- ${f.key}: ${f.enabled ? 'ON' : 'OFF'} -> ${map[f.key] ? 'ON' : 'OFF'}`);
    const ok = window.confirm(
      `Apply ${preset} preset?\n${
        changes.length ? changes.join('\n') : 'No flags will change.'
      }`
    );
    if (!ok) return;
    try {
      await adminApi.applyFeaturePreset(preset);
      onNotify(`Applied ${preset} preset.`);
      await load();
    } catch (err) {
      onError(err);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset all feature flags to registry defaults?')) return;
    try {
      await adminApi.resetFeatures();
      onNotify('All feature flags reset to defaults.');
      await load();
    } catch (err) {
      onError(err);
    }
  };

  const openEditor = (flag: any) => {
    setEditing(flag);
    setDraftRollout(flag.rolloutPercent ?? 100);
    setDraftAllow((flag.allowUserIds || []).join(', '));
    setDraftDeny((flag.denyUserIds || []).join(', '));
    setDraftNote(flag.note || '');
  };

  const saveEditor = async () => {
    if (!editing) return;
    if (!window.confirm(`Save rollout & override changes for "${editing.key}"?`)) return;
    try {
      await adminApi.updateFeature(editing.key, {
        rolloutPercent: draftRollout,
        allowUserIds: draftAllow.split(',').map((s) => s.trim()).filter(Boolean),
        denyUserIds: draftDeny.split(',').map((s) => s.trim()).filter(Boolean),
        note: draftNote.trim() || null,
      });
      onNotify(`Saved settings for ${editing.key}.`);
      setEditing(null);
      await load();
    } catch (err) {
      onError(err);
    }
  };

  const openHistory = async (key: string) => {
    setHistoryKey(key);
    try {
      const res = await adminApi.listAuditLogs({ targetType: 'FEATURE_FLAG', limit: 50 });
      const items = (res?.data?.items || res?.data || []).filter(
        (entry: any) => entry.targetId === key || entry.targetId === 'ALL'
      );
      setHistoryItems(items);
    } catch (err) {
      onError(err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#13263B] border border-white/10 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-white mr-2">Presets:</span>
          {(['MINIMAL', 'STANDARD', 'FULL'] as const).map((preset) => (
            <button
              key={preset}
              onClick={() => handlePreset(preset)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-[#FF6B35] text-xs font-semibold text-white transition"
            >
              {preset}
            </button>
          ))}
        </div>
        <button
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-gray-300"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reset Defaults
        </button>
      </div>

      {loading ? (
        <div className="text-sm text-gray-400">Loading feature flags...</div>
      ) : (
        FEATURE_CATEGORIES.map((category) => {
          const list = grouped.get(category) || [];
          if (!list.length) return null;
          return (
            <div key={category} className="space-y-3">
              <h3 className="text-xs font-bold tracking-wider uppercase text-[#FF6B35]">
                {CATEGORY_LABELS[category]}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {list.map((flag) => (
                  <div
                    key={flag.key}
                    className="bg-[#13263B] border border-white/10 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white">{flag.label.en}</span>
                          {flag.lockedOn && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              <Lock className="w-3 h-3" /> LOCKED
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400">{flag.description}</p>
                        <div className="text-[11px] text-gray-500">
                          Key: <code className="text-gray-300">{flag.key}</code> · Rollout:{' '}
                          <span className="text-white">{flag.rolloutPercent}%</span>
                          {flag.usageCount !== null && (
                            <> · Records: <span className="text-white">{flag.usageCount}</span></>
                          )}
                        </div>
                        {(flag.hardDependents?.length > 0 || flag.softDependents?.length > 0) && (
                          <div className="flex items-start gap-1.5 text-[11px] text-amber-300">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              {flag.hardDependents?.length > 0
                                ? `Hard: ${flag.hardDependents.join(', ')}. `
                                : ''}
                              {flag.softDependents?.length > 0
                                ? `Soft: ${flag.softDependents.join(', ')}.`
                                : ''}
                            </span>
                          </div>
                        )}
                      </div>
                      <button
                        disabled={flag.lockedOn}
                        onClick={() => handleToggle(flag)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                          flag.enabled
                            ? 'bg-[#FF6B35] text-white'
                            : 'bg-white/10 text-gray-400'
                        } ${flag.lockedOn ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        {flag.enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className="flex items-center gap-3 pt-2 border-t border-white/5">
                      <button
                        onClick={() => openEditor(flag)}
                        className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
                      >
                        <Sliders className="w-3.5 h-3.5" /> Rollout & Overrides
                      </button>
                      <button
                        onClick={() => openHistory(flag.key)}
                        className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-white"
                      >
                        <History className="w-3.5 h-3.5" /> History
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}

      {editing && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-[#13263B] border border-white/10 rounded-2xl p-5 max-w-md w-full space-y-4">
            <h4 className="text-base font-bold text-white">{editing.label.en}</h4>
            <label className="block text-xs text-gray-300 space-y-1">
              <span>Rollout Percentage: {draftRollout}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={draftRollout}
                disabled={editing.lockedOn}
                onChange={(e) => setDraftRollout(Number(e.target.value))}
                className="w-full accent-[#FF6B35]"
              />
            </label>
            <label className="block text-xs text-gray-300 space-y-1">
              <span>Allow User IDs (comma-separated)</span>
              <input
                value={draftAllow}
                onChange={(e) => setDraftAllow(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B192C] border border-white/10 text-sm text-white"
              />
            </label>
            <label className="block text-xs text-gray-300 space-y-1">
              <span>Deny User IDs (comma-separated)</span>
              <input
                value={draftDeny}
                disabled={editing.lockedOn}
                onChange={(e) => setDraftDeny(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B192C] border border-white/10 text-sm text-white"
              />
            </label>
            <label className="block text-xs text-gray-300 space-y-1">
              <span>Note</span>
              <input
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B192C] border border-white/10 text-sm text-white"
              />
            </label>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg bg-white/10 text-xs font-semibold text-white"
              >
                Cancel
              </button>
              <button
                onClick={saveEditor}
                className="px-4 py-2 rounded-lg bg-[#FF6B35] text-xs font-semibold text-white"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {historyKey && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-[#13263B] border border-white/10 rounded-2xl p-5 max-w-md w-full space-y-3">
            <h4 className="text-base font-bold text-white">Change History: {historyKey}</h4>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {historyItems.length === 0 ? (
                <p className="text-xs text-gray-400">No recorded changes yet.</p>
              ) : (
                historyItems.map((h) => (
                  <div key={h.id} className="p-2.5 rounded-lg bg-[#0B192C] border border-white/5">
                    <div className="text-xs font-bold text-white">{h.action}</div>
                    <div className="text-[11px] text-gray-400">
                      {new Date(h.createdAt).toLocaleString()} · {h.admin?.email || h.adminId}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setHistoryKey(null)}
                className="px-4 py-2 rounded-lg bg-white/10 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
