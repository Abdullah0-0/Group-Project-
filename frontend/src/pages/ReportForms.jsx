import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, X, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { Field, ErrorNote } from '../components/ui';
import LocationPicker from '../components/LocationPicker';
import { CATEGORIES, COLORS, HANDOVER_PREFS } from '../utils/constants';
import { lostSchema, foundSchema, validateImages } from '../utils/validation';
import { useLocations } from '../hooks/useQueries';

function ColorPicker({ value = [], onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colors (up to 3)">
      {COLORS.map((c) => {
        const on = value.includes(c);
        return (
          <button
            type="button"
            key={c}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== c) : value.length < 3 ? [...value, c] : value)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              on
                ? 'border-brand-700 bg-brand-700 text-white'
                : 'border-ink/15 bg-white text-slate-700 hover:border-brand-600/40'
            }`}
          >
            {c}
          </button>
        );
      })}
    </div>
  );
}

function Photos({ files, setFiles, max, error, setError }) {
  const [dragging, setDragging] = useState(false);
  const add = (list) => {
    const next = [...files, ...list];
    const e = validateImages(next, { max });
    setError(e);
    if (!e) setFiles(next);
  };

  return (
    <div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add([...e.dataTransfer.files]);
        }}
        className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed p-6 text-center text-sm transition-colors ${
          dragging
            ? 'border-brand-600 bg-brand-50 text-brand-800'
            : error
              ? 'border-red-300 bg-red-50/40 text-red-700'
              : 'border-ink/15 bg-white text-slate-600 hover:border-brand-500'
        }`}
      >
        <Upload className="h-6 w-6 text-brand-700" strokeWidth={1.6} />
        <span className="font-medium text-ink">Click to upload or drag photos here</span>
        <span className="text-xs text-slate-500">
          JPEG, PNG, or WebP · max 5 MB each{max > 1 ? ` · up to ${max} photos` : ''}
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple={max > 1}
          className="sr-only"
          onChange={(e) => {
            add([...e.target.files]);
            e.target.value = '';
          }}
        />
      </label>
      {error && <p className="err" role="alert">{error}</p>}
      {files.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="relative">
              <img src={URL.createObjectURL(f)} alt={f.name} className="h-16 w-16 rounded-lg object-cover ring-1 ring-ink/10" />
              <button
                type="button"
                onClick={() => setFiles(files.filter((_, j) => j !== i))}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-red-600 p-0.5 text-white shadow"
                aria-label={`Remove ${f.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SectionHeading({ step, title, hint }) {
  return (
    <div className="sm:col-span-2 flex items-start gap-3 border-t border-ink/10 pt-5 first:border-t-0 first:pt-0">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-semibold tabular-nums text-brand-800">
        {step}
      </span>
      <div>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

function Shell({ kind, title, intro, children }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-ink">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">{intro}</p>
        </div>
        <div className="glass inline-flex p-1 text-xs font-medium">
          <Link
            to="/report/lost"
            className={`rounded-lg px-3 py-1.5 transition-colors ${kind === 'lost' ? 'bg-brand-700 text-white' : 'text-slate-600 hover:text-ink'}`}
          >
            I lost an item
          </Link>
          <Link
            to="/report/found"
            className={`rounded-lg px-3 py-1.5 transition-colors ${kind === 'found' ? 'bg-brand-700 text-white' : 'text-slate-600 hover:text-ink'}`}
          >
            I found an item
          </Link>
        </div>
      </div>
      <div className="glass p-5 sm:p-6">{children}</div>
    </div>
  );
}

function ReportForm({ kind }) {
  const lost = kind === 'lost';
  const today = new Date().toISOString().slice(0, 10);
  const { data: locs = [] } = useLocations();
  const nav = useNavigate();
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(lost ? lostSchema : foundSchema),
    defaultValues: { colors: [], in_possession: 'yes', date: today, location_id: '', location_detail: '' },
  });
  const [files, setFiles] = useState([]);
  const [fileErr, setFileErr] = useState(null);
  const [dup, setDup] = useState(null);

  const m = useMutation({
    mutationFn: ({ v, confirm }) => {
      const fd = new FormData();
      Object.entries(v).forEach(([k, val]) => fd.append(k, Array.isArray(val) ? JSON.stringify(val) : val ?? ''));
      files.forEach((f) => fd.append(lost ? 'photo' : 'photos', f));
      if (confirm) fd.append('confirm_duplicate', 'true');
      return api.post(`/items/${kind}`, fd);
    },
    onSuccess: () => {
      qc.invalidateQueries();
      nav('/my-reports');
    },
    onError: (e, vars) => {
      if (e.status === 409) setDup(vars.v);
    },
  });

  const submit = (v) => {
    if (!lost && files.length < 1) {
      setFileErr('Add at least one clear photo so the owner can recognize the item');
      return;
    }
    setDup(null);
    m.mutate({ v });
  };

  return (
    <Shell
      kind={kind}
      title={lost ? 'Report lost item' : 'Report found item'}
      intro={
        lost
          ? 'Share where you last saw it anywhere in the Peshawar campus area — we match new found items automatically.'
          : 'Log what you found across UoP, KMC, KCD, Islamia College, UET, or Agriculture University so the rightful owner can claim it.'
      }
    >
      <form onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2" noValidate>
        <SectionHeading step={1} title="Item details" hint="Give a clear name, category, and colors so search matches accurately." />
        <div className="sm:col-span-2">
          <Field label="Item name" error={errors.name}>
            <input className="input" {...register('name')} placeholder="e.g. Black leather wallet, Silver Casio watch" />
          </Field>
        </div>
        <Field label="Category" error={errors.category}>
          <select className="input" {...register('category')}>
            <option value="">Choose category…</option>
            {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="Brand (optional)" error={errors.brand}>
          <input className="input" {...register('brand')} placeholder="e.g. Apple, HP, Casio" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Color(s)" error={errors.colors} hint="Select up to 3 colors">
            <Controller control={control} name="colors" render={({ field }) => <ColorPicker {...field} />} />
          </Field>
        </div>

        <SectionHeading step={2} title="Where & when" hint="Search by department, hostel, KMC, KCD, Islamia College, UET, or BRT station." />
        <div className="sm:col-span-2">
          <Field label={lost ? 'Last seen location' : 'Found location'} error={errors.location_id}>
            <Controller
              control={control}
              name="location_id"
              render={({ field }) => (
                <LocationPicker
                  locations={locs}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.location_id}
                />
              )}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field
            label="Exact spot or landmark (optional)"
            error={errors.location_detail}
            hint="Helps pinpoint the item (e.g. 2nd floor reading hall, bench near canteen, Gate #2 security desk)."
          >
            <input
              className="input"
              {...register('location_detail')}
              placeholder="Room number, floor, bench, or nearby gate"
            />
          </Field>
        </div>
        <Field label={lost ? 'Date lost' : 'Date found'} error={errors.date}>
          <input type="date" max={today} className="input" {...register('date')} />
        </Field>
        <Field label="Approximate time (optional)">
          <input type="time" className="input" {...register('time')} />
        </Field>

        <SectionHeading step={3} title="Description & photo" hint="Keep secret ownership clues strictly inside the private box below." />
        <div className="sm:col-span-2">
          <Field
            label={lost ? 'Description' : 'Public description'}
            error={errors[lost ? 'description' : 'public_description']}
            hint={lost ? '20–1000 characters' : 'Visible to everyone. Leave out marks or contents only the owner knows.'}
          >
            <textarea
              rows={3}
              className="input"
              {...register(lost ? 'description' : 'public_description')}
              placeholder={
                lost
                  ? 'Describe the item shape, cover, case, or anything noticeable.'
                  : 'Describe the item generally without revealing secret identifying clues.'
              }
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={lost ? 'Photograph (optional)' : 'Photographs (1–5)'}>
            <Photos files={files} setFiles={setFiles} max={lost ? 1 : 5} error={fileErr} setError={setFileErr} />
          </Field>
        </div>

        <div className="sm:col-span-2 rounded-xl border border-accent-500/20 bg-accent-50 p-4">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-accent-700">
            <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.6} />
            Private identifying details (hidden from public — only admins see this during claim review)
          </p>
          <Field
            label={lost ? 'Private clue (optional)' : 'Private identifying details (required)'}
            error={errors.private_details}
            hint="Do not enter CNIC, passport, or bank card numbers."
          >
            <textarea
              rows={2}
              className="input"
              {...register('private_details')}
              placeholder="e.g. sticker on back, small scratch, contents inside the pocket"
            />
          </Field>
        </div>

        {!lost && (
          <>
            <Field label="Do you still have the item?">
              <select className="input" {...register('in_possession')}>
                <option value="yes">Yes, I am holding it safely</option>
                <option value="no">No, I handed it in</option>
              </select>
            </Field>
            <Field label="Handover preference">
              <select className="input" {...register('handover_preference')}>
                <option value="">No preference</option>
                {HANDOVER_PREFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <p className="sm:col-span-2 text-xs text-slate-600">
              Items unclaimed after 7 days are transferred to the University of Peshawar admin office for safekeeping.
            </p>
          </>
        )}

        <div className="sm:col-span-2 space-y-3 border-t border-ink/10 pt-4">
          <ErrorNote error={m.error && m.error.status !== 409 ? m.error : null} />
          {dup && (
            <div role="alert" className="rounded-xl border border-accent-500/25 bg-accent-100 p-3.5 text-sm">
              <b className="text-ink">This looks similar to a report you already submitted this week.</b>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="button" className="btn-dark" onClick={() => { setDup(null); m.mutate({ v: dup, confirm: true }); }}>
                  Submit anyway
                </button>
                <button type="button" className="btn-ghost" onClick={() => nav('/my-reports')}>
                  View my reports
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={1.6} />
              Matches are checked automatically across the whole campus.
            </span>
            <button disabled={m.isPending} className="btn-primary w-full px-6 py-2.5 sm:w-auto">
              {m.isPending ? 'Submitting…' : lost ? 'Submit lost report' : 'Submit found report'}
            </button>
          </div>
        </div>
      </form>
    </Shell>
  );
}

export const ReportLost = () => <ReportForm kind="lost" />;
export const ReportFound = () => <ReportForm kind="found" />;
