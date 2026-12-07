import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import StudentAttendanceCheckIn from '../../src/features/student/StudentAttendanceCheckIn'

vi.mock('../../src/api/student', () => ({
  checkInStudentAttendance: vi.fn(),
}))

import { checkInStudentAttendance } from '../../src/api/student'

function position(latitude, longitude, accuracy) {
  return { coords: { latitude, longitude, accuracy }, timestamp: Date.now() }
}

function createGeolocation(...outcomes) {
  const queue = [...outcomes]
  return {
    getCurrentPosition: vi.fn((onSuccess, onError) => {
      const next = queue.shift()
      queueMicrotask(() => (next?.error ? onError({ code: next.error }) : onSuccess(next)))
    }),
  }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('StudentAttendanceCheckIn', () => {
  it('submits the QR token with the device location and shows the recorded session', async () => {
    const geolocation = createGeolocation(position(-1.286389, 36.817223, 10))
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })
    checkInStudentAttendance.mockResolvedValue({
      success: true,
      data: {
        session: {
          courseUnit: { code: 'IN101', name: 'Computing' },
          classroomName: 'Room 1',
        },
      },
    })

    render(
      <MemoryRouter initialEntries={['/student/attendance/check-in?token=' + 'a'.repeat(64)]}>
        <StudentAttendanceCheckIn />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Verify location and check in/ }))

    await waitFor(() => {
      expect(checkInStudentAttendance).toHaveBeenCalledWith({
        token: 'a'.repeat(64),
        latitude: -1.286389,
        longitude: 36.817223,
        accuracyMeters: 10,
        capturedAt: expect.any(String),
      })
    })
    expect(await screen.findByText('Attendance recorded')).not.toBeNull()
    expect(screen.getByText('IN101 — Computing')).not.toBeNull()
    expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(geolocation.getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: false,
      timeout: 12000,
      maximumAge: 60000,
    })
  })

  it('falls back to a GPS reading when the quick coarse lookup fails', async () => {
    const geolocation = createGeolocation({ error: 3 }, position(-1.286389, 36.817223, 35))
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })
    checkInStudentAttendance.mockResolvedValue({ success: true, data: {} })

    render(
      <MemoryRouter initialEntries={['/student/attendance/check-in?token=' + 'a'.repeat(64)]}>
        <StudentAttendanceCheckIn />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Verify location and check in/ }))

    await waitFor(() => {
      expect(checkInStudentAttendance).toHaveBeenCalledWith({
        token: 'a'.repeat(64),
        latitude: -1.286389,
        longitude: 36.817223,
        accuracyMeters: 35,
        capturedAt: expect.any(String),
      })
    })
    expect(geolocation.getCurrentPosition).toHaveBeenCalledTimes(2)
    expect(geolocation.getCurrentPosition.mock.calls[1][2]).toMatchObject({ enableHighAccuracy: true })
  })

  it('rejects a poor-accuracy reading without submitting attendance', async () => {
    const geolocation = createGeolocation(
      position(-1.286389, 36.817223, 6000),
      position(-1.286389, 36.817223, 6000),
    )
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })

    render(
      <MemoryRouter initialEntries={['/student/attendance/check-in?token=' + 'a'.repeat(64)]}>
        <StudentAttendanceCheckIn />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Verify location and check in/ }))

    expect(await screen.findByText(/Required accuracy is 50 metres or better/)).not.toBeNull()
    expect(checkInStudentAttendance).not.toHaveBeenCalled()
  })

  it('tells the student when a CAT check-in created a submission pending verification', async () => {
    const geolocation = createGeolocation(position(-1.286389, 36.817223, 10))
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: geolocation,
    })
    checkInStudentAttendance.mockResolvedValue({
      success: true,
      data: {
        session: {
          sessionType: 'CAT',
          courseUnit: { code: 'IN101', name: 'Computing' },
        },
        catSubmission: { status: 'PENDING_REVIEW' },
      },
    })
    render(
      <MemoryRouter initialEntries={['/student/attendance/check-in?token=' + 'a'.repeat(64)]}>
        <StudentAttendanceCheckIn />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Verify location and check in/ }))
    expect(await screen.findByText('Your CAT submission is awaiting lecturer verification.')).not.toBeNull()
  })

  it('tells the student when an examination check-in is pending lecturer verification', async () => {
    const geolocation = createGeolocation(position(-1.286389, 36.817223, 10))
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: geolocation,
    })
    checkInStudentAttendance.mockResolvedValue({
      success: true,
      data: {
        session: { sessionType: 'EXAM', courseUnit: { code: 'IN101', name: 'Computing' } },
        record: { examVerificationStatus: 'PENDING_REVIEW' },
      },
    })
    render(
      <MemoryRouter initialEntries={['/student/attendance/check-in?token=' + 'a'.repeat(64)]}>
        <StudentAttendanceCheckIn />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Verify location and check in/ }))
    expect(await screen.findByText('Your examination attendance is awaiting lecturer verification.')).not.toBeNull()
  })

  it('explains that students need a valid scanned attendance link', () => {
    render(
      <MemoryRouter initialEntries={['/student/attendance/check-in']}>
        <StudentAttendanceCheckIn />
      </MemoryRouter>,
    )
    expect(screen.getByText('Scan a current attendance QR code or open the link sent by your lecturer.')).not.toBeNull()
    expect(screen.getByRole('button', { name: /Verify location and check in/ }).disabled).toBe(true)
  })
})
