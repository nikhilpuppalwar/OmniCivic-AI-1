import { useEffect, useState, useRef, type ChangeEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import { ArrowLeft, MapPin, ExternalLink, Compass, UploadCloud, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { api, type IncidentContext } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export default function AssignmentDetailPage() {
  const { incidentId } = useParams<{ incidentId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [incident, setIncident] = useState<IncidentContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Verification form state
  const [photoName, setPhotoName] = useState('resolved_leak_correct.jpg');
  const [photoPreview, setPhotoPreview] = useState('');
  const [lat, setLat] = useState<string>('');
  const [lon, setLon] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [gpsStatus, setGpsStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);

  const loadIncident = async () => {
    if (!incidentId) return;
    try {
      const inc = await api.getIncident(incidentId);
      setIncident(inc);
      if (inc.cluster?.center_lat && !lat) setLat(String(inc.cluster.center_lat));
      if (inc.cluster?.center_lon && !lon) setLon(String(inc.cluster.center_lon));
    } catch (err: any) {
      setError(err?.message || 'Unable to load assignment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIncident();
  }, [incidentId]);

  useEffect(() => {
    if (!incident || !mapRef.current || leafletMapRef.current) return;
    const clat = incident.cluster?.center_lat ?? 19.1190;
    const clon = incident.cluster?.center_lon ?? 72.8470;
    const map = L.map(mapRef.current).setView([clat, clon], 15);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    L.marker([clat, clon]).addTo(map);
    leafletMapRef.current = map;
    return () => {
      map.remove();
      leafletMapRef.current = null;
    };
  }, [incident]);

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unsupported in this browser. Enter coordinates manually below.');
      return;
    }
    setGpsStatus('Detecting GPS...');
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLat(pos.coords.latitude.toFixed(6));
        setLon(pos.coords.longitude.toFixed(6));
        setGpsStatus(`GPS locked (accuracy ~${Math.round(pos.coords.accuracy)}m)`);
      },
      () => setGpsStatus('GPS permission denied. Use manual coordinate override below.'),
      { timeout: 10000 }
    );
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleVerify = async () => {
    if (!incident) return;
    setError('');
    const numLat = parseFloat(lat);
    const numLon = parseFloat(lon);
    if (Number.isNaN(numLat) || Number.isNaN(numLon)) {
      setError('Valid latitude and longitude are required.');
      return;
    }
    setSubmitting(true);
    try {
      await api.submitResolution(incident.incident_id, {
        after_photo: photoName || 'resolved_leak_correct.jpg',
        after_latitude: numLat,
        after_longitude: numLon,
        notes,
      });
      await api.verifyResolution(incident.incident_id);
      await loadIncident();
    } catch (err: any) {
      setError(err?.message || 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 760, margin: '40px auto', display: 'flex', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
        <Loader2 size={18} className="spin" />
        <span>Loading assignment...</span>
      </div>
    );
  }

  if (error && !incident) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '40px auto', padding: 28, textAlign: 'center', color: 'var(--critical)' }}>
        <AlertTriangle size={28} style={{ margin: '0 auto 10px' }} />
        <div style={{ fontWeight: 700 }}>{error}</div>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/assignments')} style={{ marginTop: 14 }}>
          Back to My Assignments
        </button>
      </div>
    );
  }

  if (!incident) return null;

  const steps = incident.response_plan?.steps || [];
  const myStep = steps.find(s => !user?.department || s.department === user.department) || steps[0];
  const clat = incident.cluster?.center_lat ?? 19.1190;
  const clon = incident.cluster?.center_lon ?? 72.8470;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${clat},${clon}`;
  const resResult = incident.resolution?.verification_result;

  return (
    <div style={{ maxWidth: 780, margin: '20px auto 60px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <button
        type="button"
        onClick={() => navigate('/assignments')}
        className="btn btn-secondary"
        style={{ width: 'fit-content', gap: 6, minHeight: 40 }}
      >
        <ArrowLeft size={14} />
        <span>Back to My Assignments</span>
      </button>

      {/* Work Order Header */}
      <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 15, fontWeight: 800, color: 'var(--brand)' }}>
            {incident.incident_id}
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 4, background: 'var(--bg-tertiary)', border: '1px solid var(--border)' }}>
            {incident.status}
          </span>
        </div>

        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
          {myStep?.department_name || 'Field Repair Task'}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
          {myStep?.action || 'Complete assigned repair and submit geotagged photo evidence.'}
        </p>

        {myStep?.depends_on && myStep.depends_on.length > 0 && (
          <div style={{ fontSize: 12, padding: '8px 12px', borderRadius: 6, background: 'rgba(245,158,11,0.1)', color: 'var(--high)' }}>
            Prerequisite department(s): <strong>{myStep.depends_on.join(', ')}</strong>
          </div>
        )}
      </div>

      {/* Location Map + Open in Maps */}
      <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <MapPin size={14} color="var(--brand)" />
            Location ({clat.toFixed(4)}, {clon.toFixed(4)})
          </span>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary"
            style={{ fontSize: 12, textDecoration: 'none', gap: 5, minHeight: 36 }}
          >
            <span>Open in Maps</span>
            <ExternalLink size={12} />
          </a>
        </div>
        <div style={{ position: 'relative', isolation: 'isolate', zIndex: 0, height: 200, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
          <div ref={mapRef} style={{ width: '100%', height: '100%' }} />
        </div>
      </div>

      {/* Before Photo (No citizen PII) */}
      {incident.resolution?.before_photo && (
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Site Condition Photo</span>
          <img
            src={`/seed-images/${incident.resolution.before_photo}`}
            alt="Before repair"
            style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}
          />
        </div>
      )}

      {/* Submit Repair Proof & Verify */}
      <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
          Submit Repair Photo &amp; GPS Verification
        </h2>

        {error && (
          <div style={{ fontSize: 13, color: 'var(--critical)', padding: '8px 12px', borderRadius: 6, background: 'rgba(239,68,68,0.1)' }}>
            {error}
          </div>
        )}

        {resResult && resResult !== 'PENDING' && (
          <div style={{
            padding: 12, borderRadius: 8, fontSize: 13,
            background: resResult === 'RESOLUTION_VERIFIED' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
            color: resResult === 'RESOLUTION_VERIFIED' ? 'var(--success)' : 'var(--critical)',
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <CheckCircle2 size={16} />
            <div>
              <strong>{resResult}</strong> — {incident.resolution?.verification_details}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <label htmlFor="field-after-photo" className="btn btn-secondary" style={{ minHeight: 44, cursor: 'pointer', gap: 6 }}>
            <UploadCloud size={15} />
            <span>Upload After Photo</span>
          </label>
          <input id="field-after-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} style={{ display: 'none' }} />
          {user?.is_demo && (
            <select
              aria-label="Demo verification preset"
              value={photoName}
              onChange={e => setPhotoName(e.target.value)}
              style={{ maxWidth: '100%', width: '100%', padding: '8px 12px', borderRadius: 8, minHeight: 44, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
            >
              <option value="resolved_leak_correct.jpg">Demo: Valid Repair (resolved_leak_correct.jpg)</option>
              <option value="resolved_leak_wrong.jpg">Demo: Mismatched Photo (resolved_leak_wrong.jpg)</option>
            </select>
          )}
        </div>

        {photoPreview && (
          <img src={photoPreview} alt="After preview" style={{ width: 160, height: 110, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" onClick={handleCaptureGps} className="btn btn-secondary" style={{ minHeight: 44, gap: 6 }}>
            <Compass size={15} />
            <span>Capture GPS</span>
          </button>
          <input
            type="text"
            aria-label="Latitude"
            value={lat}
            onChange={e => setLat(e.target.value)}
            placeholder="Latitude"
            style={{ width: 120, padding: '8px 10px', borderRadius: 8, minHeight: 44, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
          <input
            type="text"
            aria-label="Longitude"
            value={lon}
            onChange={e => setLon(e.target.value)}
            placeholder="Longitude"
            style={{ width: 120, padding: '8px 10px', borderRadius: 8, minHeight: 44, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
        </div>
        {gpsStatus && <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{gpsStatus}</div>}

        <input
          type="text"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Field repair notes (optional)"
          style={{ padding: '10px 12px', borderRadius: 8, minHeight: 44, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 14 }}
        />

        <button
          type="button"
          disabled={submitting}
          onClick={handleVerify}
          className="btn btn-primary"
          style={{ minHeight: 48, justifyContent: 'center', fontSize: 14, fontWeight: 700, gap: 8 }}
        >
          {submitting ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
          <span>{submitting ? 'Submitting & Verifying...' : 'Submit & Verify Resolution'}</span>
        </button>
      </div>
    </div>
  );
}
