import { useEffect } from 'react'
import { HashRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { FlaskConical, Moon, Sun } from 'lucide-react'
import { Home } from './Home'
import { LessonPlayer } from '../lesson/LessonPlayer'
import { LabGuide } from './LabGuide'
import { useProgress } from '../store/progress'
import { lessons } from '../content'

export function App() {
  const dark = useProgress((s) => s.dark)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
  return (
    <HashRouter>
      <div className="flex h-full flex-col print:block print:h-auto">
        <Header />
        <main className="min-h-0 flex-1 overflow-y-auto print:overflow-visible">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/lecon/:id/:step" element={<LessonPlayer />} />
            <Route path="/lecon/:id" element={<LessonPlayer />} />
            <Route path="/pratique" element={<LabGuide />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  )
}

export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
      <path d="M16 3 28 10v12L16 29 4 22V10z" />
      <path d="M4 10l12 7 12-7M16 17v12" />
    </svg>
  )
}

function Header() {
  const { pathname } = useLocation()
  const dark = useProgress((s) => s.dark)
  const toggle = useProgress((s) => s.toggleDark)
  const lessonId = pathname.match(/^\/lecon\/([^/]+)/)?.[1]
  const lesson = lessons.find((l) => l.id === lessonId)
  return (
    <header className="no-print flex h-12 shrink-0 items-center justify-between border-b border-line bg-paper px-4 md:px-5">
      <div className="flex min-w-0 items-center gap-2.5 text-sm">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <span className="text-ok">
            <Logo />
          </span>
          Blueprint
        </Link>
        {pathname === '/pratique' && (
          <>
            <span className="text-line">/</span>
            <span className="truncate text-muted">Guide du labo</span>
          </>
        )}
        {lesson && (
          <>
            <span className="text-line">/</span>
            <span className="truncate text-muted">{lesson.title}</span>
          </>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Link to="/pratique" className="btn !h-8 !px-3 !py-0 text-sm" title="Installer et tester le labo Docker">
          <FlaskConical size={14} /> <span className="max-sm:hidden">Guide du labo</span>
        </Link>
        <button className="btn btn-icon !h-8 !w-8" onClick={toggle} aria-label="Changer de thème">
          {dark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </header>
  )
}
