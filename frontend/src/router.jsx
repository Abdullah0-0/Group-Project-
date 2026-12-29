import { createBrowserRouter, redirect } from 'react-router-dom';
import { queryClient, meQuery } from './stores/queryClient';
import Layout from './components/Layout';
import Home from './pages/Home';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Recommendations from './pages/Recommendations';
import Browse from './pages/Browse';
import { ReportLost, ReportFound } from './pages/ReportForms';
import { MyReports, MyClaims, ClaimThread, ClaimWizard } from './pages/Claims';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import { FinderDashboard, AdminDashboard } from './pages/RoleDashboards';
import { About, Contact, Privacy, NotFound } from './pages/Static';

// Route loaders do the auth/role gate on the client for UX only; the backend enforces every permission.
const guard = (role) => async ({ request }) => {
  const user = await queryClient.ensureQueryData(meQuery);
  if (!user) {
    const url = new URL(request.url);
    const next = `${url.pathname}${url.search}`;
    throw redirect(next && next !== '/dashboard' ? `/login?next=${encodeURIComponent(next)}` : '/login');
  }
  const isAdmin = user.roles.includes('ADMIN');
  if (role === 'ADMIN' && !isAdmin) throw redirect('/dashboard');
  if (role !== 'ADMIN' && isAdmin && role !== 'ANY') throw redirect('/admin');
  if (role === 'FINDER' && !user.roles.includes('FINDER')) throw redirect('/dashboard');
  return user;
};
export const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/login', element: <Login />, loader: async () => { const u = await queryClient.ensureQueryData(meQuery); if (u) throw redirect(u.roles.includes('ADMIN') ? '/admin' : '/dashboard'); return null; } },
  { path: '/about', element: <About /> }, { path: '/contact', element: <Contact /> }, { path: '/privacy', element: <Privacy /> },
  { path: '/browse', element: <Browse /> },
  {
    element: <Layout />, loader: guard('ANY'),
    children: [
      { path: '/dashboard', element: <Dashboard />, loader: guard('STUDENT') },
      { path: '/finder', element: <FinderDashboard />, loader: guard('FINDER') },
      { path: '/admin', element: <AdminDashboard />, loader: guard('ADMIN') },
      { path: '/recommendations', element: <Recommendations />, loader: guard('STUDENT') },
      { path: '/report/lost', element: <ReportLost />, loader: guard('STUDENT') },
      { path: '/report/found', element: <ReportFound />, loader: guard('STUDENT') },
      { path: '/my-reports', element: <MyReports />, loader: guard('STUDENT') },
      { path: '/claims', element: <MyClaims />, loader: guard('STUDENT') },
      { path: '/claims/new/:itemId', element: <ClaimWizard />, loader: guard('STUDENT') },
      { path: '/claims/:claimId/messages', element: <ClaimThread /> },
      { path: '/notifications', element: <Notifications /> },
      { path: '/profile', element: <Profile /> },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
