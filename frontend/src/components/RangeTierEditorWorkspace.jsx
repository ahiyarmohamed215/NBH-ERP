import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, LoaderCircle, Sliders, Save, Plus, Trash2 } from 'lucide-react';
import CustomerRangeBadge from './CustomerRangeBadge';
import StatusBadge from './StatusBadge';
import './SupplierEditorModal.css';
import './AllocationWorkspace.css';
import './RangeTierEditorWorkspace.css';
import '../views/CustomersHub.css';

export function buildAutoTierMeta(index) {
  const tierNumber = Number(index) + 1;
  return {
    displayOrder: tierNumber,
    rangeCode: `RANGE_${tierNumber}`,
    name: `Range ${tierNumber}`,
  };
}

export function rangeThresholdBounds(ranges = [], editing = null) {
  const isBaseline = Boolean(editing && (editing.rangeCode === 'RANGE_0' || editing.displayOrder === 0));
  if (isBaseline) return { isBaseline: true, prevTier: null, nextTier: null, minThreshold: 0 };

  const ordered = (ranges || [])
    .filter((r) => r && !r.deleted && !r.isDeleted && !r.draft && r.status !== 'DRAFT' && r.minSpend != null && r.minSpend !== '')
    .sort((a, b) => {
      const orderA = a.displayOrder ?? 0;
      const orderB = b.displayOrder ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return Number(a.minSpend) - Number(b.minSpend);
    });

  let prevTier = null;
  let nextTier = null;
  if (!editing) {
    prevTier = ordered.reduce(
      (highest, tier) => (!highest || Number(tier.minSpend) >= Number(highest.minSpend) ? tier : highest),
      null
    );
  } else {
    const currentIndex = ordered.findIndex((r) => String(r.id) === String(editing.id));
    if (currentIndex !== -1) {
      prevTier = currentIndex > 0 ? ordered[currentIndex - 1] : null;
      nextTier = currentIndex < ordered.length - 1 ? ordered[currentIndex + 1] : null;
    } else {
      const others = ordered.filter((r) => String(r.id) !== String(editing.id));
      prevTier = others.reduce(
        (highest, tier) => (!highest || Number(tier.minSpend) >= Number(highest.minSpend) ? tier : highest),
        null
      );
    }
  }

  const minThreshold = prevTier ? Math.floor(Number(prevTier.minSpend)) + 1 : 0;
  return { isBaseline: false, prevTier, nextTier, minThreshold };
}

export const formatThreshold = (value) => {
  const text = String(value ?? '').trim();
  const amount = Number(text);
  if (!text || Number.isNaN(amount)) return '—';
  return `LKR ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export function validateRangeSetTiers(tiers = [], options = {}) {
  const draft = Boolean(options?.draft);
  const rowErrors = {};
  let generalError = '';

  if (!Array.isArray(tiers) || tiers.length === 0) {
    generalError = draft
      ? 'Click the + icon to add at least one range before saving a draft.'
      : 'Click the + icon to add at least one range before saving.';
    return { rowErrors, generalError, valid: false };
  }

  let prevAmount = 0;
  let prevTierNumber = 0;
  tiers.forEach((tier, index) => {
    const meta = buildAutoTierMeta(index);
    const spendText = String(tier?.minSpend ?? '').trim();
    if (!spendText) {
      if (!draft) {
        rowErrors[index] = `${meta.name} threshold is required`;
      }
      return;
    }
    const spend = Number(spendText);
    if (Number.isNaN(spend) || spend <= 0) {
      rowErrors[index] = `${meta.name} threshold must be greater than LKR 0.00`;
      return;
    }
    if (prevTierNumber > 0 && spend <= prevAmount) {
      const prevMeta = buildAutoTierMeta(prevTierNumber - 1);
      rowErrors[index] = `${meta.name} threshold must be higher than ${prevMeta.name} (${formatThreshold(prevAmount)})`;
      return;
    }
    prevAmount = spend;
    prevTierNumber = index + 1;
  });

  const valid = !generalError && Object.keys(rowErrors).length === 0;
  return { rowErrors, generalError, valid };
}

const initialRowsFromSet = (editingSet) => {
  if (!editingSet || !Array.isArray(editingSet.tiers)) return [];
  return [...editingSet.tiers]
    .sort((a, b) => Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0))
    .map((tier, idx) => ({
      localKey: `tier-${tier.id || idx}-${idx}`,
      minSpend: tier.minSpend != null ? String(tier.minSpend) : '',
      description: tier.description || '',
    }));
};

const initialNameFromSet = (editingSet) => {
  const raw = String(editingSet?.name || '').trim();
  const code = String(editingSet?.setCode || '').trim();
  if (raw && raw !== code) return raw;
  return editingSet?.id && !(editingSet?.draft || editingSet?.status === 'DRAFT') ? 'Monthly Range' : '';
};

export default function RangeTierEditorWorkspace({
  editing,
  saving = false,
  onClose,
  onSubmit,
}) {
  const [name, setName] = useState(() => initialNameFromSet(editing));
  const [nameError, setNameError] = useState('');
  const [tiers, setTiers] = useState(() => initialRowsFromSet(editing));
  const [rowErrors, setRowErrors] = useState({});
  const [generalError, setGeneralError] = useState('');
  const [focusIndex, setFocusIndex] = useState(null);
  const nameInputRef = useRef(null);
  const thresholdRefs = useRef([]);
  const listRef = useRef(null);
  const keySeqRef = useRef(0);

  useEffect(() => {
    setName(initialNameFromSet(editing));
    setNameError('');
    setTiers(initialRowsFromSet(editing));
    setRowErrors({});
    setGeneralError('');
    setFocusIndex(null);
  }, [editing]);

  useEffect(() => {
    const previous = document.activeElement;
    nameInputRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    if (focusIndex != null) {
      if (listRef.current) {
        listRef.current.scrollTop = 0;
      }
      if (thresholdRefs.current[focusIndex]) {
        thresholdRefs.current[focusIndex].focus();
      }
      setFocusIndex(null);
    }
  }, [focusIndex, tiers.length]);

  const reversedTierEntries = useMemo(
    () => tiers.map((tier, index) => ({ tier, index })).reverse(),
    [tiers]
  );

  const previewBadgeRanges = useMemo(() => ([
    { rangeCode: 'RANGE_0', name: 'Range 0', minSpend: 0, isActive: true },
    ...tiers.map((tier, idx) => {
      const meta = buildAutoTierMeta(idx);
      const parsed = Number(tier.minSpend);
      return {
        rangeCode: meta.rangeCode,
        name: meta.name,
        minSpend: Number.isFinite(parsed) && parsed > 0 ? parsed : (idx + 1),
        isActive: true,
      };
    }),
  ]), [tiers]);

  const addRangeRow = () => {
    const nextIdx = tiers.length;
    keySeqRef.current += 1;
    setTiers((prev) => [
      ...prev,
      {
        localKey: `new-tier-${keySeqRef.current}-${Date.now()}`,
        minSpend: '',
        description: '',
      },
    ]);
    setGeneralError('');
    setFocusIndex(nextIdx);
  };

  const removeRangeRow = (indexToRemove) => {
    setTiers((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setRowErrors({});
    setGeneralError('');
  };

  const isEditing = Boolean(editing?.id);
  const isDraft = Boolean(editing?.draft || editing?.status === 'DRAFT');
  const isSetActive = !isDraft && Boolean(editing?.isActive || editing?.status === 'ACTIVE');
  const editorStatus = isDraft ? 'DRAFT' : isSetActive ? 'ACTIVE' : 'INACTIVE';
  const canSaveDraft = Boolean(name.trim() || tiers.length > 0);

  const updateRowField = (index, field, value) => {
    setTiers((prev) => {
      const next = prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row));
      if (field === 'minSpend') {
        const result = validateRangeSetTiers(next, { draft: isDraft });
        setRowErrors((current) => {
          const updated = { ...current };
          Object.keys(updated).forEach((k) => {
            if (!result.rowErrors[k]) delete updated[k];
          });
          if (result.rowErrors[index]) updated[index] = result.rowErrors[index];
          return updated;
        });
      }
      return next;
    });
    setGeneralError('');
  };

  const submitWithMode = (draftRequested = false) => {
    if (saving) return;
    const effectiveDraft = isEditing ? (isDraft && Boolean(draftRequested)) : Boolean(draftRequested);
    const trimmedName = name.trim();

    let nextNameError = '';
    if (!effectiveDraft && trimmedName.length < 2) {
      nextNameError = 'Range name must be at least 2 characters';
    } else if (trimmedName.length > 120) {
      nextNameError = 'Range name must be 120 characters or fewer';
    }
    setNameError(nextNameError);

    if (effectiveDraft && !trimmedName && tiers.length === 0) {
      setGeneralError('Enter a range name or add at least one range level before saving a draft.');
      nameInputRef.current?.focus();
      return;
    }

    const skipTierCheckForNameOnlyDraft = effectiveDraft && tiers.length === 0 && Boolean(trimmedName);
    const validation = skipTierCheckForNameOnlyDraft
      ? { rowErrors: {}, generalError: '', valid: true }
      : validateRangeSetTiers(tiers, { draft: effectiveDraft });
    setRowErrors(validation.rowErrors);
    setGeneralError(validation.generalError);
    if (nextNameError || !validation.valid) {
      if (nextNameError) {
        nameInputRef.current?.focus();
      } else {
        const firstErrIdx = Object.keys(validation.rowErrors)[0];
        if (firstErrIdx != null) {
          thresholdRefs.current[Number(firstErrIdx)]?.focus();
        }
      }
      return;
    }

    onSubmit({
      name: trimmedName || null,
      draft: effectiveDraft,
      tiers: tiers.map((tier) => {
        const trimmed = String(tier.minSpend ?? '').trim();
        return {
          minSpend: trimmed ? Number(trimmed) : null,
          description: String(tier.description || '').trim(),
        };
      }),
    });
  };

  const handleSubmit = (event) => {
    if (event) event.preventDefault();
    submitWithMode(false);
  };

  return (
    <div className="supplier-workspace-shell purchasing-no-shadows customer-workspace-shell">
      <div
        className="allocation-workspace supplier-editor supplier-workspace customer-editor range-tier-editor"
        role="region"
        aria-labelledby="range-tier-editor-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !saving) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="allocation-workspace-header">
          <div className="allocation-workspace-title">
            <span className="allocation-title-icon">
              <Sliders size={23} />
            </span>
            <div>
              <h2 className="erp-dialog-title" id="range-tier-editor-title">
                {isEditing ? 'Edit Range' : 'Create Range'}
              </h2>
              <p>
                {isEditing
                  ? `${editing.setCode} · ${editorStatus}`
                  : 'Add ranges one by one with + (Save Draft to finish later, or Save Range as Inactive)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close allocation-header-close"
            aria-label="Close create range page"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form noValidate onSubmit={handleSubmit} aria-busy={saving}>
          <div className="allocation-workspace-body range-set-workspace-body">
            <fieldset disabled={saving} className="range-builder-panel">
              <label className="supplier-editor-field range-set-name-field" htmlFor="range-set-name">
                <span>
                  Range Name{!isDraft && <span className="supplier-required"> *</span>}
                </span>
                <input
                  ref={nameInputRef}
                  className={`erp-field${nameError ? ' is-invalid' : ''}`}
                  id="range-set-name"
                  name="name"
                  type="text"
                  maxLength={120}
                  value={name}
                  placeholder="e.g. 2026 Retail Monthly Targets"
                  aria-invalid={Boolean(nameError)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (nameError && val.trim().length >= 2) {
                      setNameError('');
                    }
                    setGeneralError('');
                  }}
                />
                {nameError && (
                  <small className="supplier-field-error" role="alert">
                    {nameError}
                  </small>
                )}
              </label>

              <div className="range-builder-header">
                <div className="range-builder-header-copy">
                  <h3>Range Levels</h3>
                  <p>Add each spending level using + — newest level shows at the top.</p>
                </div>
                <button
                  type="button"
                  className="range-builder-add-btn"
                  onClick={addRangeRow}
                  aria-label="Add range tier"
                  title={`Add Range ${tiers.length + 1}`}
                >
                  <Plus size={16} /> Add Range {tiers.length + 1}
                </button>
              </div>

              {generalError && (
                <div className="supplier-field-error" role="alert" style={{ padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca' }}>
                  {generalError}
                </div>
              )}

              {tiers.length === 0 ? (
                <div className="range-builder-empty" data-testid="range-builder-empty">
                  <button
                    type="button"
                    className="range-builder-empty-icon"
                    onClick={addRangeRow}
                    aria-label="Add first range"
                    title="Click + to add Range 1"
                  >
                    <Plus size={22} />
                  </button>
                  <h4>No ranges added yet</h4>
                  <p>
                    Every range automatically starts from implicit <strong>Range 0 (LKR 0.00)</strong>. Click the{' '}
                    <strong>+</strong> button to add <strong>Range 1</strong>, <strong>Range 2</strong>, and more.
                  </p>
                </div>
              ) : (
                <div ref={listRef} className="range-builder-list">
                  {reversedTierEntries.map(({ tier, index }) => {
                    const meta = buildAutoTierMeta(index);
                    const prevMeta = index > 0 ? buildAutoTierMeta(index - 1) : null;
                    const prevSpend = index > 0 ? Number(tiers[index - 1].minSpend) : 0;
                    const err = rowErrors[index];

                    return (
                      <div key={tier.localKey} className={`range-builder-row${err ? ' has-error' : ''}`}>
                        <div className="range-builder-auto">
                          <CustomerRangeBadge
                            name={meta.name}
                            code={meta.rangeCode}
                            ranges={previewBadgeRanges}
                          />
                        </div>

                        <label className="supplier-editor-field" htmlFor={`range-tier-threshold-${index}`}>
                          <span>
                            Threshold (LKR){!isDraft && <span className="supplier-required"> *</span>}
                          </span>
                          <input
                            ref={(el) => {
                              thresholdRefs.current[index] = el;
                            }}
                            className="erp-field"
                            id={`range-tier-threshold-${index}`}
                            name={`tiers[${index}].minSpend`}
                            type="number"
                            step="0.01"
                            min={prevSpend > 0 ? String(Math.floor(prevSpend) + 1) : '0.01'}
                            value={tier.minSpend}
                            aria-invalid={Boolean(err)}
                            placeholder={prevMeta && Number(prevSpend) > 0 ? `> ${prevSpend.toLocaleString()}` : 'e.g. 50000'}
                            title={
                              prevMeta && Number(prevSpend) > 0
                                ? `Must be higher than ${prevMeta.name} (${formatThreshold(prevSpend)})`
                                : isDraft
                                ? 'Optional while draft; required above LKR 0.00 to save'
                                : 'Must be above LKR 0.00'
                            }
                            onChange={(e) => updateRowField(index, 'minSpend', e.target.value)}
                            style={{ fontWeight: 600 }}
                          />
                          {err && (
                            <small className="supplier-field-error" role="alert">
                              {err}
                            </small>
                          )}
                        </label>

                        <label className="supplier-editor-field" htmlFor={`range-tier-description-${index}`}>
                          <span>Description</span>
                          <input
                            className="erp-field"
                            id={`range-tier-description-${index}`}
                            name={`tiers[${index}].description`}
                            type="text"
                            maxLength={255}
                            value={tier.description}
                            placeholder={`Notes for ${meta.name}...`}
                            onChange={(e) => updateRowField(index, 'description', e.target.value)}
                          />
                        </label>

                        <button
                          type="button"
                          className="erp-table-icon-action range-builder-remove"
                          data-tone="danger"
                          onClick={() => removeRangeRow(index)}
                          aria-label={`Remove ${meta.name}`}
                          title={`Remove ${meta.name}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </fieldset>

            <aside className="allocation-receipt allocation-inline-review range-summary-fixed" aria-label="Range summary">
              <div className="allocation-receipt-heading">
                <span className="allocation-receipt-symbol">
                  <Sliders size={23} />
                </span>
                <h3>Range summary</h3>
                <p>Only one created range is active at a time.</p>
              </div>
              <div className="allocation-receipt-section">
                <h4>Range details</h4>
                <dl>
                  <div>
                    <dt>Range name</dt>
                    <dd>{name.trim() || 'Untitled range'}</dd>
                  </div>
                  <div>
                    <dt>Range code</dt>
                    <dd>{editing?.setCode || 'Auto-generated'}</dd>
                  </div>
                  {isEditing && (
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <StatusBadge status={editorStatus} label={editorStatus} title={`Status: ${editorStatus}`} />
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Levels added</dt>
                    <dd>{tiers.length} {tiers.length === 1 ? 'range' : 'ranges'}</dd>
                  </div>
                </dl>
              </div>
              <div className="allocation-receipt-section range-summary-ladder-section">
                <h4>Threshold progression</h4>
                <div className="range-summary-ladder">
                  {reversedTierEntries.map(({ tier, index }) => {
                    const meta = buildAutoTierMeta(index);
                    return (
                      <div key={tier.localKey} className="range-summary-ladder-item">
                        <div className="range-summary-ladder-left">
                          <CustomerRangeBadge
                            name={meta.name}
                            code={meta.rangeCode}
                            ranges={previewBadgeRanges}
                          />
                        </div>
                        <span className="range-summary-ladder-amount">
                          {formatThreshold(tier.minSpend)}
                        </span>
                      </div>
                    );
                  })}
                  <div className="range-summary-ladder-item is-base">
                    <div className="range-summary-ladder-left">
                      <CustomerRangeBadge
                        name="Range 0"
                        code="RANGE_0"
                        ranges={previewBadgeRanges}
                      />
                    </div>
                    <span className="range-summary-ladder-amount">LKR 0.00</span>
                  </div>
                </div>
              </div>
            </aside>
          </div>

          <footer className="allocation-workspace-actions">
            <span>
              {isDraft
                ? 'Save Draft to finish later, or Save Range as Inactive.'
                : isSetActive
                ? 'Active range updates apply immediately across POS and monthly summaries.'
                : !isEditing
                ? 'Save Draft to finish later, or Save Range (starts Inactive; activate one at a time).'
                : 'Saved ranges start Inactive. Activate any one range from the table when ready.'}
            </span>
            <div>
              <button
                type="button"
                className="allocation-secondary"
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </button>
              {(!isEditing || isDraft) && (
                <button
                  type="button"
                  className="allocation-secondary"
                  disabled={saving || !canSaveDraft}
                  onClick={() => submitWithMode(true)}
                >
                  Save Draft
                </button>
              )}
              <button
                type="submit"
                className="allocation-primary"
                disabled={saving || tiers.length === 0}
              >
                {saving ? (
                  <LoaderCircle size={15} className="supplier-editor-spinner" />
                ) : (
                  <Save size={15} />
                )}
                {saving ? 'Saving...' : isDraft ? 'Save Range' : isEditing ? 'Update Range' : 'Save Range'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
