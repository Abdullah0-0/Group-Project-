import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Upload, X, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { Field, ErrorNote } from '../components/ui';
import { CATEGORIES, COLORS, HANDOVER_PREFS } from '../utils/constants';
import { lostSchema, foundSchema, validateImages } from '../utils/validation';
import { useLocations } from '../hooks/useQueries';

function ColorPicker({ value = [], onChange }) {
  return <div className="flex flex-wrap gap-2" role="group" aria-label="Colors (up to 3)">{COLORS.map((c) => { const on = value.includes(c); return (
    <button type="button" key={c} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== c) : value.length < 3 ? [...value, c] : value)} className={`rounded-full border px-3 py-1 text-sm font-medium ${on ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white'}`}>{c}</button>); })}</div>;
}
function Photos({ files, setFiles, max, error, setError }) {
  const add = (list) => { const next = [...files, ...list]; const e = validateImages(next, { max }); setError(e); if (!e) setFiles(next); };
  return (
    <div><label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-white p-5 text-sm text-slate-600 hover:border-brand-500"><Upload className="h-6 w-6 text-brand-600" />Add photos (JPEG, PNG, WebP · max 5 MB each{max > 1 ? ` · up to ${max}` : ''})
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} className="sr-only" onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} /></label>
      {error && <p className="err" role="alert">{error}</p>}
      <ul className="mt-2 flex flex-wrap gap-2">{files.map((f, i) => <li key={i} className="relative"><img src={URL.createObjectURL(f)} alt={f.name} className="h-16 w-16 rounded-lg object-cover" /><button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute -right-1 -top-1 rounded-full bg-red-600 p-0.5 text-white" aria-label={`Remove ${f.name}`}><X className="h-3 w-3" /></button></li>)}</ul>
      <p className="mt-1 text-xs text-slate-500">Location data in photos is removed on upload.</p></div>
  );
}
function Shell({ title, intro, children }) { return <div className="mx-auto max-w-3xl space-y-4"><div><h1 className="text-3xl font-extrabold">{title}</h1><p className="text-sm text-slate-600">{intro}</p></div><div className="glass p-5">{children}</div></div>; }

function ReportForm({ kind }) {
  const lost = kind === 'lost';
  const { data: locs = [] } = useLocations();
  const nav = useNavigate(); const qc = useQueryClient();
  const { register, handleSubmit, control, formState: { errors } } = useForm({ resolver: zodResolver(lost ? lostSchema : foundSchema), defaultValues: { colors: [], in_possession: 'yes' } });
  const [files, setFiles] = useState([]); const [fileErr, setFileErr] = useState(null);
  const [dup, setDup] = useState(null);
  const m = useMutation({
    mutationFn: ({ v, confirm }) => { const fd = new FormData(); Object.entries(v).forEach(([k, val]) => fd.append(k, Array.isArray(val) ? JSON.stringify(val) : val ?? '')); files.forEach((f) => fd.append(lost ? 'photo' : 'photos', f)); if (confirm) fd.append('confirm_duplicate', 'true'); return api.post(`/items/${kind}`, fd); },
    onSuccess: () => { qc.invalidateQueries(); nav('/my-reports'); },
    onError: (e, vars) => { if (e.status === 409) setDup(vars.v); },
  });
  const submit = (v) => { if (!lost && files.length < 1) return setFileErr('Add at least one photo'); setDup(null); m.mutate({ v }); };
  return (
    <Shell title={lost ? 'Report lost item' : 'Report found item'} intro={lost ? 'Tell us what you lost. We search new found items for you automatically.' : 'Describe what you found. Keep identifying details in the private box so only the real owner can answer them.'}>
      <form onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><Field label="Item name" error={errors.name}><input className="input" {...register('name')} placeholder="e.g. Black leather wallet" /></Field></div>
        <Field label="Category" error={errors.category}><select className="input" {...register('category')}><option value="">Choose…</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Brand (optional)" error={errors.brand}><input className="input" {...register('brand')} /></Field>
        <div className="sm:col-span-2"><Field label="Color(s)" error={errors.colors} hint="Up to 3"><Controller control={control} name="colors" render={({ field }) => <ColorPicker {...field} />} /></Field></div>
        <div className="sm:col-span-2"><Field label={lost ? 'Description' : 'Public description'} error={errors[lost ? 'description' : 'public_description']} hint={lost ? '20–1000 characters' : 'Shown to everyone. Leave out anything only the owner would know.'}><textarea rows={4} className="input" {...register(lost ? 'description' : 'public_description')} /></Field></div>
        <Field label={lost ? 'Last seen location' : 'Found location'} error={errors.location_id}><select className="input" {...register('location_id')}><option value="">Choose…</option>{locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3"><Field label={lost ? 'Lost date' : 'Found date'} error={errors.date}><input type="date" max={new Date().toISOString().slice(0, 10)} className="input" {...register('date')} /></Field><Field label="Time (optional)"><input type="time" className="input" {...register('time')} /></Field></div>
        <div className="sm:col-span-2"><Field label={lost ? 'Photograph (optional)' : 'Photographs (1–5)'}><Photos files={files} setFiles={setFiles} max={lost ? 1 : 5} error={fileErr} setError={setFileErr} /></Field></div>
        <div className="sm:col-span-2 rounded-xl bg-amber-50 p-3"><p className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900"><ShieldAlert className="h-4 w-4" />Private details: never shown publicly. Don't enter ID, passport or card numbers.</p>
          <Field label={lost ? 'Private identifying detail (optional)' : 'Private identifying details'} error={errors.private_details}><textarea rows={3} className="input" {...register('private_details')} placeholder="e.g. a scratch on the back, what was inside, a sticker" /></Field></div>
        {!lost && <>
          <Field label="Do you still have the item?"><select className="input" {...register('in_possession')}><option value="yes">Yes, I have it</option><option value="no">No, I turned it in</option></select></Field>
          <Field label="Handover preference"><select className="input" {...register('handover_preference')}><option value="">No preference</option>{HANDOVER_PREFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <p className="sm:col-span-2 text-sm text-slate-600">After 7 days the item is handed to the admin office. You can request one 48-hour extension before the deadline.</p></>}
        <div className="sm:col-span-2 space-y-3">
          <ErrorNote error={m.error && m.error.status !== 409 ? m.error : null} />
          {dup && <div role="alert" className="rounded-xl bg-amber-100 p-3 text-sm"><b>This looks like a report you already made this week.</b><div className="mt-2 flex gap-2"><button type="button" className="btn-dark" onClick={() => { setDup(null); m.mutate({ v: dup, confirm: true }); }}>Submit anyway</button><button type="button" className="btn-ghost" onClick={() => nav('/my-reports')}>View my reports</button></div></div>}
          <button disabled={m.isPending} className="btn-primary w-full sm:w-auto">{m.isPending ? 'Submitting…' : lost ? 'Submit lost report' : 'Submit found report'}</button>
        </div>
      </form>
    </Shell>
  );
}
export const ReportLost = () => <ReportForm kind="lost" />;
export const ReportFound = () => <ReportForm kind="found" />;
