import React, { Suspense, useEffect } from 'react';
import {
  Navigate,
  Outlet,
  ScrollRestoration,
  useLocation,
  useNavigate,
  type RouteObject,
} from 'react-router-dom';
import { useAuth } from './contexts/AuthContext.js';
import { CurrentMatchProvider, useCurrentMatch } from './contexts/CurrentMatchContext.js';
import { RootErrorPage } from './components/RootErrorPage.js';
import { lazyWithRetry } from './utils/lazyWithRetry.js';

/* ------------------------------------------------------------------ */
/* Lazy routes (retry once on a chunk/version mismatch)                */
/* ------------------------------------------------------------------ */

const ScorebugPage = lazyWithRetry(() => import('./pages/ScorebugPage.js').then(m => ({ default: m.ScorebugPage })), 'ScorebugPage');
const BroadcastGraphicsPage = lazyWithRetry(() => import('./pages/BroadcastGraphicsPage.js').then(m => ({ default: m.BroadcastGraphicsPage })), 'BroadcastGraphicsPage');
const OverlayPreviewPage = lazyWithRetry(() => import('./pages/OverlayPreviewPage.js').then(m => ({ default: m.OverlayPreviewPage })), 'OverlayPreviewPage');
const BroadcastKitPage = lazyWithRetry(() => import('./pages/dev/BroadcastKitPage.js').then(m => ({ default: m.BroadcastKitPage })), 'BroadcastKitPage');
const IdentityPage = lazyWithRetry(() => import('./pages/dev/IdentityPage.js'), 'IdentityPage');
const CourtOutputPage = lazyWithRetry(() => import('./pages/CourtOutputPage.js').then(m => ({ default: m.CourtOutputPage })), 'CourtOutputPage');
const BroadcastOutputPage = lazyWithRetry(() => import('./pages/BroadcastOutputPage.js').then(m => ({ default: m.BroadcastOutputPage })), 'BroadcastOutputPage');
const BroadcastOutputGuidePage = lazyWithRetry(() => import('./pages/BroadcastOutputGuidePage.js').then(m => ({ default: m.BroadcastOutputGuidePage })), 'BroadcastOutputGuidePage');
const LoginPage = lazyWithRetry(() => import('./pages/LoginPage.js').then(m => ({ default: m.LoginPage })), 'LoginPage');

const RootLayout = lazyWithRetry(() => import('./layouts/RootLayout.js').then(m => ({ default: m.RootLayout })), 'RootLayout');
const OverviewPage = lazyWithRetry(() => import('./pages/OverviewPage.js').then(m => ({ default: m.OverviewPage })), 'OverviewPage');
const MatchesPage = lazyWithRetry(() => import('./pages/MatchesPage.js').then(m => ({ default: m.MatchesPage })), 'MatchesPage');
const MatchSetupWizardPage = lazyWithRetry(() => import('./pages/MatchSetupWizardPage.js').then(m => ({ default: m.MatchSetupWizardPage })), 'MatchSetupWizardPage');
const TeamSheetPage = lazyWithRetry(() => import('./pages/TeamSheetPage.js').then(m => ({ default: m.TeamSheetPage })), 'TeamSheetPage');
const LiveControlPage = lazyWithRetry(() => import('./pages/LiveControlPage.js').then(m => ({ default: m.LiveControlPage })), 'LiveControlPage');
const LiveControlClassicPage = lazyWithRetry(() => import('./pages/LiveControlClassicPage.js').then(m => ({ default: m.LiveControlClassicPage })), 'LiveControlClassicPage');
const ScorebugDesignerPage = lazyWithRetry(() => import('./pages/ScorebugDesignerPage.js').then(m => ({ default: m.ScorebugDesignerPage })), 'ScorebugDesignerPage');
const TemplateDesignerPage = lazyWithRetry(() => import('./pages/TemplateDesignerPage.js'), 'TemplateDesignerPage');
const TeamsPage = lazyWithRetry(() => import('./pages/TeamsPage.js').then(m => ({ default: m.TeamsPage })), 'TeamsPage');
const TeamEditPage = lazyWithRetry(() => import('./pages/TeamEditPage.js').then(m => ({ default: m.TeamEditPage })), 'TeamEditPage');
const PlayersPage = lazyWithRetry(() => import('./pages/PlayersPage.js').then(m => ({ default: m.PlayersPage })), 'PlayersPage');
const CompetitionsPage = lazyWithRetry(() => import('./pages/CompetitionsPage.js').then(m => ({ default: m.CompetitionsPage })), 'CompetitionsPage');
const CompetitionEditPage = lazyWithRetry(() => import('./pages/CompetitionEditPage.js').then(m => ({ default: m.CompetitionEditPage })), 'CompetitionEditPage');
const LeaderboardPage = lazyWithRetry(() => import('./pages/LeaderboardPage.js').then(m => ({ default: m.LeaderboardPage })), 'LeaderboardPage');
const FixturesPage = lazyWithRetry(() => import('./pages/FixturesPage.js').then(m => ({ default: m.FixturesPage })), 'FixturesPage');
const PublicStandingsPage = lazyWithRetry(() => import('./pages/PublicStandingsPage.js').then(m => ({ default: m.PublicStandingsPage })), 'PublicStandingsPage');
const PublicFixturesPage = lazyWithRetry(() => import('./pages/PublicFixturesPage.js').then(m => ({ default: m.PublicFixturesPage })), 'PublicFixturesPage');
const LeaderboardHubPage = lazyWithRetry(() => import('./pages/LeaderboardHubPage.js').then(m => ({ default: m.LeaderboardHubPage })), 'LeaderboardHubPage');
const LeaderboardDesignerPage = lazyWithRetry(() => import('./pages/LeaderboardDesignerPage.js').then(m => ({ default: m.LeaderboardDesignerPage })), 'LeaderboardDesignerPage');
const PublicPlayerLeaderboardPage = lazyWithRetry(() => import('./pages/PublicPlayerLeaderboardPage.js').then(m => ({ default: m.PublicPlayerLeaderboardPage })), 'PublicPlayerLeaderboardPage');
const PublicCombinedLeaderboardPage = lazyWithRetry(() => import('./pages/PublicCombinedLeaderboardPage.js').then(m => ({ default: m.PublicCombinedLeaderboardPage })), 'PublicCombinedLeaderboardPage');
const StatisticsPage = lazyWithRetry(() => import('./pages/StatisticsPage.js').then(m => ({ default: m.StatisticsPage })), 'StatisticsPage');
const MatchArchivePage = lazyWithRetry(() => import('./pages/MatchArchivePage.js').then(m => ({ default: m.MatchArchivePage })), 'MatchArchivePage');
const ReportsPage = lazyWithRetry(() => import('./pages/ReportsPage.js').then(m => ({ default: m.ReportsPage })), 'ReportsPage');
const SettingsPage = lazyWithRetry(() => import('./pages/SettingsPage.js').then(m => ({ default: m.SettingsPage })), 'SettingsPage');
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage.js').then(m => ({ default: m.NotFoundPage })), 'NotFoundPage');
const UserManagementPage = lazyWithRetry(() => import('./pages/UserManagementPage.js').then(m => ({ default: m.UserManagementPage })), 'UserManagementPage');
const ForgotPasswordPage = lazyWithRetry(() => import('./pages/ForgotPasswordPage.js').then(m => ({ default: m.ForgotPasswordPage })), 'ForgotPasswordPage');
const ResetPasswordPage = lazyWithRetry(() => import('./pages/ResetPasswordPage.js').then(m => ({ default: m.ResetPasswordPage })), 'ResetPasswordPage');
const ForceChangePasswordPage = lazyWithRetry(() => import('./pages/ForceChangePasswordPage.js').then(m => ({ default: m.ForceChangePasswordPage })), 'ForceChangePasswordPage');

/* ------------------------------------------------------------------ */
/* Shared route components                                             */
/* ------------------------------------------------------------------ */

export function RouteFallback() {
  return (
    <div className="min-h-screen bg-background text-fg p-6">
      <div className="max-w-[1200px] mx-auto space-y-4 animate-pulse">
        <div className="h-8 w-56 bg-surface-raised rounded-[10px] border border-border" />
        <div className="h-4 w-96 max-w-full bg-surface rounded border border-border" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="h-28 bg-surface rounded-[14px] border border-border" />
          <div className="h-28 bg-surface rounded-[14px] border border-border" />
          <div className="h-28 bg-surface rounded-[14px] border border-border" />
        </div>
        <div className="h-64 bg-surface rounded-[14px] border border-border" />
      </div>
    </div>
  );
}

function RequireAuth({ children, roles }: { children: React.ReactNode; roles?: Array<'ADMIN' | 'SCORER' | 'VIEWER'> }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.mustChangePassword && location.pathname !== '/force-change-password') {
    return <Navigate to="/force-change-password" replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to="/overview" replace />;
  return <>{children}</>;
}

const PUBLIC_PREFIXES = ['/out/', '/overlay', '/broadcast/', '/dev', '/p/', '/help/', '/login', '/forgot-password', '/reset-password', '/force-change-password'];

function isPublicPath(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
}

function AuthRedirector() {
  const { authRequired, clearAuthRequired, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    if (authRequired && !isPublicPath(location.pathname) && !user) {
      try {
        sessionStorage.setItem('qwesie.auth.toast401', '1');
      } catch {}
      clearAuthRequired();
      navigate('/login', { replace: true, state: { from: location.pathname + location.search } });
    }
  }, [authRequired, user, location, navigate, clearAuthRequired]);
  return null;
}

function BroadcastConsoleRedirect() {
  const { currentMatchId } = useCurrentMatch();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const match = params.get('match') || currentMatchId;
  const target = match ? `/live/${match}?tab=graphics` : '/live?tab=graphics';
  return <Navigate to={target} replace />;
}

/** Root shell: scroll restoration + Suspense for every lazy route. */
function RootShell() {
  return (
    <>
      <ScrollRestoration />
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </>
  );
}

/**
 * Console-only providers. Public outputs (/out, /overlay, /broadcast, /dev, /p)
 * deliberately stay outside this branch so they never load console data
 * providers, match queries or the console chrome.
 */
function ConsoleProviders() {
  return (
    <CurrentMatchProvider>
      <AuthRedirector />
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </CurrentMatchProvider>
  );
}

/* ------------------------------------------------------------------ */
/* Route table                                                         */
/* ------------------------------------------------------------------ */

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <RootShell />,
    errorElement: <RootErrorPage />,
    children: [
      /* Public / auth pages: no console providers. */
      { path: 'login', element: <LoginPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      { path: 'force-change-password', element: <ForceChangePasswordPage /> },

      /* Public outputs, overlays and embeddable leaderboards. */
      {
        errorElement: <RootErrorPage />,
        children: [
          { path: 'overlay/preview', element: <OverlayPreviewPage /> },
          { path: 'overlay/scorebug', element: <ScorebugPage /> },
          { path: 'broadcast/output/:token', element: <BroadcastOutputPage /> },
          { path: 'help/broadcast-outputs', element: <BroadcastOutputGuidePage /> },
          { path: 'broadcast/:matchId/scorebug', element: <ScorebugPage /> },
          { path: 'broadcast/:matchId/graphics', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/match-introduction', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/starting-lineup', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/starting-six-court', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/team-squad-profiles', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/team-roster-grid', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/player-spotlight', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/top-10', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/team-comparison', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/match-statistics', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/set-results', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/match-results', element: <BroadcastGraphicsPage /> },
          { path: 'broadcast/:matchId/graphic/:templateSlug', element: <BroadcastGraphicsPage /> },
          { path: 'dev/broadcast-kit', element: <BroadcastKitPage /> },
          { path: 'dev/identity', element: <IdentityPage /> },
          { path: 'out/court/*', element: <CourtOutputPage /> },
          { path: 'out/court/:court', element: <CourtOutputPage /> },
          { path: 'out/court/:court/:mode', element: <CourtOutputPage /> },
          { path: 'p/:competitionId/standings', element: <PublicStandingsPage /> },
          { path: 'p/:competitionId/fixtures', element: <PublicFixturesPage /> },
          { path: 'p/:competitionId/leaderboard/players', element: <PublicPlayerLeaderboardPage /> },
          { path: 'p/:competitionId/leaderboard/top10', element: <PublicPlayerLeaderboardPage /> },
          { path: 'p/:competitionId/leaderboard/combined', element: <PublicCombinedLeaderboardPage /> },
        ],
      },

      /* Console: CurrentMatchProvider + AuthRedirector + guarded chrome. */
      {
        element: <ConsoleProviders />,
        errorElement: <RootErrorPage />,
        children: [
          {
            path: '/',
            element: (
              <RequireAuth>
                <RootLayout />
              </RequireAuth>
            ),
            children: [
              { index: true, element: <Navigate to="/overview" replace /> },
              { path: 'overview', element: <OverviewPage /> },
              { path: 'matches', element: <MatchesPage /> },
              { path: 'matches/new', element: <MatchSetupWizardPage /> },
              { path: 'matches/:id/setup', element: <MatchSetupWizardPage /> },
              { path: 'matches/:id/team-sheet', element: <TeamSheetPage /> },
              { path: 'live', element: <LiveControlPage /> },
              { path: 'live/:id', element: <LiveControlPage /> },
              { path: 'live-classic', element: <LiveControlClassicPage /> },
              { path: 'live-classic/:id', element: <LiveControlClassicPage /> },
              { path: 'design/scorebug', element: <ScorebugDesignerPage /> },
              { path: 'design/templates', element: <TemplateDesignerPage /> },
              { path: 'teams', element: <TeamsPage /> },
              { path: 'teams/new', element: <TeamEditPage /> },
              { path: 'teams/:id/edit', element: <TeamEditPage /> },
              { path: 'players', element: <PlayersPage /> },
              { path: 'competitions', element: <CompetitionsPage /> },
              { path: 'competitions/new', element: <CompetitionEditPage /> },
              { path: 'competitions/:id/edit', element: <CompetitionEditPage /> },
              { path: 'leaderboard', element: <LeaderboardPage /> },
              { path: 'leaderboards', element: <LeaderboardHubPage /> },
              { path: 'design/leaderboard', element: <LeaderboardDesignerPage /> },
              { path: 'fixtures', element: <FixturesPage /> },
              { path: 'statistics', element: <StatisticsPage /> },
              /* Legacy console URL: /broadcast -> Live Control (Graphics tab). */
              { path: 'broadcast', element: <BroadcastConsoleRedirect /> },
              { path: 'archive', element: <MatchArchivePage /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'settings', element: <SettingsPage /> },
              {
                path: 'users',
                element: (
                  <RequireAuth roles={['ADMIN']}>
                    <UserManagementPage />
                  </RequireAuth>
                ),
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export default appRoutes;
