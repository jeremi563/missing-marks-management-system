import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle, MapPin, QrCode, ShieldCheck } from 'lucide-react'
import { checkInStudentAttendance } from '../../api/student'
import '../../styles/StudentAttendanceCheckIn.css'

const MAX_LOCATION_ACCURACY_METERS = 50
const COARSE_LOCATION_OPTIONS = { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
const GPS_LOCATION_OPTIONS = { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 }

function readPosition(geolocation, options) {
  return new Promise((resolve, reject) => {
    try {
      geolocation.getCurrentPosition(resolve, reject, options)
    } catch (error) {
      reject(error)
    }
  })
}

async function getDeviceLocation(geolocation) {
  let coarsePosition
  try {
    coarsePosition = await readPosition(geolocation, COARSE_LOCATION_OPTIONS)
  } catch (error) {
    if (error?.code === 1) throw error
  }
  if (coarsePosition?.coords?.accuracy <= MAX_LOCATION_ACCURACY_METERS) return coarsePosition
  return readPosition(geolocation, GPS_LOCATION_OPTIONS)
}

const LOCATION_ERRORS = {
  1: 'Location permission was denied. Tap the lock icon in your browser’s address bar, allow Location for this site, then try again.',
  2: 'Your device could not determine its location. Turn on Location / GPS (and Wi-Fi if available), then try again.',
  3: 'Finding your location took too long. Check that Location is on and try again, ideally near a window or doorway.',
}

export default function StudentAttendanceCheckIn() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get('token') || ''
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [checkingIn, setCheckingIn] = useState(false)
  const [permission, setPermission] = useState('prompt')

  useEffect(() => {
    let status
    let cancelled = false
    const sync = () => { if (status && !cancelled) setPermission(status.state) }
    navigator.permissions?.query?.({ name: 'geolocation' })
      .then((value) => {
        status = value
        sync()
        status.onchange = sync
      })
      .catch(() => {})
    return () => {
      cancelled = true
      if (status) status.onchange = null
    }
  }, [])

  const submitCheckIn = async () => {
    setError('')
    setResult(null)
    if (!token) {
      setError('This attendance link is missing its check-in code. Ask your lecturer for a new link.')
      return
    }
    if (window.isSecureContext === false) {
      setError('Location only works on a secure (https) connection. Open the attendance link using https.')
      return
    }
    if (!navigator.geolocation) {
      setError('Location access is not available in this browser. Open the link in Chrome, Safari or Firefox on your phone.')
      return
    }

    setCheckingIn(true)
    try {
      const position = await getDeviceLocation(navigator.geolocation)
      const { coords } = position
      if (!Number.isFinite(coords.accuracy) || coords.accuracy > MAX_LOCATION_ACCURACY_METERS) {
        setError(`Your GPS accuracy is too low. Required accuracy is ${MAX_LOCATION_ACCURACY_METERS} metres or better. Move near a window or outdoors and retry.`)
        return
      }
      const capturedAt = new Date(position.timestamp ?? Date.now()).toISOString()
      const response = await checkInStudentAttendance({
        token,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracyMeters: coords.accuracy,
        capturedAt,
      })
      setResult(response?.data ?? response)
      navigate('/student/attendance/check-in', { replace: true })
    } catch (locationError) {
      setError(LOCATION_ERRORS[locationError?.code] || 'Unable to access your device location.')
    } finally {
      setCheckingIn(false)
    }
  }

  return (
    <section className="student-attendance-checkin">
      <header>
        <span className="student-attendance-checkin-icon"><QrCode size={22} /></span>
        <p className="eyebrow">STUDENT PORTAL</p>
        <h1>Attendance check-in</h1>
        <p>Allow location access so the system can verify that you are within the configured classroom boundary.</p>
      </header>

      {error && <div className="form-alert" role="alert">{error}</div>}
      {permission === 'denied' && !result && !error && (
        <div className="form-alert" role="alert">
          Location is blocked for this site. Allow it from your browser’s site settings (the lock icon beside the address), then tap the button below.
        </div>
      )}
      {result && (
        <div className="student-attendance-checkin-success" role="status">
          <CheckCircle size={22} />
          <div>
            <strong>Attendance recorded</strong>
            <p>{result.session?.courseUnit?.code} — {result.session?.courseUnit?.name}</p>
            {result.session?.classroomName && <small>{result.session.classroomName}</small>}
            {result.session?.sessionType === 'CAT' && result.catSubmission?.status === 'PENDING_REVIEW' && (
              <p role="status">Your CAT submission is awaiting lecturer verification.</p>
            )}
            {result.session?.sessionType === 'EXAM' && result.record?.examVerificationStatus === 'PENDING_REVIEW' && (
              <p role="status">Your examination attendance is awaiting lecturer verification.</p>
            )}
            {result.session?.sessionType === 'CAT' && result.catSubmission?.status === 'REJECTED' && (
              <p role="status">A CAT submission already exists with status Rejected. Review its decision reason in attendance history.</p>
            )}
          </div>
        </div>
      )}

      {!result && (
        <div className="student-attendance-checkin-actions">
          <p><MapPin size={16} /><span>When your browser asks, choose <strong>Allow</strong> for location. An approximate position is enough; the server verifies the classroom boundary.</span></p>
          <p><ShieldCheck size={16} /><span>Your fresh location reading is validated on the server and is not saved with the attendance record.</span></p>
          <button className="button button-primary" type="button" onClick={submitCheckIn} disabled={checkingIn || !token}>
            <MapPin size={16} />{checkingIn ? 'Checking your location…' : 'Verify location and check in'}
          </button>
          {!token && <small>Scan a current attendance QR code or open the link sent by your lecturer.</small>}
        </div>
      )}
    </section>
  )
}
