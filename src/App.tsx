import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { Privacy } from './pages/Privacy'
import { TutoringShell } from './pages/tutoring/TutoringShell'

const TutoringCalendar = lazy(() =>
  import('./pages/tutoring/TutoringCalendar').then((m) => ({ default: m.TutoringCalendar })),
)
const TutoringDashboard = lazy(() =>
  import('./pages/tutoring/TutoringDashboard').then((m) => ({ default: m.TutoringDashboard })),
)
const TutoringInsights = lazy(() =>
  import('./pages/tutoring/TutoringInsights').then((m) => ({ default: m.TutoringInsights })),
)
const TutoringStudents = lazy(() =>
  import('./pages/tutoring/TutoringStudents').then((m) => ({ default: m.TutoringStudents })),
)
const TutoringStudentClasses = lazy(() =>
  import('./pages/tutoring/TutoringStudentClasses').then((m) => ({
    default: m.TutoringStudentClasses,
  })),
)
const TutoringNotifications = lazy(() =>
  import('./pages/tutoring/TutoringNotifications').then((m) => ({
    default: m.TutoringNotifications,
  })),
)
const TutoringLogin = lazy(() =>
  import('./pages/tutoring/TutoringLogin').then((m) => ({ default: m.TutoringLogin })),
)
const TutoringResetPassword = lazy(() =>
  import('./pages/tutoring/TutoringResetPassword').then((m) => ({
    default: m.TutoringResetPassword,
  })),
)

function TutoringFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-ink-muted">
      Loading…
    </div>
  )
}

function TutoringPage({ children }: { children: ReactNode }) {
  return (
    <TutoringShell>
      <Suspense fallback={<TutoringFallback />}>{children}</Suspense>
    </TutoringShell>
  )
}

function HardRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to)
  }, [to])
  return null
}

const PROJECT_PAGES: Record<string, string> = {
  'turbo-gauge': '/turbo-gauge.html',
  'fog-collector-door-mechanism': '/fog-collector.html',
  'fog-collector': '/fog-collector.html',
  'pan-tilt-tracking-turret': '/pan-tilt-turret.html',
  'pan-tilt-turret': '/pan-tilt-turret.html',
  'sentinel-ai': '/sentinel-ai.html',
}

function ProjectSlugRedirect() {
  const { slug } = useParams()
  return <HardRedirect to={PROJECT_PAGES[slug || ''] || '/'} />
}

export default function App() {
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined

  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route
          path="tutoring/classes"
          element={
            <TutoringPage>
              <TutoringStudentClasses />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/notifications"
          element={
            <TutoringPage>
              <TutoringNotifications />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/login"
          element={
            <TutoringPage>
              <TutoringLogin />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/reset-password"
          element={
            <TutoringPage>
              <TutoringResetPassword />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/dashboard"
          element={
            <TutoringPage>
              <TutoringDashboard />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/calendar"
          element={
            <TutoringPage>
              <TutoringCalendar />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/students"
          element={
            <TutoringPage>
              <TutoringStudents />
            </TutoringPage>
          }
        />
        <Route
          path="tutoring/insights"
          element={
            <TutoringPage>
              <TutoringInsights />
            </TutoringPage>
          }
        />
        <Route path="tutoring/portfolio" element={<Navigate to="/tutoring/dashboard" replace />} />
        <Route path="tutoring" element={<Navigate to="/tutoring/login" replace />} />

        <Route path="privacy" element={<Privacy />} />
        <Route path="projects" element={<HardRedirect to="/" />} />
        <Route path="projects/:slug" element={<ProjectSlugRedirect />} />
        <Route path="about" element={<HardRedirect to="/" />} />
        <Route path="resume" element={<HardRedirect to="/" />} />
        <Route path="contact" element={<HardRedirect to="/" />} />
        <Route path="contact/message" element={<HardRedirect to="/" />} />
        <Route path="*" element={<HardRedirect to="/" />} />
      </Routes>
    </BrowserRouter>
  )
}
