import { createFileRoute } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  Download,
  GraduationCap,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  NotebookPen,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { type CSSProperties, type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'

export const Route = createFileRoute('/')({
  component: Home,
})

type PublicUser = {
  id: number
  name: string
  rollNumber: string
  email: string | null
  department: string
  year: number
  profilePhoto: string | null
  role: 'admin' | 'student'
  createdAt: string
}

type AttendanceRecord = {
  id: number
  studentId: number
  date: string
  status: 'present' | 'absent'
  dailyNote: string
  updatedAt: string
}

type Holiday = { id: number; date: string; name: string }
type AttendanceStats = {
  present: number
  absent: number
  total: number
  percentage: number
  daysNeeded: number
}

type DashboardData = {
  user: PublicUser
  student: PublicUser
  month: string
  attendance: AttendanceRecord[]
  recent: AttendanceRecord[]
  holidays: Holiday[]
  stats: AttendanceStats
}

type StudentSummary = PublicUser & {
  stats: AttendanceStats
  latestNote: string
}

type ApiOptions = RequestInit & { body?: string }

type Tab = 'overview' | 'calendar' | 'students' | 'settings'

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

async function api<T>(path: string, options?: ApiOptions): Promise<T> {
  const headers = new Headers(options?.headers)
  if (options?.body) headers.set('content-type', 'application/json')
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers,
  })
  const type = response.headers.get('content-type') ?? ''
  const result = type.includes('application/json') ? await response.json() : null
  if (!response.ok) throw new Error(result?.error ?? 'Something went wrong.')
  return result as T
}

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function formatDate(date: string, style: 'short' | 'long' = 'short') {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    year: style === 'long' ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

function monthTitle(month: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`))
}

function moveMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber - 1 + amount, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function calendarDays(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const firstDay = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay()
  const mondayOffset = firstDay === 0 ? 6 : firstDay - 1
  return [
    ...Array.from({ length: mondayOffset }, () => null),
    ...Array.from({ length: days }, (_, index) => {
      const day = index + 1
      const date = `${month}-${String(day).padStart(2, '0')}`
      return { day, date, sunday: new Date(`${date}T00:00:00Z`).getUTCDay() === 0 }
    }),
  ]
}

function Home() {
  const [booting, setBooting] = useState(true)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [user, setUser] = useState<PublicUser | null>(null)
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [students, setStudents] = useState<StudentSummary[]>([])
  const [month, setMonth] = useState('2026-07')
  const [viewedStudentId, setViewedStudentId] = useState<number | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [mobileNav, setMobileNav] = useState(false)

  const loadDashboard = useCallback(async (targetMonth: string, studentId?: number | null) => {
    const params = new URLSearchParams({ month: targetMonth })
    if (studentId) params.set('studentId', String(studentId))
    const result = await api<DashboardData>(`dashboard?${params}`)
    setDashboard(result)
    setUser(result.user)
    return result
  }, [])

  const loadStudents = useCallback(async () => {
    const result = await api<{ students: StudentSummary[] }>('students')
    setStudents(result.students)
  }, [])

  const refresh = useCallback(async () => {
    const result = await loadDashboard(month, viewedStudentId)
    if (result.user.role === 'admin') await loadStudents()
  }, [loadDashboard, loadStudents, month, viewedStudentId])

  useEffect(() => {
    api<{ needsSetup: boolean; user: PublicUser | null }>('bootstrap')
      .then(async (result) => {
        setNeedsSetup(result.needsSetup)
        setUser(result.user)
        if (result.user) {
          const data = await loadDashboard('2026-07')
          if (data.user.role === 'admin') await loadStudents()
        }
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setBooting(false))
  }, [loadDashboard, loadStudents])

  useEffect(() => {
    if (!user) return
    loadDashboard(month, viewedStudentId).catch((reason: Error) => setError(reason.message))
  }, [loadDashboard, month, user?.id, viewedStudentId])

  async function handleAuthenticated(authenticatedUser: PublicUser) {
    setUser(authenticatedUser)
    setNeedsSetup(false)
    setError('')
    const data = await loadDashboard(month)
    if (data.user.role === 'admin') await loadStudents()
  }

  async function logout() {
    await api('logout', { method: 'POST' })
    setUser(null)
    setDashboard(null)
    setStudents([])
    setViewedStudentId(null)
    setTab('overview')
  }

  function showNotice(message: string) {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 2800)
  }

  if (booting) return <LoadingScreen />

  if (!user) {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        initialError={error}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        active={tab}
        mobileOpen={mobileNav}
        onClose={() => setMobileNav(false)}
        onSelect={(nextTab) => {
          setTab(nextTab)
          setMobileNav(false)
        }}
        onLogout={logout}
      />
      <main className="main-content">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation">
            <Menu size={20} />
          </button>
          <div>
            <p className="eyebrow">{user.role === 'admin' ? 'Administration workspace' : 'My attendance workspace'}</p>
            <h1>Welcome back, {user.name.split(' ')[0]} <span aria-hidden="true">👋</span></h1>
          </div>
          <div className="topbar-actions">
            {dashboard && dashboard.student.id !== user.id && (
              <button className="viewing-pill" onClick={() => setViewedStudentId(null)}>
                Viewing {dashboard.student.name} <X size={14} />
              </button>
            )}
            <div className="avatar small">{initials(user.name)}</div>
          </div>
        </header>

        {error && <Toast tone="error" message={error} onClose={() => setError('')} />}
        {notice && <Toast tone="success" message={notice} onClose={() => setNotice('')} />}

        {!dashboard ? (
          <div className="content-loader"><LoaderCircle className="spin" /> Loading your dashboard…</div>
        ) : (
          <div className="page-wrap">
            {tab === 'overview' && (
              <Overview
                dashboard={dashboard}
                onOpenCalendar={() => setTab('calendar')}
                onViewStudent={(studentId) => {
                  setViewedStudentId(studentId)
                  setTab('overview')
                }}
                students={students}
              />
            )}
            {tab === 'calendar' && (
              <CalendarView
                dashboard={dashboard}
                month={month}
                busy={busy}
                onMonthChange={setMonth}
                onRefresh={refresh}
                setBusy={setBusy}
                showError={setError}
                showNotice={showNotice}
              />
            )}
            {tab === 'students' && user.role === 'admin' && (
              <StudentsView
                students={students}
                busy={busy}
                setBusy={setBusy}
                onRefresh={loadStudents}
                onView={(studentId) => {
                  setViewedStudentId(studentId)
                  setTab('overview')
                }}
                showError={setError}
                showNotice={showNotice}
              />
            )}
            {tab === 'settings' && (
              <SettingsView
                user={user}
                busy={busy}
                setBusy={setBusy}
                showError={setError}
                showNotice={showNotice}
                onReset={() => {
                  setUser(null)
                  setDashboard(null)
                  setNeedsSetup(true)
                }}
              />
            )}
          </div>
        )}
      </main>
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="loading-screen">
      <div className="brand-mark"><GraduationCap size={27} /></div>
      <LoaderCircle className="spin" size={24} />
      <p>Preparing CampusDay…</p>
    </div>
  )
}

function AuthScreen({
  needsSetup,
  initialError,
  onAuthenticated,
}: {
  needsSetup: boolean
  initialError: string
  onAuthenticated: (user: PublicUser) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const payload = Object.fromEntries(form.entries())
    try {
      const result = await api<{ user: PublicUser }>(needsSetup ? 'setup' : 'login', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      await onAuthenticated(result.user)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to continue.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-story">
        <div className="auth-brand"><GraduationCap size={28} /><span>CampusDay</span></div>
        <div className="story-content">
          <span className="story-kicker"><Sparkles size={15} /> Attendance, made effortless</span>
          <h1>Every class day,<br /><em>clearly accounted for.</em></h1>
          <p>Track attendance, keep meaningful daily notes, and stay confidently above your target.</p>
          <div className="mini-calendar" aria-hidden="true">
            <div className="mini-calendar-head"><span>July 2026</span><span>72% complete</span></div>
            <div className="mini-grid">
              {Array.from({ length: 14 }, (_, index) => (
                <span key={index} className={index === 3 || index === 11 ? 'absent' : index === 4 || index === 6 ? '' : 'present'}>
                  {index + 1}{index === 3 || index === 11 ? 'A' : index === 4 || index === 6 ? '' : '✓'}
                </span>
              ))}
            </div>
          </div>
        </div>
        <p className="auth-footnote">A calm, private attendance workspace for your college.</p>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <div className="mobile-brand"><GraduationCap size={25} /> CampusDay</div>
          <p className="eyebrow">{needsSetup ? 'Fresh start' : 'Student portal'}</p>
          <h2>{needsSetup ? 'Create your admin account' : 'Welcome back'}</h2>
          <p className="muted">{needsSetup ? 'Set up the first administrator to begin.' : 'Sign in with your college roll number.'}</p>
          {error && <div className="inline-alert"><AlertCircle size={17} />{error}</div>}
          <form onSubmit={submit} className="auth-form">
            {needsSetup && (
              <>
                <Field label="Full name" name="name" placeholder="e.g. Ananya Rao" autoComplete="name" />
                <Field label="Department" name="department" placeholder="e.g. Computer Science" />
              </>
            )}
            <Field label={needsSetup ? 'Admin roll number' : 'Roll number'} name="rollNumber" placeholder="e.g. CS2026001" autoComplete="username" />
            {needsSetup && <Field label="Email (optional)" name="email" type="email" placeholder="name@college.edu" autoComplete="email" required={false} />}
            <Field label="Password" name="password" type="password" placeholder={needsSetup ? 'At least 8 characters' : 'Enter your password'} autoComplete={needsSetup ? 'new-password' : 'current-password'} />
            <button className="primary-button full" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : needsSetup ? <ShieldCheck size={18} /> : <ArrowRight size={18} />}
              {needsSetup ? 'Create admin workspace' : 'Sign in to CampusDay'}
            </button>
          </form>
          <div className="security-note"><ShieldCheck size={16} /> Your password is securely encrypted.</div>
        </div>
      </section>
    </div>
  )
}

function Field({
  label,
  name,
  type = 'text',
  placeholder,
  autoComplete,
  required = true,
  defaultValue,
}: {
  label: string
  name: string
  type?: string
  placeholder?: string
  autoComplete?: string
  required?: boolean
  defaultValue?: string | number
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input name={name} type={type} placeholder={placeholder} autoComplete={autoComplete} required={required} defaultValue={defaultValue} />
    </label>
  )
}

function Sidebar({
  user,
  active,
  mobileOpen,
  onClose,
  onSelect,
  onLogout,
}: {
  user: PublicUser
  active: Tab
  mobileOpen: boolean
  onClose: () => void
  onSelect: (tab: Tab) => void
  onLogout: () => void
}) {
  const items: Array<{ id: Tab; label: string; icon: typeof LayoutDashboard; admin?: boolean }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'calendar', label: 'Attendance', icon: CalendarDays },
    { id: 'students', label: 'Students', icon: Users, admin: true },
    { id: 'settings', label: 'Settings', icon: Settings },
  ]
  return (
    <>
      {mobileOpen && <button className="nav-scrim" onClick={onClose} aria-label="Close navigation" />}
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-brand"><div className="brand-mark"><GraduationCap size={24} /></div><span>CampusDay</span></div>
        <div className="profile-card">
          <div className="avatar">{initials(user.name)}</div>
          <div><strong>{user.name}</strong><span>{user.role === 'admin' ? 'Administrator' : user.rollNumber}</span></div>
        </div>
        <nav className="nav-list">
          <p>Workspace</p>
          {items.filter((item) => !item.admin || user.role === 'admin').map((item) => (
            <button key={item.id} className={active === item.id ? 'active' : ''} onClick={() => onSelect(item.id)}>
              <item.icon size={19} /><span>{item.label}</span>{active === item.id && <ChevronRight size={16} className="nav-arrow" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-tip">
          <div><BookOpen size={18} /></div>
          <strong>Keep notes useful</strong>
          <span>Add what you learned each day—not just whether you attended.</span>
        </div>
        <button className="logout-button" onClick={onLogout}><LogOut size={18} /> Sign out</button>
      </aside>
    </>
  )
}

function Overview({ dashboard, students, onOpenCalendar, onViewStudent }: {
  dashboard: DashboardData
  students: StudentSummary[]
  onOpenCalendar: () => void
  onViewStudent: (id: number) => void
}) {
  const { stats, student } = dashboard
  const healthy = stats.percentage >= 75
  return (
    <>
      <section className="welcome-banner">
        <div>
          <span className="banner-kicker"><Sparkles size={15} /> July 2026 snapshot</span>
          <h2>{student.id === dashboard.user.id ? `Good to see you, ${student.name.split(' ')[0]}.` : `${student.name}'s attendance`}</h2>
          <p>{healthy ? 'You are on track. Keep showing up and make each class count.' : `A focused attendance streak can bring this back to 75%.`}</p>
          <button onClick={onOpenCalendar}>Open attendance calendar <ArrowRight size={16} /></button>
        </div>
        <div className="banner-illustration" aria-hidden="true">
          <div className="floating-check"><Check /></div>
          <GraduationCap size={96} />
        </div>
      </section>

      <section className="stats-grid">
        <StatCard label="Overall attendance" value={`${stats.percentage}%`} detail={healthy ? 'Target achieved' : 'Target is 75%'} icon={ClipboardCheck} tone="violet" />
        <StatCard label="Days present" value={String(stats.present)} detail={`Out of ${stats.total} marked days`} icon={Check} tone="mint" />
        <StatCard label="Days absent" value={String(stats.absent)} detail={stats.absent === 1 ? '1 day to review' : `${stats.absent} days to review`} icon={X} tone="coral" />
        <StatCard label="Days needed for 75%" value={String(stats.daysNeeded)} detail={stats.daysNeeded ? 'Consecutive present days' : 'You are safely on track'} icon={CalendarDays} tone="blue" />
      </section>

      <section className="overview-grid">
        <div className="card progress-card">
          <div className="section-heading"><div><p className="eyebrow">Attendance health</p><h3>Your path to 75%</h3></div><span className={`status-badge ${healthy ? 'good' : 'warning'}`}>{healthy ? 'On track' : 'Needs focus'}</span></div>
          <div className="progress-body">
            <div className="ring" style={{ '--progress': `${Math.min(stats.percentage, 100) * 3.6}deg` } as CSSProperties}>
              <div><strong>{stats.percentage}%</strong><span>overall</span></div>
            </div>
            <div className="progress-copy">
              <h4>{healthy ? 'Excellent consistency.' : `${stats.daysNeeded} more present ${stats.daysNeeded === 1 ? 'day' : 'days'} needed.`}</h4>
              <p>{healthy ? 'Your attendance is above the college requirement.' : 'This estimate updates automatically every time you mark attendance.'}</p>
              <div className="legend-row"><span><i className="dot present" />{stats.present} Present</span><span><i className="dot absent" />{stats.absent} Absent</span></div>
            </div>
          </div>
        </div>

        <div className="card recent-card">
          <div className="section-heading"><div><p className="eyebrow">Daily journal</p><h3>Recent notes</h3></div><NotebookPen size={20} /></div>
          <div className="recent-list">
            {dashboard.recent.length === 0 && <EmptyState compact title="No attendance yet" text="Your latest daily notes appear here." />}
            {dashboard.recent.slice(0, 4).map((record) => (
              <div className="recent-row" key={record.id}>
                <div className={`date-tile ${record.status}`}><strong>{new Date(`${record.date}T00:00:00Z`).getUTCDate()}</strong><span>{formatDate(record.date).split(' ')[1]}</span></div>
                <div><strong>{record.status === 'present' ? 'Present' : 'Absent'}</strong><p>{record.dailyNote || 'No note added for this day.'}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {dashboard.user.role === 'admin' && dashboard.student.id === dashboard.user.id && (
        <section className="card admin-preview">
          <div className="section-heading"><div><p className="eyebrow">Admin overview</p><h3>Students needing attention</h3></div><span>{students.length} students</span></div>
          <div className="student-preview-grid">
            {students.length === 0 && <EmptyState compact title="No students added" text="Open Students to add the first account." />}
            {students.slice().sort((a, b) => a.stats.percentage - b.stats.percentage).slice(0, 4).map((item) => (
              <button key={item.id} className="student-preview" onClick={() => onViewStudent(item.id)}>
                <div className="avatar tiny">{initials(item.name)}</div>
                <div><strong>{item.name}</strong><span>{item.rollNumber}</span></div>
                <b className={item.stats.percentage < 75 ? 'low' : ''}>{item.stats.percentage}%</b>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function StatCard({ label, value, detail, icon: Icon, tone }: { label: string; value: string; detail: string; icon: typeof Check; tone: string }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={21} /></div>
      <div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>
    </div>
  )
}

function CalendarView({ dashboard, month, busy, onMonthChange, onRefresh, setBusy, showError, showNotice }: {
  dashboard: DashboardData
  month: string
  busy: boolean
  onMonthChange: (month: string) => void
  onRefresh: () => Promise<void>
  setBusy: (busy: boolean) => void
  showError: (message: string) => void
  showNotice: (message: string) => void
}) {
  const today = '2026-07-22'
  const [selectedDate, setSelectedDate] = useState(today.startsWith(month) ? today : `${month}-01`)
  const days = useMemo(() => calendarDays(month), [month])
  const attendanceMap = useMemo(() => new Map(dashboard.attendance.map((record) => [record.date, record])), [dashboard.attendance])
  const holidayMap = useMemo(() => new Map(dashboard.holidays.map((holiday) => [holiday.date, holiday])), [dashboard.holidays])
  const selectedRecord = attendanceMap.get(selectedDate)
  const selectedSunday = new Date(`${selectedDate}T00:00:00Z`).getUTCDay() === 0
  const selectedHoliday = holidayMap.get(selectedDate)

  useEffect(() => {
    setSelectedDate(month === '2026-07' ? today : `${month}-01`)
  }, [month])

  async function saveAttendance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    showError('')
    const form = new FormData(event.currentTarget)
    try {
      await api('attendance', {
        method: 'POST',
        body: JSON.stringify({
          date: selectedDate,
          studentId: dashboard.student.id,
          status: form.get('status'),
          dailyNote: form.get('dailyNote'),
        }),
      })
      await onRefresh()
      showNotice(`Attendance saved for ${formatDate(selectedDate)}.`)
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to save attendance.')
    } finally {
      setBusy(false)
    }
  }

  async function clearAttendance() {
    setBusy(true)
    try {
      await api(`attendance/${selectedDate}?studentId=${dashboard.student.id}`, { method: 'DELETE' })
      await onRefresh()
      showNotice('Attendance entry removed.')
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to remove entry.')
    } finally {
      setBusy(false)
    }
  }

  async function saveHoliday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      await api('holidays', { method: 'POST', body: JSON.stringify({ date: selectedDate, name: form.get('name') }) })
      await onRefresh()
      showNotice('Holiday added to the calendar.')
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to add holiday.')
    } finally {
      setBusy(false)
    }
  }

  async function removeHoliday() {
    setBusy(true)
    try {
      await api(`holidays/${selectedDate}`, { method: 'DELETE' })
      await onRefresh()
      showNotice('Holiday removed.')
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to remove holiday.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-title-row">
        <div><p className="eyebrow">Attendance calendar</p><h2>{dashboard.student.name}</h2><p>Mark attendance and keep a short note for every college day.</p></div>
        <div className="calendar-legend"><span><i className="dot present" />Present</span><span><i className="dot absent" />Absent</span><span><i className="dot holiday" />Holiday</span></div>
      </div>
      <div className="calendar-layout">
        <section className="card calendar-card">
          <div className="calendar-toolbar">
            <button className="icon-button" onClick={() => onMonthChange(moveMonth(month, -1))}><ArrowLeft size={18} /></button>
            <div><p>Academic calendar</p><h3>{monthTitle(month)}</h3></div>
            <button className="icon-button" onClick={() => onMonthChange(moveMonth(month, 1))}><ArrowRight size={18} /></button>
          </div>
          <div className="calendar-grid weekday-row">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid days-grid">
            {days.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} className="calendar-day empty" />
              const record = attendanceMap.get(day.date)
              const holiday = holidayMap.get(day.date)
              const isHoliday = day.sunday || Boolean(holiday)
              return (
                <button
                  key={day.date}
                  className={`calendar-day ${record?.status ?? ''} ${isHoliday ? 'holiday' : ''} ${selectedDate === day.date ? 'selected' : ''} ${today === day.date ? 'today' : ''}`}
                  onClick={() => setSelectedDate(day.date)}
                  aria-label={`${formatDate(day.date, 'long')}${record ? `, ${record.status}` : isHoliday ? ', holiday' : ''}`}
                >
                  <span className="day-number">{day.day}</span>
                  {record && <span className="day-status">{record.status === 'present' ? <Check size={14} /> : 'A'}</span>}
                  {isHoliday && !record && <span className="holiday-label">{holiday?.name ?? 'Sunday'}</span>}
                  {record?.dailyNote && <span className="note-dot" />}
                </button>
              )
            })}
          </div>
        </section>

        <aside className="card day-editor">
          <div className="editor-date">
            <div><strong>{new Date(`${selectedDate}T00:00:00Z`).getUTCDate()}</strong><span>{formatDate(selectedDate).split(' ')[1]}</span></div>
            <div><p>{new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${selectedDate}T00:00:00Z`))}</p><h3>{formatDate(selectedDate, 'long')}</h3></div>
          </div>
          {selectedSunday || selectedHoliday ? (
            <div className="holiday-panel">
              <div className="holiday-icon"><Sparkles size={24} /></div>
              <h4>{selectedHoliday?.name ?? 'Sunday holiday'}</h4>
              <p>No attendance is required on this day.</p>
              {selectedHoliday && dashboard.user.role === 'admin' && <button className="text-danger" onClick={removeHoliday} disabled={busy}><Trash2 size={16} /> Remove holiday</button>}
            </div>
          ) : (
            <form onSubmit={saveAttendance} className="attendance-form" key={`${selectedDate}-${selectedRecord?.updatedAt ?? ''}`}>
              <label className="field-label">Attendance status</label>
              <div className="status-options">
                <label className="status-option present"><input type="radio" name="status" value="present" defaultChecked={!selectedRecord || selectedRecord.status === 'present'} /><span><Check size={18} /></span><b>Present</b></label>
                <label className="status-option absent"><input type="radio" name="status" value="absent" defaultChecked={selectedRecord?.status === 'absent'} /><span><X size={18} /></span><b>Absent</b></label>
              </div>
              <label className="field">
                <span>Daily note <small>optional</small></span>
                <textarea name="dailyNote" rows={5} maxLength={500} defaultValue={selectedRecord?.dailyNote ?? ''} placeholder="What happened today? Add a class, lab, assignment, or reason for absence…" />
              </label>
              <button className="primary-button full" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <ClipboardCheck size={18} />}Save attendance</button>
              {selectedRecord && <button type="button" className="text-danger centered" onClick={clearAttendance} disabled={busy}><Trash2 size={15} /> Clear this entry</button>}
            </form>
          )}
          {dashboard.user.role === 'admin' && !selectedSunday && (
            <div className="admin-holiday-tool">
              <p><CalendarDays size={16} /> Admin holiday control</p>
              {!selectedHoliday && (
                <form onSubmit={saveHoliday}>
                  <input name="name" placeholder="Holiday name" required minLength={2} />
                  <button disabled={busy}>Mark holiday</button>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  )
}

function StudentsView({ students, busy, setBusy, onRefresh, onView, showError, showNotice }: {
  students: StudentSummary[]
  busy: boolean
  setBusy: (busy: boolean) => void
  onRefresh: () => Promise<void>
  onView: (id: number) => void
  showError: (message: string) => void
  showNotice: (message: string) => void
}) {
  const [search, setSearch] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [editing, setEditing] = useState<StudentSummary | null>(null)
  const filtered = students.filter((student) => `${student.name} ${student.rollNumber} ${student.department}`.toLowerCase().includes(search.toLowerCase()))

  async function saveStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const form = new FormData(event.currentTarget)
    const values = Object.fromEntries(form.entries())
    try {
      await api(editing ? `students/${editing.id}` : 'students', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(values),
      })
      await onRefresh()
      setShowAdd(false)
      setEditing(null)
      showNotice(editing ? 'Student account updated.' : 'Student account created.')
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to save student.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteStudent(student: StudentSummary) {
    if (!window.confirm(`Delete ${student.name} and all of their attendance records?`)) return
    setBusy(true)
    try {
      await api(`students/${student.id}`, { method: 'DELETE' })
      await onRefresh()
      showNotice('Student and attendance history deleted.')
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to delete student.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-title-row">
        <div><p className="eyebrow">Student directory</p><h2>Manage students</h2><p>Create accounts, review notes, and spot low attendance early.</p></div>
        <div className="title-actions">
          <button className="secondary-button" onClick={() => window.location.assign('/api/export')}><Download size={17} /> Export CSV</button>
          <button className="primary-button" onClick={() => setShowAdd(true)}><UserPlus size={17} /> Add student</button>
        </div>
      </div>
      <section className="card student-table-card">
        <div className="table-toolbar">
          <div className="search-box"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search students, rolls, departments…" /></div>
          <span>{filtered.length} of {students.length} students</span>
        </div>
        <div className="student-table">
          <div className="student-table-head"><span>Student</span><span>Department</span><span>Attendance</span><span>Latest note</span><span>Actions</span></div>
          {filtered.length === 0 && <EmptyState title="No students found" text={students.length ? 'Try another search term.' : 'Add your first student account to get started.'} />}
          {filtered.map((student) => (
            <div className="student-table-row" key={student.id}>
              <div className="student-identity"><div className="avatar tiny">{initials(student.name)}</div><div><strong>{student.name}</strong><span>{student.rollNumber} · Year {student.year}</span></div></div>
              <span>{student.department}</span>
              <div className="table-percentage"><strong className={student.stats.percentage < 75 ? 'low' : ''}>{student.stats.percentage}%</strong><div><i style={{ width: `${student.stats.percentage}%` }} /></div><small>{student.stats.daysNeeded ? `${student.stats.daysNeeded} days needed` : 'On track'}</small></div>
              <p className="latest-note">{student.latestNote || 'No notes yet'}</p>
              <div className="row-actions"><button onClick={() => onView(student.id)}>View</button><button onClick={() => setEditing(student)}>Edit</button><button className="delete" onClick={() => deleteStudent(student)} disabled={busy}><Trash2 size={15} /></button></div>
            </div>
          ))}
        </div>
      </section>
      {(showAdd || editing) && (
        <Modal title={editing ? 'Edit student account' : 'Add a new student'} onClose={() => { setShowAdd(false); setEditing(null) }}>
          <form onSubmit={saveStudent} className="modal-form">
            <div className="two-fields"><Field label="Full name" name="name" placeholder="Student name" defaultValue={editing?.name} /><Field label="Roll number" name="rollNumber" placeholder="CS2026001" defaultValue={editing?.rollNumber} /></div>
            <div className="two-fields"><Field label="Department" name="department" placeholder="Computer Science" defaultValue={editing?.department} /><Field label="Year" name="year" type="number" defaultValue={editing?.year ?? 1} /></div>
            {!editing && <Field label="Email (optional)" name="email" type="email" placeholder="student@college.edu" required={false} />}
            <Field label={editing ? 'Reset password (optional)' : 'Temporary password'} name="password" type="password" placeholder={editing ? 'Leave blank to keep current password' : 'At least 8 characters'} required={!editing} autoComplete="new-password" />
            <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => { setShowAdd(false); setEditing(null) }}>Cancel</button><button className="primary-button" disabled={busy}>{busy && <LoaderCircle className="spin" size={17} />}{editing ? 'Save changes' : 'Create student'}</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}

function SettingsView({ user, busy, setBusy, showError, showNotice, onReset }: {
  user: PublicUser
  busy: boolean
  setBusy: (busy: boolean) => void
  showError: (message: string) => void
  showNotice: (message: string) => void
  onReset: () => void
}) {
  const [confirmText, setConfirmText] = useState('')

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const form = new FormData(event.currentTarget)
    const newPassword = String(form.get('newPassword') ?? '')
    if (newPassword !== form.get('confirmPassword')) {
      showError('New passwords do not match.')
      setBusy(false)
      return
    }
    try {
      await api('password', { method: 'POST', body: JSON.stringify({ currentPassword: form.get('currentPassword'), newPassword }) })
      event.currentTarget.reset()
      showNotice('Your password has been changed.')
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to change password.')
    } finally {
      setBusy(false)
    }
  }

  async function resetWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (confirmText !== 'RESET') return
    if (!window.confirm('This permanently deletes every user, holiday, note, and attendance entry. Continue?')) return
    setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      await api('reset-workspace', { method: 'POST', body: JSON.stringify({ password: form.get('password') }) })
      onReset()
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : 'Unable to reset workspace.')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-title-row"><div><p className="eyebrow">Account & workspace</p><h2>Settings</h2><p>Manage your password and data controls.</p></div></div>
      <div className="settings-grid">
        <section className="card settings-card">
          <div className="settings-heading"><div className="settings-icon"><ShieldCheck size={21} /></div><div><h3>Change password</h3><p>Use at least 8 characters for your new password.</p></div></div>
          <form onSubmit={changePassword} className="settings-form">
            <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" />
            <Field label="New password" name="newPassword" type="password" autoComplete="new-password" />
            <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" />
            <button className="primary-button" disabled={busy}>{busy && <LoaderCircle className="spin" size={17} />}Update password</button>
          </form>
        </section>
        <section className="card settings-card profile-summary">
          <div className="settings-heading"><div className="avatar">{initials(user.name)}</div><div><h3>{user.name}</h3><p>{user.role === 'admin' ? 'Administrator' : 'Student account'}</p></div></div>
          <dl><div><dt>Roll number</dt><dd>{user.rollNumber}</dd></div><div><dt>Department</dt><dd>{user.department}</dd></div><div><dt>Role</dt><dd className="capitalize">{user.role}</dd></div></dl>
        </section>
        {user.role === 'admin' && (
          <section className="card settings-card danger-zone">
            <div className="settings-heading"><div className="settings-icon danger"><Trash2 size={21} /></div><div><h3>Reset entire workspace</h3><p>Permanently remove all users, attendance, notes, and holidays.</p></div></div>
            <form onSubmit={resetWorkspace} className="settings-form">
              <Field label="Admin password" name="password" type="password" autoComplete="current-password" />
              <label className="field"><span>Type RESET to confirm</span><input value={confirmText} onChange={(event) => setConfirmText(event.target.value)} placeholder="RESET" /></label>
              <button className="danger-button" disabled={busy || confirmText !== 'RESET'}><Trash2 size={17} /> Delete all data and start over</button>
            </form>
          </section>
        )}
      </div>
    </>
  )
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><div><p className="eyebrow">Student management</p><h3>{title}</h3></div><button className="icon-button" onClick={onClose}><X size={18} /></button></div>
        {children}
      </div>
    </div>
  )
}

function EmptyState({ title, text, compact = false }: { title: string; text: string; compact?: boolean }) {
  return <div className={`empty-state ${compact ? 'compact' : ''}`}><div><NotebookPen size={21} /></div><strong>{title}</strong><p>{text}</p></div>
}

function Toast({ tone, message, onClose }: { tone: 'error' | 'success'; message: string; onClose: () => void }) {
  return <div className={`toast ${tone}`}>{tone === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}<span>{message}</span><button onClick={onClose}><X size={15} /></button></div>
}
