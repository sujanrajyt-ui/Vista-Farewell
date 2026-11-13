import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';

import { TowerLoader as Loading } from './components/TowerLoader';

const Experience = lazy(() => import('./experience/Experience'));
const Admin = lazy(() => import('./routes/admin/Admin'));
const Projector = lazy(() => import('./routes/Projector'));
const Pass = lazy(() => import('./routes/Pass'));
const Hunt = lazy(() => import('./routes/Hunt'));
const Profile = lazy(() => import('./routes/Profile'));

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/projector" element={<Projector />} />
        <Route path="/pass" element={<Pass />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/batchmate-hunt" element={<Hunt />} />
        <Route path="*" element={<Experience />} />
      </Routes>
    </Suspense>
  );
}
