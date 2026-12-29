import { useMemo, useState, useRef, useEffect } from 'react';
import { MapPin, Search, X, ChevronDown, Check } from 'lucide-react';
import { groupLocations, POPULAR_LOCATION_NAMES, ZONE_SHORT_LABEL } from '../utils/campusLocations';

/**
 * User-friendly searchable, zone-grouped location selector for the Peshawar campus area.
 * Works with React Hook Form (value = String(loc.id) or loc.name via valueKey).
 */
export default function LocationPicker({
  locations = [],
  value = '',
  onChange,
  valueKey = 'id',
  placeholder = 'Search KMC, KCD, Islamia College, departments, hostels…',
  showPopular = true,
  allowClear = true,
  error,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeZone, setActiveZone] = useState('ALL');
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const getVal = (loc) => String(loc[valueKey]);

  const selected = useMemo(
    () => locations.find((l) => getVal(l) === String(value)) || null,
    [locations, value, valueKey]
  );

  const popular = useMemo(() => {
    const byName = new Map(locations.map((l) => [l.name, l]));
    return POPULAR_LOCATION_NAMES.map((n) => byName.get(n)).filter(Boolean);
  }, [locations]);

  const zones = useMemo(
    () => groupLocations(locations).map(([zone]) => zone),
    [locations]
  );

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = locations.filter((loc) => {
      const z = loc.zone || '';
      if (activeZone !== 'ALL' && z !== activeZone) return false;
      if (!q) return true;
      return loc.name.toLowerCase().includes(q) || z.toLowerCase().includes(q);
    });
    return groupLocations(list);
  }, [locations, query, activeZone]);

  const choose = (loc) => {
    onChange(getVal(loc));
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={boxRef} className="relative space-y-2">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        aria-expanded={open}
        className={`input flex items-center justify-between gap-2 text-left ${
          error ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : ''
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-brand-700" strokeWidth={1.6} />
          {selected ? (
            <span className="truncate">
              <span className="font-medium text-ink">{selected.name}</span>
              {selected.zone && (
                <span className="ml-2 hidden text-xs text-slate-500 sm:inline">
                  {ZONE_SHORT_LABEL[selected.zone] || selected.zone}
                </span>
              )}
            </span>
          ) : (
            <span className="truncate text-slate-400">{placeholder}</span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {allowClear && selected && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear location"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="rounded-md p-0.5 text-slate-400 hover:bg-brand-50 hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 overflow-hidden rounded-2xl border border-ink/15 bg-white shadow-2xl">
          <div className="border-b border-ink/10 p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" strokeWidth={1.6} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type department, hostel, KMC, KCD, ICP, UET, BRT…"
                className="w-full rounded-lg border border-ink/10 bg-brand-50/50 py-2 pl-9 pr-8 text-sm outline-none focus:border-brand-600 focus:bg-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setActiveZone('ALL')}
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeZone === 'ALL' ? 'bg-brand-700 text-white' : 'bg-brand-50 text-slate-700 hover:bg-brand-100'
                }`}
              >
                All ({locations.length})
              </button>
              {zones.map((z) => (
                <button
                  type="button"
                  key={z}
                  onClick={() => setActiveZone(z)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeZone === z ? 'bg-brand-700 text-white' : 'bg-brand-50 text-slate-700 hover:bg-brand-100'
                  }`}
                >
                  {ZONE_SHORT_LABEL[z] || z}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5">
            {!filteredGroups.length ? (
              <p className="px-3 py-6 text-center text-sm text-slate-500">
                No matching campus location. Pick the nearest landmark and describe the exact spot below.
              </p>
            ) : (
              filteredGroups.map(([zone, items]) => (
                <div key={zone} className="mb-2 last:mb-0">
                  <p className="sticky top-0 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-brand-800 backdrop-blur-xs">
                    {zone}
                  </p>
                  <ul className="space-y-0.5">
                    {items.map((loc) => {
                      const isSel = getVal(loc) === String(value);
                      return (
                        <li key={getVal(loc)}>
                          <button
                            type="button"
                            onClick={() => choose(loc)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                              isSel ? 'bg-brand-100 font-medium text-brand-900' : 'text-ink hover:bg-brand-50'
                            }`}
                          >
                            <span className="truncate">{loc.name}</span>
                            {isSel && <Check className="h-4 w-4 shrink-0 text-brand-700" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {showPopular && popular.length > 0 && !open && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500">Popular:</span>
          {popular.slice(0, 6).map((loc) => {
            const active = getVal(loc) === String(value);
            return (
              <button
                type="button"
                key={getVal(loc)}
                onClick={() => onChange(getVal(loc))}
                className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  active
                    ? 'border-brand-700 bg-brand-700 text-white'
                    : 'border-ink/10 bg-white text-slate-700 hover:border-brand-600/40 hover:text-brand-800'
                }`}
              >
                {loc.name.replace(' (University of Peshawar)', '').replace(' (Main)', '').replace('Department of ', '')}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
