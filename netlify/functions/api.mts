import type { Config, Context } from '@netlify/functions'
import { and, asc, desc, eq, gte, lte, ne } from 'drizzle-orm'
import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto'
import { db } from '../../db/index.js'
import { attendance, holidays, sessions, users } from '../../db/schema.js'

type User = typeof users.$inferSelect

const SESSION_COOKIE = 'campusday_session'
const SESSION_DAYS = 14

class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status })
}

async function body(req: Request) {
  try {
    return (await req.json()) as Record<string, unknown>
  } catch {
    throw new ApiError(400, 'Please provide valid form data.')
  }
}

function text(value: unknown, field: string, min = 1, max = 200) {
  if (typeof value !== 'string') throw new ApiError(400, `${field} is required.`)
  const clean = value.trim()
  if (clean.length < min || clean.length > max) {
    throw new ApiError(400, `${field} must be ${min}-${max} characters.`)
  }
  return clean
}

function optionalText(value: unknown, max = 500) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new ApiError(400, `Text must be under ${max} characters.`)
  }
  return value.trim()
}

function normalizeRoll(value: unknown) {
  return text(value, 'Roll number', 2, 40).toUpperCase()
}

function validDate(value: unknown) {
  const clean = text(value, 'Date', 10, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || Number.isNaN(Date.parse(`${clean}T00:00:00Z`))) {
    throw new ApiError(400, 'Please choose a valid date.')
  }
  return clean
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

function verifyPassword(password: string, stored: string) {
  const [salt, expectedHex] = stored.split(':')
  if (!salt || !expectedHex) return false
  const actual = scryptSync(password, salt, 64)
  const expected = Buffer.from(expectedHex, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function sessionId(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

async function createSession(req: Request, context: Context, userId: number) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await db.insert(sessions).values({ id: sessionId(token), userId, expiresAt })
  context.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    path: '/',
    httpOnly: true,
    secure: new URL(req.url).protocol === 'https:',
    sameSite: 'Lax',
    expires: expiresAt,
  })
}

async function currentUser(context: Context) {
  const token = context.cookies.get(SESSION_COOKIE)
  if (!token) return null
  const [result] = await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, sessionId(token)))
    .limit(1)
  if (!result || result.session.expiresAt.getTime() <= Date.now()) {
    if (result) await db.delete(sessions).where(eq(sessions.id, result.session.id))
    context.cookies.delete(SESSION_COOKIE)
    return null
  }
  return result.user
}

async function requireUser(context: Context) {
  const user = await currentUser(context)
  if (!user) throw new ApiError(401, 'Please log in to continue.')
  return user
}

function requireAdmin(user: User) {
  if (user.role !== 'admin') throw new ApiError(403, 'Administrator access is required.')
}

function publicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    rollNumber: user.rollNumber,
    email: user.email,
    department: user.department,
    year: user.year,
    profilePhoto: user.profilePhoto,
    role: user.role,
    createdAt: user.createdAt,
  }
}

function statsFor(records: Array<{ status: string }>) {
  const present = records.filter((record) => record.status === 'present').length
  const absent = records.filter((record) => record.status === 'absent').length
  const total = present + absent
  const percentage = total === 0 ? 0 : Math.round((present / total) * 1000) / 10
  const daysNeeded = percentage >= 75 ? 0 : total === 0 ? 1 : Math.max(0, Math.ceil(3 * total - 4 * present))
  return { present, absent, total, percentage, daysNeeded }
}

function monthRange(rawMonth: string | null) {
  const month = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : '2026-07'
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber || monthNumber < 1 || monthNumber > 12) {
    throw new ApiError(400, 'Invalid month.')
  }
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { month, start: `${month}-01`, end: `${month}-${String(lastDay).padStart(2, '0')}` }
}

async function dashboard(req: Request, user: User) {
  const url = new URL(req.url)
  const { month, start, end } = monthRange(url.searchParams.get('month'))
  const requestedId = Number(url.searchParams.get('studentId'))
  const studentId = user.role === 'admin' && requestedId ? requestedId : user.id
  const [student] = await db.select().from(users).where(eq(users.id, studentId)).limit(1)
  if (!student) throw new ApiError(404, 'Student not found.')

  const [monthRecords, allRecords, holidayRows] = await Promise.all([
    db.select().from(attendance).where(and(eq(attendance.studentId, studentId), gte(attendance.date, start), lte(attendance.date, end))).orderBy(asc(attendance.date)),
    db.select().from(attendance).where(eq(attendance.studentId, studentId)).orderBy(desc(attendance.date)),
    db.select().from(holidays).where(and(gte(holidays.date, start), lte(holidays.date, end))).orderBy(asc(holidays.date)),
  ])

  return {
    user: publicUser(user),
    student: publicUser(student),
    month,
    attendance: monthRecords,
    recent: allRecords.slice(0, 8),
    holidays: holidayRows,
    stats: statsFor(allRecords),
  }
}

async function studentList() {
  const studentRows = await db.select().from(users).where(eq(users.role, 'student')).orderBy(asc(users.name))
  const allAttendance = await db.select().from(attendance)
  return studentRows.map((student) => ({
    ...publicUser(student),
    stats: statsFor(allAttendance.filter((record) => record.studentId === student.id)),
    latestNote: allAttendance
      .filter((record) => record.studentId === student.id && record.dailyNote)
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.dailyNote ?? '',
  }))
}

async function route(req: Request, context: Context) {
  const url = new URL(req.url)
  const path = url.pathname.replace(/^\/api\/?/, '')

  if (path === 'bootstrap' && req.method === 'GET') {
    const existing = await db.select({ id: users.id }).from(users).limit(1)
    const user = await currentUser(context)
    return json({ needsSetup: existing.length === 0, user: user ? publicUser(user) : null })
  }

  if (path === 'setup' && req.method === 'POST') {
    const existing = await db.select({ id: users.id }).from(users).limit(1)
    if (existing.length) throw new ApiError(409, 'The administrator account is already configured.')
    const data = await body(req)
    const password = text(data.password, 'Password', 8, 100)
    const [admin] = await db.insert(users).values({
      name: text(data.name, 'Name', 2, 100),
      rollNumber: normalizeRoll(data.rollNumber),
      email: optionalText(data.email, 160),
      passwordHash: hashPassword(password),
      department: text(data.department ?? 'Administration', 'Department', 2, 100),
      year: 1,
      role: 'admin',
    }).returning()
    await createSession(req, context, admin.id)
    return json({ user: publicUser(admin) }, 201)
  }

  if (path === 'login' && req.method === 'POST') {
    const data = await body(req)
    const rollNumber = normalizeRoll(data.rollNumber)
    const password = text(data.password, 'Password', 1, 100)
    const [user] = await db.select().from(users).where(eq(users.rollNumber, rollNumber)).limit(1)
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new ApiError(401, 'Incorrect roll number or password.')
    }
    await createSession(req, context, user.id)
    return json({ user: publicUser(user) })
  }

  if (path === 'logout' && req.method === 'POST') {
    const token = context.cookies.get(SESSION_COOKIE)
    if (token) await db.delete(sessions).where(eq(sessions.id, sessionId(token)))
    context.cookies.delete(SESSION_COOKIE)
    return json({ ok: true })
  }

  const user = await requireUser(context)

  if (path === 'dashboard' && req.method === 'GET') return json(await dashboard(req, user))

  if (path === 'students' && req.method === 'GET') {
    requireAdmin(user)
    return json({ students: await studentList() })
  }

  if (path === 'students' && req.method === 'POST') {
    requireAdmin(user)
    const data = await body(req)
    const year = Number(data.year)
    if (!Number.isInteger(year) || year < 1 || year > 8) throw new ApiError(400, 'Year must be between 1 and 8.')
    const [student] = await db.insert(users).values({
      name: text(data.name, 'Name', 2, 100),
      rollNumber: normalizeRoll(data.rollNumber),
      email: optionalText(data.email, 160),
      passwordHash: hashPassword(text(data.password, 'Temporary password', 8, 100)),
      department: text(data.department, 'Department', 2, 100),
      year,
      role: 'student',
    }).returning()
    return json({ student: publicUser(student) }, 201)
  }

  const studentMatch = path.match(/^students\/(\d+)$/)
  if (studentMatch && req.method === 'PATCH') {
    requireAdmin(user)
    const studentId = Number(studentMatch[1])
    const data = await body(req)
    const values: Partial<typeof users.$inferInsert> = { updatedAt: new Date() }
    if (data.name !== undefined) values.name = text(data.name, 'Name', 2, 100)
    if (data.rollNumber !== undefined) values.rollNumber = normalizeRoll(data.rollNumber)
    if (data.department !== undefined) values.department = text(data.department, 'Department', 2, 100)
    if (data.year !== undefined) {
      const year = Number(data.year)
      if (!Number.isInteger(year) || year < 1 || year > 8) throw new ApiError(400, 'Year must be between 1 and 8.')
      values.year = year
    }
    if (data.password) values.passwordHash = hashPassword(text(data.password, 'New password', 8, 100))
    const [updated] = await db.update(users).set(values).where(and(eq(users.id, studentId), eq(users.role, 'student'))).returning()
    if (!updated) throw new ApiError(404, 'Student not found.')
    return json({ student: publicUser(updated) })
  }

  if (studentMatch && req.method === 'DELETE') {
    requireAdmin(user)
    const studentId = Number(studentMatch[1])
    const deleted = await db.delete(users).where(and(eq(users.id, studentId), eq(users.role, 'student'))).returning({ id: users.id })
    if (!deleted.length) throw new ApiError(404, 'Student not found.')
    return json({ ok: true })
  }

  if (path === 'attendance' && req.method === 'POST') {
    const data = await body(req)
    const targetId = user.role === 'admin' && data.studentId ? Number(data.studentId) : user.id
    const attendanceDate = validDate(data.date)
    const status = text(data.status, 'Status', 6, 7).toLowerCase()
    if (!['present', 'absent'].includes(status)) throw new ApiError(400, 'Status must be present or absent.')
    const day = new Date(`${attendanceDate}T00:00:00Z`).getUTCDay()
    const [holiday] = await db.select().from(holidays).where(eq(holidays.date, attendanceDate)).limit(1)
    if (day === 0 || holiday) throw new ApiError(400, 'Attendance cannot be marked on a holiday.')
    const note = optionalText(data.dailyNote, 500) ?? ''
    const [record] = await db.insert(attendance).values({ studentId: targetId, date: attendanceDate, status, dailyNote: note }).onConflictDoUpdate({
      target: [attendance.studentId, attendance.date],
      set: { status, dailyNote: note, updatedAt: new Date() },
    }).returning()
    return json({ attendance: record })
  }

  const attendanceMatch = path.match(/^attendance\/(\d{4}-\d{2}-\d{2})$/)
  if (attendanceMatch && req.method === 'DELETE') {
    const targetId = user.role === 'admin' && url.searchParams.get('studentId') ? Number(url.searchParams.get('studentId')) : user.id
    await db.delete(attendance).where(and(eq(attendance.studentId, targetId), eq(attendance.date, attendanceMatch[1])))
    return json({ ok: true })
  }

  if (path === 'holidays' && req.method === 'POST') {
    requireAdmin(user)
    const data = await body(req)
    const holidayDate = validDate(data.date)
    const [holiday] = await db.insert(holidays).values({ date: holidayDate, name: text(data.name, 'Holiday name', 2, 100), createdBy: user.id }).onConflictDoUpdate({
      target: holidays.date,
      set: { name: text(data.name, 'Holiday name', 2, 100), createdBy: user.id },
    }).returning()
    await db.delete(attendance).where(eq(attendance.date, holidayDate))
    return json({ holiday })
  }

  const holidayMatch = path.match(/^holidays\/(\d{4}-\d{2}-\d{2})$/)
  if (holidayMatch && req.method === 'DELETE') {
    requireAdmin(user)
    await db.delete(holidays).where(eq(holidays.date, holidayMatch[1]))
    return json({ ok: true })
  }

  if (path === 'password' && req.method === 'POST') {
    const data = await body(req)
    const currentPassword = text(data.currentPassword, 'Current password', 1, 100)
    if (!verifyPassword(currentPassword, user.passwordHash)) throw new ApiError(401, 'Current password is incorrect.')
    const newPassword = text(data.newPassword, 'New password', 8, 100)
    await db.update(users).set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() }).where(eq(users.id, user.id))
    await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, sessionId(context.cookies.get(SESSION_COOKIE) ?? ''))))
    return json({ ok: true })
  }

  if (path === 'export' && req.method === 'GET') {
    requireAdmin(user)
    const rows = await db.select({ attendance, student: users }).from(attendance).innerJoin(users, eq(users.id, attendance.studentId)).orderBy(desc(attendance.date))
    const escape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [
      ['Date', 'Roll Number', 'Student', 'Department', 'Year', 'Status', 'Daily Note'].map(escape).join(','),
      ...rows.map(({ attendance: record, student }) => [record.date, student.rollNumber, student.name, student.department, student.year, record.status, record.dailyNote].map(escape).join(',')),
    ].join('\n')
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="campusday-attendance.csv"' } })
  }

  if (path === 'reset-workspace' && req.method === 'POST') {
    requireAdmin(user)
    const data = await body(req)
    const password = text(data.password, 'Password', 1, 100)
    if (!verifyPassword(password, user.passwordHash)) throw new ApiError(401, 'Administrator password is incorrect.')
    await db.delete(attendance)
    await db.delete(holidays)
    await db.delete(sessions)
    await db.delete(users)
    context.cookies.delete(SESSION_COOKIE)
    return json({ ok: true, needsSetup: true })
  }

  throw new ApiError(404, 'API route not found.')
}

export default async (req: Request, context: Context) => {
  try {
    return await route(req, context)
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status)
    if (error instanceof Error && error.message.toLowerCase().includes('unique')) {
      return json({ error: 'That roll number is already in use.' }, 409)
    }
    console.error('CampusDay API error', error instanceof Error ? error.message : 'Unknown error')
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
}

export const config: Config = {
  path: '/api/*',
}
