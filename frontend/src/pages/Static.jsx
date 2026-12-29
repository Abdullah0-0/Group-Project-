import { Link } from 'react-router-dom';
import PublicNav from '../components/PublicNav';
import { ADMIN_CONTACT } from '../utils/constants';

const Page = ({ title, children }) => (
  <div className="campus-soft min-h-screen">
    <PublicNav dark={false} />
    <main className="mx-auto max-w-3xl px-4 pb-12 sm:px-6">
      <h1 className="mb-4 mt-2 font-serif text-3xl font-semibold text-ink">{title}</h1>
      <div className="glass space-y-4 p-6 text-[15px] leading-relaxed text-slate-700">{children}</div>
    </main>
  </div>
);

export const About = () => (
  <Page title="About">
    <p>
      The University of Peshawar Campus Lost &amp; Found portal helps students, faculty, and staff report lost belongings, log items turned in across campus, and reclaim property through a verified handover process.
    </p>
    <p>
      Every ownership claim is reviewed by a campus administrator before a handover code is issued. Unclaimed found items move to the admin office after 7 days for safekeeping.
    </p>
  </Page>
);

export const Contact = () => (
  <Page title="Contact">
    <p>
      Questions about a report, claim, or handover? Email the admin office at{' '}
      <a className="font-medium text-brand-700 underline" href={`mailto:${ADMIN_CONTACT}`}>{ADMIN_CONTACT}</a>.
    </p>
  </Page>
);

export const Privacy = () => (
  <Page title="Privacy notice">
    <p>
      <b className="text-ink">What we store.</b> Your name, university email, securely hashed password, submitted reports, claims, and notifications in our campus SQLite database.
    </p>
    <p>
      <b className="text-ink">What others see.</b> Public listings only show general item details, location, and date. Contact information is withheld until a claim is approved by an administrator.
    </p>
    <p>
      <b className="text-ink">Private details.</b> Identifying details added to a found report are hidden from public search and shown only to administrators during claim verification.
    </p>
    <p>
      <b className="text-ink">Account removal.</b> You can delete your account at any time from your Profile page.
    </p>
  </Page>
);

export const NotFound = () => (
  <Page title="Page not found">
    <p>That page does not exist.</p>
    <Link to="/" className="btn-primary">Go to home</Link>
  </Page>
);
