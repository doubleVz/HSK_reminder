import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthPage } from '@/features/auth';
import { DashboardPage } from '@/features/dashboard';
import { ReviewPage } from '@/features/review';
import { SettingsPage } from '@/features/settings';
import { VocabImportPage } from '@/features/vocab-import';
import { ROUTES } from '@/shared/constants/routes';
import { FocusLayout } from './layouts/FocusLayout';
import { MainLayout } from './layouts/MainLayout';

export function AppRouter(): ReactElement {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path={ROUTES.DASHBOARD} element={<DashboardPage />} />
        <Route path={ROUTES.IMPORT} element={<VocabImportPage />} />
        <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />
        <Route path={ROUTES.AUTH} element={<AuthPage />} />
      </Route>

      <Route element={<FocusLayout />}>
        <Route path={ROUTES.REVIEW} element={<ReviewPage />} />
      </Route>

      <Route path="*" element={<Navigate to={ROUTES.DASHBOARD} replace />} />
    </Routes>
  );
}
