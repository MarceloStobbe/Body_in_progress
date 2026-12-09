import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/Layout';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import WorkoutPage from './pages/WorkoutPage';
import BodyPage from './pages/BodyPage';
import BipPage from './pages/BipPage';
import PlaylistPage from './pages/PlaylistPage';
import WaterPage from './pages/WaterPage';
import SleepPage from './pages/SleepPage';
import ProgressPage from './pages/ProgressPage';
import ProfilePage from './pages/ProfilePage';
import PasswordPage from './pages/PasswordPage';
import NotificationsPage from './pages/NotificationsPage';
import TermsPage from './pages/TermsPage';
import PrivacyPage from './pages/PrivacyPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/workout" element={<WorkoutPage />} />
            <Route path="/body" element={<BodyPage />} />
            <Route path="/bip" element={<BipPage />} />
            <Route path="/playlist" element={<PlaylistPage />} />
            <Route path="/water" element={<WaterPage />} />
            <Route path="/sleep" element={<SleepPage />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/password" element={<PasswordPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  );
}