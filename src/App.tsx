import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';

const Experience = lazy(() => import('./experience/Experience'));
const Admin = lazy(() => import('./routes/admin/Admin'));
const Projector = lazy(() => import('./routes/Projector'));
const Pass = lazy(() => import('./routes/Pass'));

function Loading() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-midnight">
      <p className="font-script text-4xl text-champagne/80">A Night in Paris…</p>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/projector" element={<Projector />} />
        <Route path="/pass" element={<Pass />} />
        <Route path="*" element={<Experience />} />
      </Routes>
    </Suspense>
  );
}
