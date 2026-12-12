// TEAM P03 | STEP P03-061 | Review this file, then remove this marker only.
import { Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
const Landing = lazyWithRetry(() => import('@/pages/Landing'));
const Builder = lazyWithRetry(() => import('@/pages/Builder'));
const AIAdvisor = lazyWithRetry(() => import('@/pages/AIAdvisor'));
const Search = lazyWithRetry(() => import('@/pages/Search'));
const Compare = lazyWithRetry(() => import('@/pages/Compare'));
const PrebuiltConfigs = lazyWithRetry(() => import('@/pages/PrebuiltConfigs'));
const Community = lazyWithRetry(() => import('@/pages/Community'));
const Dashboard = lazyWithRetry(() => import('@/pages/Dashboard'));
const BuildDetail = lazyWithRetry(() => import('@/pages/BuildDetail'));
const SmartBuilder = lazyWithRetry(() => import('@/pages/SmartBuilder'));
const Auth = lazyWithRetry(() => import('@/pages/Auth'));
const BuildDoctor = lazyWithRetry(() => import('@/pages/BuildDoctor'));
const NotFound = lazyWithRetry(() => import('@/pages/NotFound'));
const fallback = <LoadingSkeleton variant="page"/>;
const router = createBrowserRouter([
    {
        path: '/',
        element: <AppShell />,
        children: [
            {
                index: true,
                element: (<Suspense fallback={fallback}>
            <Landing />
          </Suspense>),
            },
            {
                path: 'builder',
                element: (<Suspense fallback={fallback}>
            <Builder />
          </Suspense>),
            },
            {
                path: 'builder/ai',
                element: (<Suspense fallback={fallback}>
            <SmartBuilder />
          </Suspense>),
            },
            {
                path: 'auth',
                element: (<Suspense fallback={fallback}>
            <Auth />
          </Suspense>),
            },
            {
                path: 'dashboard/builds/:id/doctor',
                element: (<Suspense fallback={fallback}>
            <BuildDoctor />
          </Suspense>),
            },
            {
                path: 'search',
                element: (<Suspense fallback={fallback}>
            <Search />
          </Suspense>),
            },
            {
                path: 'compare/:groupId',
                element: (<Suspense fallback={fallback}>
            <Compare />
          </Suspense>),
            },
            {
                path: 'ai-advisor',
                element: (<Suspense fallback={fallback}>
            <AIAdvisor />
          </Suspense>),
            },
            {
                path: 'prebuilt',
                element: (<Suspense fallback={fallback}>
            <PrebuiltConfigs />
          </Suspense>),
            },
            {
                path: 'community',
                element: (<Suspense fallback={fallback}>
            <Community />
          </Suspense>),
            },
            {
                path: 'dashboard',
                element: (<Suspense fallback={fallback}>
            <Dashboard />
          </Suspense>),
            },
            {
                path: 'b/:slug',
                element: (<Suspense fallback={fallback}>
            <BuildDetail />
          </Suspense>),
            },
            {
                path: '*',
                element: (<Suspense fallback={fallback}>
            <NotFound />
          </Suspense>),
            },
        ],
    },
]);
export function AppRouter() {
    return <RouterProvider router={router} future={{ v7_startTransition: true }} />;
}
