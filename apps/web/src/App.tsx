// SPDX-License-Identifier: GPL-3.0-or-later
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { pageNeed, type MeDto } from '@ca/shared';
import { api, ApiError, setCsrf, setUnauthorizedHandler } from './lib/api.ts';
import { useApp } from './lib/store.ts';
import { t } from './lib/i18n.ts';
import { Layout } from './components/Layout.tsx';
import { Loading } from './components/ui.tsx';
import { Toasts } from './components/Toasts.tsx';
import { LoginPage } from './pages/Login.tsx';
import { useLive } from './lib/live.ts';
import { SetupPage } from './pages/Setup.tsx';
import { OnboardingProvider } from './onboarding/index.ts';

const Dashboard = lazy(() => import('./pages/Dashboard.tsx'));
const Events = lazy(() => import('./pages/Events.tsx'));
const EventDetail = lazy(() => import('./pages/EventDetail.tsx'));
const CalendarPage = lazy(() => import('./pages/Calendar.tsx'));
const Purchase = lazy(() => import('./pages/Purchase.tsx'));
const MenuPage = lazy(() => import('./pages/Menu.tsx'));
const Resources = lazy(() => import('./pages/Resources.tsx'));
const Reports = lazy(() => import('./pages/Reports.tsx'));
const Users = lazy(() => import('./pages/Users.tsx'));
const Settings = lazy(() => import('./pages/Settings.tsx'));
const Guide = lazy(() => import('./onboarding/components.tsx'));
const PrintQuote = lazy(() => import('./print/PrintQuote.tsx'));

type Boot = 'loading' | 'setup' | 'login' | 'ready' | 'offline';

export function App() {
  const [boot, setBoot] = useState<Boot>('loading');
  const [needsToken, setNeedsToken] = useState(false);
  const setMe = useApp((s) => s.setMe);
  const setMode = useApp((s) => s.setMode);
  const setVersion = useApp((s) => s.setVersion);
  const me = useApp((s) => s.me);
  const can = useApp((s) => s.can);

  const load = async () => {
    try {
      const st = await api.get<{ setup: boolean; mode: 'desktop' | 'server'; needsToken: boolean; version: string }>('/setup/status');
      setMode(st.mode);
      setVersion(st.version);
      setNeedsToken(st.needsToken);
      if (!st.setup) return setBoot('setup');
      try {
        const m = await api.get<MeDto>('/auth/me');
        setCsrf(m.csrfToken);
        setMe(m);
        setBoot('ready');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) setBoot('login');
        else throw e;
      }
    } catch {
      setBoot('offline');
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setMe(null);
      setBoot('login');
    });
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (boot === 'loading') return <Loading />;
  if (boot === 'offline')
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div>
          <div className="text-lg font-semibold">{t('Không kết nối được máy chủ HOLO Catering')}</div>
          <button className="mt-4 rounded bg-brand-600 px-4 py-2 text-white" onClick={() => void load()}>
            {t('Thử lại')}
          </button>
        </div>
      </div>
    );
  if (boot === 'setup')
    return (
      <>
        <SetupPage needsToken={needsToken} onDone={() => setBoot('login')} />
        <Toasts />
      </>
    );
  if (boot === 'login' || !me)
    return (
      <>
        <LoginPage onLogin={() => void load()} />
        <Toasts />
      </>
    );

  // Trang in (báo giá, hợp đồng, phiếu quyết toán): không có khung menu, mở trong iframe ẩn (lib/print.ts)
  if (location.pathname.startsWith('/print/'))
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="/print/event/:id" element={<PrintQuote />} />
        </Routes>
      </Suspense>
    );

  // Vào phần mềm: ai cũng tới Tổng quan (tiệc sắp tới, việc cần làm)
  const home = can('event.view') ? '/dashboard' : '/settings';
  // Màn không đủ quyền (gõ thẳng địa chỉ, link cũ): về màn chính thay vì hiện màn trống / lỗi 403. Bảng quyền: PAGE_NEED
  const gate = (path: string, el: ReactNode) => {
    const need = pageNeed(path);
    return !need || can(need) ? el : <Navigate to={home === path ? '/settings' : home} replace />;
  };
  // Hướng dẫn / product tour (module độc lập, xem docs/onboarding.md)
  return (
    <OnboardingProvider>
      <Live />
      <Layout>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Navigate to={home} replace />} />
            <Route path="/dashboard" element={gate('/dashboard', <Dashboard />)} />
            <Route path="/events" element={gate('/events', <Events />)} />
            <Route path="/events/:id" element={gate('/events/', <EventDetail />)} />
            <Route path="/calendar" element={gate('/calendar', <CalendarPage />)} />
            <Route path="/purchase" element={gate('/purchase', <Purchase />)} />
            <Route path="/menu" element={gate('/menu', <MenuPage />)} />
            <Route path="/resources" element={gate('/resources', <Resources />)} />
            <Route path="/reports" element={gate('/reports', <Reports />)} />
            <Route path="/users" element={gate('/users', <Users />)} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
      <Toasts />
    </OnboardingProvider>
  );
}

/** Nhận thông báo dữ liệu đổi từ máy chủ để các màn hình đang mở tự cập nhật. */
function Live() {
  useLive();
  return null;
}
