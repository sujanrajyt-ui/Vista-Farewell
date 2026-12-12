import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';

import { TowerLoader as Loading } from './components/TowerLoader';

const Experience = lazy(() => import('./experience/Experience'));
const Admin = lazy(() => import('./routes/admin/Admin'));
const Projector = lazy(() => import('./routes/Projector'));
const Pass = lazy(() => import('./routes/Pass'));
const Hunt = lazy(() => import('./routes/Hunt'));
const Profile = lazy(() => import('./routes/Profile'));
const Wordle = lazy(() => import('./routes/Wordle'));
const Bingo = lazy(() => import('./routes/Bingo'));
const TimeCapsule = lazy(() => import('./routes/TimeCapsule'));
const Passport = lazy(() => import('./routes/Passport'));
const Photobooth = lazy(() => import('./routes/Photobooth'));
const Hidden = lazy(() => import('./routes/Hidden'));
const Unofficial = lazy(() => import('./routes/Unofficial'));

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/projector" element={<Projector />} />
        <Route path="/pass" element={<Pass />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/wordle" element={<Wordle />} />
        <Route path="/bingo" element={<Bingo />} />
        <Route path="/time-capsule" element={<TimeCapsule />} />
        <Route path="/passport" element={<Passport />} />
        <Route path="/photobooth" element={<Photobooth />} />
        <Route path="/hidden" element={<Hidden />} />
        <Route path="/unofficial-awards" element={<Unofficial />} />
        <Route path="/batchmate-hunt" element={<Hunt />} />
        <Route path="*" element={<Experience />} />
      </Routes>
    </Suspense>
  );
}
