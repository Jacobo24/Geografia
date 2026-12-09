import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { Home } from './screens/Home';
import { CategoryScreen } from './screens/CategoryScreen';
import { SubcategoryScreen } from './screens/SubcategoryScreen';
import { SetupScreen } from './screens/SetupScreen';
import { ResultsScreen } from './screens/ResultsScreen';
import { ChallengeScreen } from './screens/ChallengeScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { UpdatePrompt } from './components/UpdatePrompt';
import { Loading, Page, TopBar } from './components/ui';

// Las pantallas con mapa cargan MapLibre bajo demanda para que el inicio abra rápido.
const PlayScreen = lazy(() => import('./screens/PlayScreen').then((m) => ({ default: m.PlayScreen })));
const LearnScreen = lazy(() => import('./screens/LearnScreen').then((m) => ({ default: m.LearnScreen })));
const ExploreScreen = lazy(() => import('./screens/ExploreScreen').then((m) => ({ default: m.ExploreScreen })));
const ProgressScreen = lazy(() => import('./screens/ProgressScreen').then((m) => ({ default: m.ProgressScreen })));
const SizeScreen = lazy(() => import('./screens/SizeScreen').then((m) => ({ default: m.SizeScreen })));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 400);
      return () => clearTimeout(t);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

function NotFound() {
  return (
    <>
      <TopBar title="Página no encontrada" back="/" />
      <Page>
        <p>Esta dirección no existe.</p>
        <Link to="/" className="mt-3 inline-block font-semibold underline">
          Ir al inicio
        </Link>
      </Page>
    </>
  );
}

export function App() {
  return (
    <HashRouter>
      <ScrollManager />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:cat" element={<CategoryScreen />} />
          <Route path="/c/:cat/:sub" element={<SubcategoryScreen />} />
          <Route path="/c/:cat/:sub/:mode" element={<SetupScreen />} />
          <Route path="/aprender/:cat/:sub/:mode" element={<LearnScreen />} />
          <Route path="/explorar/:cat/:sub" element={<ExploreScreen />} />
          <Route path="/tamano/:cat/:sub" element={<SizeScreen />} />
          <Route path="/jugar" element={<PlayScreen />} />
          <Route path="/resultados" element={<ResultsScreen />} />
          <Route path="/desafio" element={<ChallengeScreen />} />
          <Route path="/progreso" element={<ProgressScreen />} />
          <Route path="/ajustes" element={<SettingsScreen />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <UpdatePrompt />
    </HashRouter>
  );
}
