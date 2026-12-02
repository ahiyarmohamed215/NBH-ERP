import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { dateRangePosition } from './DateRangePicker';
import FilterSelect from './FilterSelect';
import './DateRangePicker.css';
import './PurchasingAppearance.css';

const key = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parse = value => new Date(`${value.slice(0,10)}T12:00:00`);
const pad2 = n => String(n).padStart(2, '0');
const addMinutesIso = (dateStr, timeStr, offsetMinutes) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm) + offsetMinutes * 60000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}T${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`;
};
const to12Hour = hour24 => ({ isPm: hour24 >= 12, hour12: hour24 % 12 === 0 ? 12 : hour24 % 12 });
const to24Hour = (hour12, isPm) => (isPm ? (hour12 === 12 ? 12 : hour12 + 12) : (hour12 === 12 ? 0 : hour12));
const formatDisplayTime = hhmm => {
  if (!hhmm || hhmm.length < 5) return '';
  const [hh, mm] = hhmm.slice(0, 5).split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return hhmm;
  const { isPm, hour12 } = to12Hour(hh);
  return `${pad2(hour12)}:${pad2(mm)} ${isPm ? 'PM' : 'AM'}`;
};
const MINUTE_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const HOUR_OPTIONS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const formatDisplay = (value, shortYear = false) => {
  if (!value) return '';
  const d = parse(value);
  return isNaN(d.getTime())
    ? value
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: shortYear ? '2-digit' : 'numeric' });
};

export default function DatePicker({
  value,
  onChange,
  label = '',
  dialogTitle = '',
  required = false,
  disabled = false,
  placeholder = 'Select date',
  ariaLabel = 'Select date',
  className = '',
  includeTime = false,
  timeLabel = 'Departure time',
  minDateTime = '',
  referenceDateTime = '',
  shortYear = false,
}) {
  const minDate = minDateTime ? String(minDateTime).slice(0, 10) : '';
  const minTime = minDateTime && String(minDateTime).length >= 16 ? String(minDateTime).slice(11, 16) : '';
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    const initial = value ? parse(value) : (minDate ? parse(minDate) : new Date());
    return Number.isNaN(initial.getTime()) ? new Date() : initial;
  });
  const [position, setPosition] = useState({});
  const anchor = useRef(null);
  const popup = useRef(null);

  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const next = dateRangePosition(
        rect,
        {
          width: viewport?.width || window.innerWidth,
          height: viewport?.height || window.innerHeight,
          left: viewport?.offsetLeft || 0,
          top: viewport?.offsetTop || 0,
        },
        popup.current?.getBoundingClientRect().height || 360,
        320
      );
      setPosition(previous =>
        Object.keys(next).every(k => previous[k] === next[k]) ? previous : next
      );
    };

    const outside = event => {
      if (
        !anchor.current?.contains(event.target) &&
        !popup.current?.contains(event.target) &&
        !event.target?.closest?.('.modern-filter-popup')
      ) {
        setOpen(false);
      }
    };

    const escape = event => {
      if (event.key === 'Escape') {
        setOpen(false);
        anchor.current?.focus();
      }
    };

    reposition();
    popup.current?.querySelector('[data-selected="true"], [data-today="true"], .date-range-day')?.focus();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('scroll', reposition);

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reposition);
    if (popup.current) observer?.observe(popup.current);

    return () => {
      observer?.disconnect();
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('scroll', reposition);
    };
  }, [open]);

  const toggle = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    const today = key(new Date());
    const fallback = minDate && minDate > today ? parse(minDate) : new Date();
    const d = value ? parse(value) : fallback;
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    setOpen(true);
  };

  const resolveTime = (dateStr, candidate) => {
    let nextTime = candidate || '';
    if (minDate && dateStr === minDate && minTime) {
      if (!nextTime || nextTime < minTime) nextTime = minTime;
    } else if (!nextTime) {
      nextTime = '00:00';
    }
    return nextTime;
  };

  const choose = dateStr => {
    if (minDate && dateStr < minDate) return;
    onChange(includeTime ? `${dateStr}T${resolveTime(dateStr, value?.slice(11, 16))}` : dateStr);
    if (!includeTime) {
      setOpen(false);
      anchor.current?.focus();
    }
  };

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days = Array.from(
    { length: Math.ceil((offset + dayCount) / 7) * 7 },
    (_, index) => new Date(month.getFullYear(), month.getMonth(), index - offset + 1)
  );

  const todayStr = key(new Date());
  const selectedDateStr = value ? String(value).slice(0, 10) : '';
  const defaultBaseDate = minDate && minDate > todayStr ? minDate : todayStr;
  const activeTimeMin = selectedDateStr
    ? (minDate && selectedDateStr === minDate && minTime ? minTime : undefined)
    : (minDate && defaultBaseDate === minDate && minTime ? minTime : undefined);
  const prevMonthDisabled = Boolean(
    minDate &&
      `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}` <= minDate.slice(0, 7)
  );
  const todayDisabled = Boolean(minDate && todayStr < minDate);
  const modalHeading = dialogTitle || label || 'Choose date';

  return (
    <div className={`date-picker-container ${className}`.trim()} style={{ width: '100%', position: 'relative' }}>
      {label && <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#475569', marginBottom: '5px' }}>{label}</label>}
      <button
        ref={anchor}
        type="button"
        className={`date-picker-trigger erp-field ${className}`.trim()}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={toggle}
      >
        <Calendar size={15} style={{ color: '#64748b', flexShrink: 0 }} />
        <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {value ? `${formatDisplay(value, shortYear)}${includeTime && value?.slice(11,16) ? ` · ${formatDisplayTime(value.slice(11,16))}` : ''}` : <span style={{ color: '#94a3b8' }}>{placeholder}</span>}
        </span>
      </button>

      {/* Hidden input for form compatibility without summoning native browser date popup */}
      <input
        type="text"
        tabIndex={-1}
        aria-hidden="true"
        style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', border: 0 }}
        value={value || ''}
        onChange={e => onChange(e.target.value)}
      />

      {open &&
        createPortal(
          <div
            ref={popup}
            role="dialog"
            aria-label={modalHeading}
            className="date-range-popover purchasing-no-shadows"
            style={{ ...position, width: '320px', zIndex: 2600 }}
          >
            <header>
              <div>
                <h3>{dialogTitle || label || 'Select date'}</h3>
                <p aria-live="polite">
                  {value ? formatDisplay(value, shortYear) : 'Click a date on the calendar'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close date picker"
                onClick={() => {
                  setOpen(false);
                  anchor.current?.focus();
                }}
              >
                <X size={16} />
              </button>
            </header>

            <div className="date-range-month">
              <button
                type="button"
                aria-label="Previous month"
                disabled={prevMonthDisabled}
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              >
                <ChevronLeft size={17} />
              </button>
              <strong>
                {month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
              </strong>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              >
                <ChevronRight size={17} />
              </button>
            </div>

            <div className="date-range-weekdays">
              {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="date-range-days">
              {days.map(date => {
                const dateStr = key(date);
                const isSelected = value?.slice(0,10) === dateStr;
                const isToday = dateStr === todayStr;
                const outsideMonth = date.getMonth() !== month.getMonth();
                const isPastDisabled = Boolean(minDate && dateStr < minDate);
                return (
                  <button
                    key={dateStr}
                    type="button"
                    className={`date-range-day${outsideMonth ? ' outside-month' : ''}${isSelected ? ' endpoint' : ''}`}
                    aria-label={date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                    aria-pressed={isSelected}
                    aria-disabled={isPastDisabled || undefined}
                    disabled={isPastDisabled}
                    data-selected={isSelected}
                    data-today={isToday}
                    onClick={() => choose(dateStr)}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>

            {includeTime && (() => {
              const targetDate = selectedDateStr || defaultBaseDate;
              const currentTime = (value && value.length >= 16 ? value.slice(11, 16) : '') || resolveTime(targetDate, '');
              const [curHH, curMM] = currentTime.split(':').map(Number);
              const validHH = Number.isFinite(curHH) ? curHH : 0;
              const validMM = Number.isFinite(curMM) ? curMM : 0;
              const { isPm, hour12 } = to12Hour(validHH);
              const enforceMin = Boolean(minDate && targetDate === minDate && minTime);
              const [minHH, minMM] = enforceMin ? minTime.split(':').map(Number) : [0, 0];
              const amDisabled = enforceMin && minHH >= 12;
              const minuteOptions = Array.from(
                new Set([
                  ...MINUTE_STEPS,
                  ...(enforceMin ? [minMM] : []),
                  validMM,
                ])
              ).sort((a, b) => a - b);

              const applyTime = (nextHH, nextMM) => {
                let candidate = `${pad2(nextHH)}:${pad2(nextMM)}`;
                if (enforceMin && candidate < minTime) candidate = minTime;
                onChange(`${targetDate}T${candidate}`);
              };

              const applyPresetValue = nextIso => {
                if (minDateTime && nextIso < minDateTime) return;
                onChange(nextIso);
                const nextDay = parse(nextIso.slice(0, 10));
                if (!Number.isNaN(nextDay.getTime())) {
                  setMonth(new Date(nextDay.getFullYear(), nextDay.getMonth(), 1));
                }
              };

              const hasRef = Boolean(referenceDateTime && referenceDateTime.length >= 16);
              const presets = hasRef
                ? [
                    { label: '+1h', iso: addMinutesIso(referenceDateTime.slice(0, 10), referenceDateTime.slice(11, 16), 60) },
                    { label: '+2h', iso: addMinutesIso(referenceDateTime.slice(0, 10), referenceDateTime.slice(11, 16), 120) },
                    { label: '+3h', iso: addMinutesIso(referenceDateTime.slice(0, 10), referenceDateTime.slice(11, 16), 180) },
                    { label: '+4h', iso: addMinutesIso(referenceDateTime.slice(0, 10), referenceDateTime.slice(11, 16), 240) },
                    { label: '+6h', iso: addMinutesIso(referenceDateTime.slice(0, 10), referenceDateTime.slice(11, 16), 360) },
                  ]
                : [
                    { label: '06:00 AM', iso: `${targetDate}T06:00` },
                    { label: '09:00 AM', iso: `${targetDate}T09:00` },
                    { label: '11:00 AM', iso: `${targetDate}T11:00` },
                    { label: '02:00 PM', iso: `${targetDate}T14:00` },
                    { label: '04:00 PM', iso: `${targetDate}T16:00` },
                  ];

              return (
                <div className="date-picker-time">
                  <div className="date-picker-time-head">
                    <span>{timeLabel}</span>
                    {activeTimeMin && <small className="date-picker-time-min">From {formatDisplayTime(activeTimeMin)}</small>}
                  </div>
                  <div className="date-picker-time-grid">
                    <FilterSelect
                      variant="field"
                      searchable={false}
                      aria-label={`${ariaLabel} hour`}
                      value={String(hour12)}
                      selectedLabel={pad2(hour12)}
                      popupClassName="date-picker-time-popup"
                      popupStyle={{ zIndex: 2700, width: 112 }}
                      onChange={event => {
                        const nextH24 = to24Hour(Number(event.target.value), isPm);
                        applyTime(nextH24, validMM);
                      }}
                    >
                      {HOUR_OPTIONS.map(h => {
                        const h24 = to24Hour(h, isPm);
                        const hourDisabled = enforceMin && h24 < minHH;
                        return (
                          <option key={h} value={String(h)} disabled={hourDisabled}>
                            {pad2(h)} {isPm ? 'PM' : 'AM'}
                          </option>
                        );
                      })}
                    </FilterSelect>
                    <span className="date-picker-time-colon">:</span>
                    <FilterSelect
                      variant="field"
                      searchable={false}
                      aria-label={`${ariaLabel} minute`}
                      value={String(validMM)}
                      selectedLabel={pad2(validMM)}
                      popupClassName="date-picker-time-popup"
                      popupStyle={{ zIndex: 2700, width: 112 }}
                      onChange={event => applyTime(validHH, Number(event.target.value))}
                    >
                      {minuteOptions.map(m => {
                        const minOptDisabled = enforceMin && validHH === minHH && m < minMM;
                        return (
                          <option key={m} value={String(m)} disabled={minOptDisabled}>
                            {pad2(m)} min
                          </option>
                        );
                      })}
                    </FilterSelect>
                    <div className="date-picker-ampm" role="group" aria-label={`${ariaLabel} AM/PM`}>
                      <button
                        type="button"
                        disabled={amDisabled}
                        data-active={!isPm}
                        aria-pressed={!isPm}
                        onClick={() => applyTime(to24Hour(hour12, false), validMM)}
                      >
                        AM
                      </button>
                      <button
                        type="button"
                        data-active={isPm}
                        aria-pressed={isPm}
                        onClick={() => applyTime(to24Hour(hour12, true), validMM)}
                      >
                        PM
                      </button>
                    </div>
                  </div>
                  <div className="date-picker-presets" aria-label={`${ariaLabel} quick times`}>
                    {presets.map(preset => (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={Boolean(minDateTime && preset.iso < minDateTime)}
                        onClick={() => applyPresetValue(preset.iso)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="time"
                    tabIndex={-1}
                    aria-hidden="true"
                    aria-label={`${ariaLabel} time`}
                    min={activeTimeMin}
                    value={value?.slice(11, 16) || ''}
                    style={{ position: 'absolute', opacity: 0, width: 1, height: 1, padding: 0, border: 0, pointerEvents: 'none' }}
                    onChange={event => {
                      const t = event.target.value;
                      if (!t) {
                        onChange(selectedDateStr ? `${selectedDateStr}T${resolveTime(selectedDateStr, '')}` : '');
                        return;
                      }
                      const datePart = selectedDateStr || defaultBaseDate;
                      const clamped = minDate && datePart === minDate && minTime && t < minTime ? minTime : t;
                      onChange(`${datePart}T${clamped}`);
                    }}
                  />
                </div>
              );
            })()}
            <footer>
              <button
                type="button"
                disabled={todayDisabled}
                onClick={() => choose(todayStr)}
              >
                Today
              </button>
              {!required && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                    anchor.current?.focus();
                  }}
                >
                  Clear date
                </button>
              )}
              {includeTime && <button type="button" onClick={()=>{setOpen(false);anchor.current?.focus();}}>Done</button>}
            </footer>
          </div>,
          document.body
        )}
    </div>
  );
}
