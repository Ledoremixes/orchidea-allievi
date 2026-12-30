import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import AdminRoute from "./components/AdminRoute.jsx";
import TeacherRoute from "./components/TeacherRoute.jsx";
import AppShell from "./components/AppShell.jsx";
import Snowfall from "./components/Snowfall.jsx";
import Login from "./pages/Login.jsx";
import SetPassword from "./pages/SetPassword.jsx";
import Home from "./pages/Home.jsx";
import Tessera from "./pages/Tessera.jsx";
import Corsi from "./pages/Corsi.jsx";
import Presenze from "./pages/Presenze.jsx";
import Pagamenti from "./pages/Pagamenti.jsx";
import Video from "./pages/Video.jsx";
import Eventi from "./pages/Eventi.jsx";
import Agenda from "./pages/Agenda.jsx";
import Profilo from "./pages/Profilo.jsx";
import DatiDocumenti from "./pages/DatiDocumenti.jsx";
import Community from "./pages/Community.jsx";
import GameNightPage from "./pages/GameNightPage.jsx";
import KioskCheckIn from "./pages/KioskCheckIn.jsx";
import TeacherDashboard from "./pages/TeacherDashboard.jsx";
import AdminPanel from "./pages/admin/AdminPanel.jsx";

const SunLatinWeek = lazy(() => import("./pages/SunLatinWeek.jsx"));
const AdminSunLatinWeek = lazy(() => import("./pages/SunLatinWeek.jsx").then(m => ({ default: m.AdminSunLatinWeek })));
const slwFallback = <div className="content-card" role="status">Caricamento Sun Latin Week…</div>;

export default function App() {
  const { pathname, search } = useLocation();
  if (pathname === "/community" && new URLSearchParams(search).get("tab") === "games") return <Navigate to="/game-night" replace />;
  return (
    <>
      {pathname === "/" && <Snowfall />}
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/set-password" element={<SetPassword />} />

      <Route element={<ProtectedRoute />}>
        <Route path="game-night" element={<GameNightPage />} />
        <Route element={<AdminRoute />}>
          <Route path="check-in" element={<KioskCheckIn />} />
        </Route>

        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="tessera" element={<Tessera />} />
          <Route path="corsi" element={<Corsi />} />
          <Route path="presenze" element={<Presenze />} />
          <Route path="pagamenti" element={<Pagamenti />} />
          <Route path="video" element={<Video />} />
          <Route path="eventi" element={<Eventi />} />
          <Route path="agenda" element={<Agenda />} />
          <Route path="profilo" element={<Profilo />} />
          <Route path="dati-documenti" element={<DatiDocumenti />} />
          <Route path="community" element={<Community />} />
          <Route path="sun-latin-week" element={<Suspense fallback={slwFallback}><SunLatinWeek /></Suspense>} />

          <Route element={<TeacherRoute />}>
            <Route path="insegnante" element={<TeacherDashboard />} />
          </Route>

          <Route element={<AdminRoute />}>
            <Route path="admin" element={<AdminPanel />} />
            <Route path="admin/sun-latin-week" element={<Suspense fallback={slwFallback}><AdminSunLatinWeek /></Suspense>} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

