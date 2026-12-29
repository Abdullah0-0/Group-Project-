import { Link } from 'react-router-dom';
import PublicNav from '../components/PublicNav';
import { ADMIN_CONTACT } from '../utils/constants';
const Page = ({ title, children }) => <div className="campus-soft min-h-screen"><PublicNav dark={false} /><main className="mx-auto max-w-3xl px-4 pb-12"><h1 className="mb-4 text-3xl font-extrabold">{title}</h1><div className="glass space-y-3 p-6 text-[15px] leading-relaxed">{children}</div></main></div>;
export const About = () => <Page title="About"><p>Campus Lost &amp; Found helps students and staff report lost items, find belongings and get them back safely.</p><p>Every claim is checked by an admin before anything is handed over. Items not claimed within 7 days move to the admin office for safekeeping.</p></Page>;
export const Contact = () => <Page title="Contact"><p>Questions about a claim or an item? Email the admin office at <a className="font-semibold text-brand-700 underline" href={`mailto:${ADMIN_CONTACT}`}>{ADMIN_CONTACT}</a>.</p></Page>;
export const Privacy = () => <Page title="Privacy Notice">
  <p><b>What we store.</b> Your name, email address and profile picture (when provided by Google). Authentication credentials are managed securely by Supabase Auth.</p>
  <p><b>What others see.</b> Finders see your name and email address only after your claim is approved. You see the finder's first name and the item details, never contact details before approval.</p>
  <p><b>Private details.</b> Identifying details you add to a report are encrypted and shown only to admins during claim review.</p>
  <p><b>Messages.</b> Claim messages are visible to the two participants and to admins.</p>
  <p><b>Retention.</b> Closed items and completed claims are anonymized after 90–180 days. You can delete your account at any time from Profile; your data is anonymized within 30 days.</p></Page>;
export const NotFound = () => <Page title="Page not found"><p>That page doesn't exist.</p><Link to="/" className="btn-primary">Go to home</Link></Page>;
