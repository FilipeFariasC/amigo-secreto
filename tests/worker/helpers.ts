import { exports } from 'cloudflare:workers'
import { expect } from 'vitest'
import type {
  AcceptInvitationResponse,
  ApiProblem,
  CreateInvitationResponse,
  EventDetail,
  InvitationKind,
  PublicUser,
} from '../../shared/types'
import { testEnv } from './setup'

export const ORIGIN = 'http://localhost:8787'

export type Json = Record<string, unknown>

export interface TestClient {
  cookie: string
  user: PublicUser
  get(path: string): Promise<Response>
  post(path: string, body?: unknown): Promise<Response>
  put(path: string, body?: unknown): Promise<Response>
  patch(path: string, body?: unknown): Promise<Response>
  delete(path: string): Promise<Response>
}

export const fetchApp = (path: string, init?: RequestInit): Promise<Response> => {
  const worker = exports as unknown as {
    default: { fetch(input: string, init?: RequestInit): Promise<Response> }
  }
  return worker.default.fetch(`${ORIGIN}${path}`, init)
}

export const anonymous = {
  get: (path: string) => fetchApp(path),
  post: (path: string, body: unknown = {}) =>
    fetchApp(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify(body),
    }),
}

export const signIn = async (email: string, name: string): Promise<TestClient> => {
  const response = await anonymous.post('/api/auth/dev', { email, name })
  expect(response.status).toBe(200)

  const setCookie = response.headers.get('set-cookie')
  expect(setCookie).toBeTruthy()
  const cookie = (setCookie as string).split(';')[0] as string
  expect(setCookie).toContain('HttpOnly')

  const payload = (await response.json()) as { user: PublicUser }

  const client = (method: string) => (path: string, body?: unknown) =>
    fetchApp(path, {
      method,
      headers: {
        cookie,
        origin: ORIGIN,
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })

  return {
    cookie,
    user: payload.user,
    get: (path) => fetchApp(path, { headers: { cookie } }),
    post: (path, body = {}) => client('POST')(path, body),
    put: (path, body = {}) => client('PUT')(path, body),
    patch: (path, body = {}) => client('PATCH')(path, body),
    delete: (path) => client('DELETE')(path, {}),
  }
}

export const failure = async (
  response: Response,
  status: number,
  code: string,
): Promise<ApiProblem> => {
  const problem = (await response.json()) as ApiProblem
  expect(response.status).toBe(status)
  expect(problem.code).toBe(code)
  return problem
}

export interface EventOverrides {
  title?: string
  description?: string
  location?: string
  timezone?: string
  startsAtLocal?: string
  deadlineLocal?: string
  revealToOrganizer?: boolean
  showGroupHints?: boolean
  budget?: { minMinor?: number; maxMinor: number } | null
}

export const createEvent = async (
  client: TestClient,
  overrides: EventOverrides = {},
): Promise<EventDetail> => {
  const response = await client.post('/api/events', {
    title: 'Christmas Amigo Secreto',
    location: 'The living room',
    timezone: 'UTC',
    startsAtLocal: '2030-12-24T20:00',
    deadlineLocal: '2030-12-20T20:00',
    revealToOrganizer: false,
    ...overrides,
  })

  expect(response.status).toBe(201)
  const payload = (await response.json()) as { event: EventDetail }
  return payload.event
}

export const createInvite = async (
  organizer: TestClient,
  eventId: string,
  email = '',
  kind: InvitationKind = 'personal',
): Promise<CreateInvitationResponse> => {
  const response = await organizer.post(`/api/events/${eventId}/invitations`, { email, kind })
  expect(response.status).toBe(201)
  return (await response.json()) as CreateInvitationResponse
}

export const joinEvent = async (
  organizer: TestClient,
  eventId: string,
  invitee: TestClient,
): Promise<AcceptInvitationResponse> => {
  const invitation = await createInvite(organizer, eventId)
  const response = await invitee.post(`/api/invitations/${invitation.token}/accept`, {})
  expect(response.status).toBe(200)
  return (await response.json()) as AcceptInvitationResponse
}

export const drawEvent = async (organizer: TestClient, eventId: string): Promise<void> => {
  const response = await organizer.post(`/api/events/${eventId}/draw`, {})
  expect(response.status).toBe(201)
}

export const confirmEvent = async (
  organizer: TestClient,
  eventId: string,
): Promise<EventDetail> => {
  const response = await organizer.post(`/api/events/${eventId}/confirm`, {})
  expect(response.status).toBe(200)
  const payload = (await response.json()) as { event: EventDetail }
  return payload.event
}

export const expireDeadline = async (eventId: string): Promise<void> => {
  await testEnv.DB.prepare('UPDATE events SET invitation_deadline = ? WHERE id = ?')
    .bind(new Date(Date.now() - 60_000).toISOString(), eventId)
    .run()
}

export const setStartInPast = async (eventId: string, daysAgo: number): Promise<void> => {
  const instant = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString()
  await testEnv.DB.prepare('UPDATE events SET starts_at = ? WHERE id = ?')
    .bind(instant, eventId)
    .run()
}

export const getJson = async <T>(response: Response): Promise<T> => (await response.json()) as T
