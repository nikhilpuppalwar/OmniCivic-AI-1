import { useState, useEffect, useRef, useReducer, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import {
  Mic, Square, Volume2, VolumeX, Send, Sparkles, MapPin, Compass,
  Search, UploadCloud, ChevronDown, ChevronUp, CheckCircle2, AlertCircle,
  Loader2, Copy, Check, Trash2, MessageSquare, Shield, X, Info,
} from 'lucide-react';
import { api, API_BASE, type GeocodeResult, type VoiceInterpretation, type VoiceComplaintResponse } from '../lib/api';
import { blobTo16kMonoWavBase64 } from '../lib/wavEncoder';
import { useAuth } from '../context/AuthContext';

type LanguageCode = 'mr-IN' | 'hi-IN' | 'en-IN';
type EngineLabel = 'Wispr Flow' | 'Browser speech' | 'Typed' | 'Sample voice note';
type FieldSource = 'voice' | 'typed' | 'map' | 'gps' | 'none';

const ISSUE_CHIPS = [
  { id: 'WATER_LEAKAGE', label: 'Water leak' },
  { id: 'POTHOLE', label: 'Pothole' },
  { id: 'WATERLOGGING', label: 'Waterlogging' },
  { id: 'EXPOSED_WIRE', label: 'Exposed wire' },
  { id: 'GARBAGE_OVERFLOW', label: 'Garbage' },
  { id: 'DRAIN_BLOCKAGE', label: 'Drain block' },
  { id: 'ROAD_DAMAGE', label: 'Other' },
];

const SAMPLE_NOTES: Array<{ lang: LanguageCode; label: string; text: string }> = [
  { lang: 'hi-IN', label: 'Hinglish', text: 'Chakala signal ke paas pipe se paani beh raha hai, do din se.' },
  { lang: 'mr-IN', label: 'Marathi', text: 'चकाला सिग्नलजवळ पाईपमधून पाणी वाहतंय, दोन दिवसांपासून.' },
  { lang: 'hi-IN', label: 'Hindi', text: 'चकाला सिग्नल के पास पाइप से पानी बह रहा है, दो दिन से।' },
];

const LANG_ISO_MAP: Record<LanguageCode, string[]> = {
  'mr-IN': ['mr'],
  'hi-IN': ['hi'],
  'en-IN': ['en'],
};

const MAX_RECORD_SECONDS = 30;

interface FormState {
  issueType: string;
  description: string;
  transcript: string;
  durationText: string;
  address: string;
  ward: string;
  latitude: number | null;
  longitude: number | null;
  locationPrecision: 'exact' | 'approximate' | 'unknown';
  provenance: {
    issueType: FieldSource;
    description: FieldSource;
    location: FieldSource;
    durationText: FieldSource;
  };
}

type FormAction =
  | { type: 'APPLY_INTERPRETATION'; interp: VoiceInterpretation; transcript: string }
  | { type: 'SET_ISSUE'; issueType: string }
  | { type: 'SET_DESCRIPTION'; description: string; source?: FieldSource }
  | { type: 'SET_DURATION'; durationText: string }
  | { type: 'SET_LOCATION'; lat: number | null; lon: number | null; address: string; ward?: string; precision: 'exact' | 'approximate' | 'unknown'; source: FieldSource }
  | { type: 'RESET' };

const INITIAL_STATE: FormState = {
  issueType: '',
  description: '',
  transcript: '',
  durationText: '',
  address: '',
  ward: '',
  latitude: null,
  longitude: null,
  locationPrecision: 'approximate',
  provenance: { issueType: 'none', description: 'none', location: 'none', durationText: 'none' },
};

function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'APPLY_INTERPRETATION':
      return {
        ...state,
        transcript: action.transcript,
        description: action.transcript,
        issueType: action.interp.issue_type !== 'UNKNOWN' ? action.interp.issue_type : state.issueType,
        durationText: action.interp.duration_text || state.durationText,
        address: action.interp.location_text || state.address,
        ward: action.interp.location_coords?.ward || state.ward,
        latitude: action.interp.location_coords?.latitude ?? state.latitude,
        longitude: action.interp.location_coords?.longitude ?? state.longitude,
        locationPrecision: action.interp.location_coords ? 'approximate' : state.locationPrecision,
        provenance: {
          issueType: action.interp.issue_type !== 'UNKNOWN' ? 'voice' : state.provenance.issueType,
          description: 'voice',
          location: action.interp.location_coords ? 'voice' : state.provenance.location,
          durationText: action.interp.duration_text ? 'voice' : state.provenance.durationText,
        },
      };
    case 'SET_ISSUE':
      return {
        ...state,
        issueType: action.issueType,
        provenance: { ...state.provenance, issueType: 'typed' },
      };
    case 'SET_DESCRIPTION':
      return {
        ...state,
        description: action.description,
        provenance: { ...state.provenance, description: action.source || 'typed' },
      };
    case 'SET_DURATION':
      return {
        ...state,
        durationText: action.durationText,
        provenance: { ...state.provenance, durationText: 'typed' },
      };
    case 'SET_LOCATION':
      return {
        ...state,
        latitude: action.lat,
        longitude: action.lon,
        address: action.address,
        ward: action.ward ?? state.ward,
        locationPrecision: action.precision,
        provenance: { ...state.provenance, location: action.source },
      };
    case 'RESET':
      return INITIAL_STATE;
    default:
      return state;
  }
}

export default function ReportIssue() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, role } = useAuth();

  const showDemoTools =
    Boolean(user?.is_demo) ||
    searchParams.get('demo') === '1' ||
    import.meta.env.VITE_SHOW_DEMO_TOOLS === 'true';

  const [state, dispatch] = useReducer(formReducer, INITIAL_STATE);
  const [language, setLanguage] = useState<LanguageCode>('hi-IN');
  const [muted, setMuted] = useState(false);
  const [wisprAvailable, setWisprAvailable] = useState(false);

  // Voice capture state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [engineLabel, setEngineLabel] = useState<EngineLabel>('Typed');
  const [statusNote, setStatusNote] = useState('');
  const [transcribing, setTranscribing] = useState(false);

  // Interpretation & follow-up
  const [interpreting, setInterpreting] = useState(false);
  const [interpretation, setInterpretation] = useState<VoiceInterpretation | null>(null);
  const [followUpAnswer, setFollowUpAnswer] = useState('');
  const [followUpSkipped, setFollowUpSkipped] = useState(false);

  // Location & Map
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');

  // Optional section (collapsed by default)
  const [showOptional, setShowOptional] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState('');
  const [citizenName, setCitizenName] = useState('');
  const [phone, setPhone] = useState('');

  // Demo tools
  const [seedImages, setSeedImages] = useState<string[]>([]);
  const [selectedSeedImage, setSelectedSeedImage] = useState('');

  // Submit & Confirmation
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<VoiceComplaintResponse | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [deletedVoice, setDeletedVoice] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const animFrameRef = useRef<number | null>(null);
  const section2Ref = useRef<HTMLDivElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  // Prefill ONLY saved name if logged in (never phone or "Anonymous")
  useEffect(() => {
    if (user?.name && !user.is_demo && !citizenName) {
      setCitizenName(user.name);
    }
  }, [user]);

  useEffect(() => {
    api.voiceEngines()
      .then(res => setWisprAvailable(Boolean(res.wispr_available)))
      .catch(() => setWisprAvailable(false));

    if (showDemoTools) {
      api.getSeedImages().then(res => setSeedImages(res.images || [])).catch(() => {});
    }

    return () => stopAllAudio();
  }, [showDemoTools]);

  // Initialize / update Leaflet map when expanded
  useEffect(() => {
    if (!showMap || !mapContainerRef.current) return;
    const lat = state.latitude ?? 19.1190;
    const lon = state.longitude ?? 72.8470;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current).setView([lat, lon], 14);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap',
      }).addTo(map);

      const marker = L.marker([lat, lon], { draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        dispatch({
          type: 'SET_LOCATION',
          lat: Number(pos.lat.toFixed(6)),
          lon: Number(pos.lng.toFixed(6)),
          address: state.address || `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}`,
          precision: 'exact',
          source: 'map',
        });
      });

      map.on('click', (ev: L.LeafletMouseEvent) => {
        marker.setLatLng(ev.latlng);
        dispatch({
          type: 'SET_LOCATION',
          lat: Number(ev.latlng.lat.toFixed(6)),
          lon: Number(ev.latlng.lng.toFixed(6)),
          address: state.address || `${ev.latlng.lat.toFixed(4)}, ${ev.latlng.lng.toFixed(4)}`,
          precision: 'exact',
          source: 'map',
        });
      });

      mapInstanceRef.current = map;
      markerRef.current = marker;
    } else {
      mapInstanceRef.current.setView([lat, lon], 14);
      markerRef.current?.setLatLng([lat, lon]);
    }
  }, [showMap, state.latitude, state.longitude]);

  useEffect(() => {
    if (!showMap && mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    }
  }, [showMap]);

  const speakText = (text: string, lang: string) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      window.speechSynthesis.speak(u);
    } catch {}
  };

  const stopAllAudio = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    try { mediaRecorderRef.current?.stop(); } catch {}
    mediaStreamRef.current?.getTracks().forEach(t => t.stop());
    try { recognitionRef.current?.stop(); } catch {}
    setIsRecording(false);
    setAudioLevel(0);
  };

  const runInterpret = async (textToInterpret: string, lang: LanguageCode) => {
    if (!textToInterpret.trim()) return;
    setInterpreting(true);
    setError('');
    try {
      const res = await api.voiceInterpret({ transcript: textToInterpret.trim(), language: lang });
      setInterpretation(res);
      setFollowUpSkipped(false);
      dispatch({ type: 'APPLY_INTERPRETATION', interp: res, transcript: textToInterpret.trim() });
      speakText(res.follow_up_question, res.follow_up_language);
      setTimeout(() => section2Ref.current?.focus(), 50);
    } catch (err: any) {
      setError(err?.message || 'Could not interpret complaint.');
    } finally {
      setInterpreting(false);
    }
  };

  const startBrowserSpeech = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusNote('Browser speech is not supported here. Please type below or try a sample voice note.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = language;
    rec.interimResults = true;
    rec.continuous = true;

    let finalBuffer = state.description;
    rec.onresult = (event: any) => {
      let newlyFinal = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) newlyFinal += res[0].transcript + ' ';
        else interim += res[0].transcript;
      }
      if (newlyFinal.trim()) {
        finalBuffer = newlyFinal.trim();
        dispatch({ type: 'SET_DESCRIPTION', description: finalBuffer, source: 'voice' });
        setEngineLabel('Browser speech');
      }
      setInterimText(interim);
    };

    rec.onerror = (ev: any) => {
      setStatusNote(
        ev?.error === 'not-allowed'
          ? 'Microphone permission denied. Please type below or try a sample voice note.'
          : 'Speech recognition unavailable. Please type below or try a sample voice note.'
      );
      setIsRecording(false);
    };

    rec.onend = () => {
      setIsRecording(false);
      setInterimText('');
      if (finalBuffer.trim()) runInterpret(finalBuffer, language);
    };

    recognitionRef.current = rec;
    setIsRecording(true);
    setStatusNote('Listening via browser speech...');
    rec.start();
  };

  const handleMicToggle = async () => {
    setError('');
    if (isRecording) {
      stopAllAudio();
      return;
    }

    if (wisprAvailable && typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        chunksRef.current = [];
        const mimeType = MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
            animFrameRef.current = requestAnimationFrame(tick);
          };
          tick();
        }

        recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
        recorder.onstop = async () => {
          if (timerRef.current) window.clearInterval(timerRef.current);
          if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
          stream.getTracks().forEach(t => t.stop());
          setAudioLevel(0);
          setIsRecording(false);

          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size < 500) {
            setStatusNote('Recording was too short. Please try again or type below.');
            return;
          }
          setTranscribing(true);
          setStatusNote('Transcribing with Wispr Flow...');
          try {
            const wavB64 = await blobTo16kMonoWavBase64(blob);
            const res = await api.voiceTranscribe({ audio_wav_base64: wavB64, language: LANG_ISO_MAP[language] });
            setEngineLabel('Wispr Flow');
            setStatusNote(`Transcribed with Wispr Flow (${res.latency_ms} ms)`);
            await runInterpret(res.text, language);
          } catch {
            setStatusNote('Wispr Flow unavailable — switched to browser/text fallback.');
            startBrowserSpeech();
          } finally {
            setTranscribing(false);
          }
        };

        recorder.start();
        setIsRecording(true);
        setRecordSeconds(0);
        setStatusNote('Recording (max 30s)...');
        timerRef.current = window.setInterval(() => {
          setRecordSeconds(prev => {
            if (prev + 1 >= MAX_RECORD_SECONDS) {
              stopAllAudio();
              return MAX_RECORD_SECONDS;
            }
            return prev + 1;
          });
        }, 1000);
        return;
      } catch (err: any) {
        if (err?.name === 'NotAllowedError') {
          setStatusNote('Microphone permission denied. Please type below or try a sample voice note.');
          return;
        }
        startBrowserSpeech();
        return;
      }
    }

    startBrowserSpeech();
  };

  const handleSampleNote = async (sample: { lang: LanguageCode; text: string }) => {
    setLanguage(sample.lang);
    setEngineLabel('Sample voice note');
    setStatusNote('Sample voice note loaded.');
    await runInterpret(sample.text, sample.lang);
  };

  const handleGeocodeSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const res = await api.geocode(searchQuery.trim());
      setSearchResults(res.results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is not supported in this browser.');
      return;
    }
    setGpsStatus('Detecting GPS...');
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        dispatch({
          type: 'SET_LOCATION',
          lat,
          lon,
          address: `GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
          precision: 'exact',
          source: 'gps',
        });
        setGpsStatus('GPS location locked.');
      },
      () => setGpsStatus('Location permission denied. Search a landmark or mark as unknown.'),
      { timeout: 10000 }
    );
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);
    setSelectedSeedImage('');
    const reader = new FileReader();
    reader.onload = () => setFilePreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    setError('');
    const combinedDesc = followUpAnswer.trim()
      ? `${state.description.trim()} (Landmark: ${followUpAnswer.trim()})`
      : state.description.trim();

    if (!combinedDesc) {
      setError('Please speak or type your complaint before filing.');
      return;
    }

    if (state.locationPrecision !== 'unknown' && (state.latitude === null || state.longitude === null)) {
      setError('Please select a landmark, use GPS, or choose "I\'m not sure of the exact place".');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitReport({
        description: combinedDesc,
        transcript: state.transcript || combinedDesc,
        interpretation,
        source: engineLabel === 'Typed' && uploadedFile ? 'photo' : engineLabel === 'Typed' ? 'text' : 'voice',
        language,
        stt_engine: engineLabel,
        latitude: state.latitude,
        longitude: state.longitude,
        address: state.address,
        ward: state.ward,
        location_precision: state.locationPrecision,
        duration_text: state.durationText,
        issue_type: state.issueType,
        field_provenance: state.provenance,
        citizen_name: citizenName.trim(),
        phone: phone.trim(),
        image_file: uploadedFile,
        image_filename: selectedSeedImage || undefined,
      });
      setConfirmation(res);
    } catch (err: any) {
      setError(err?.message || 'Could not file complaint. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Confirmation Screen ─────────────────────────────────────────────────────
  if (confirmation) {
    const displayId = confirmation.citizen_report_id || confirmation.report_id;
    const isOfficerOrAdmin = role === 'OFFICER' || role === 'ADMIN';

    return (
      <div style={{ maxWidth: 600, margin: '32px auto' }}>
        <div className="card" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 18, textAlign: 'center' }}>
          <div style={{
            width: 56, height: 56, borderRadius: '50%',
            background: 'rgba(16, 185, 129, 0.14)', color: 'var(--success)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto',
          }}>
            <CheckCircle2 size={28} />
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--success)' }}>
              Complaint Filed
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 8 }}>
              <span style={{ fontSize: 28, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-primary)' }}>
                {displayId}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(displayId).catch(() => {});
                  setCopiedId(true);
                  setTimeout(() => setCopiedId(false), 2000);
                }}
                aria-label="Copy complaint ID"
                className="btn btn-secondary"
                style={{ minHeight: 38, padding: '0 10px' }}
              >
                {copiedId ? <Check size={15} color="var(--success)" /> : <Copy size={15} />}
              </button>
            </div>
          </div>

          <div style={{ padding: 14, borderRadius: 8, background: 'var(--bg-primary)', border: '1px solid var(--border)', fontSize: 14, color: 'var(--text-primary)' }}>
            {confirmation.clustered
              ? `Added to a nearby incident cluster (${confirmation.cluster_count} correlated reports).`
              : 'Registered — municipal officers will review this complaint.'}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              onClick={() => speakText(confirmation.simulated_voice_update, 'hi-IN')}
              className="btn btn-secondary"
              style={{ minHeight: 48, justifyContent: 'center', gap: 8, fontSize: 14, fontWeight: 600 }}
            >
              <Volume2 size={18} color="#0D9488" />
              <span>Play voice update</span>
            </button>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic' }}>
              &ldquo;{confirmation.simulated_voice_update}&rdquo;
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
              <Info size={12} />
              <span>Simulated update — no real call or SMS was sent.</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              onClick={() => navigate(`/track/${confirmation.report_id}?token=${encodeURIComponent(confirmation.tracking_token)}`)}
              className="btn btn-primary"
              style={{ minHeight: 48, justifyContent: 'center', fontSize: 14, fontWeight: 700 }}
            >
              Track Complaint Status
            </button>

            {isOfficerOrAdmin && (
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="btn btn-secondary"
                style={{ minHeight: 44, justifyContent: 'center', fontSize: 13, fontWeight: 600 }}
              >
                Open in operations dashboard
              </button>
            )}

            {!deletedVoice ? (
              <button
                type="button"
                onClick={async () => {
                  await api.voiceDeleteData(confirmation.report_id, confirmation.tracking_token).catch(() => {});
                  setDeletedVoice(true);
                }}
                className="btn btn-secondary"
                style={{ minHeight: 42, justifyContent: 'center', gap: 6, color: 'var(--critical)', borderColor: 'rgba(239,68,68,0.3)' }}
              >
                <Trash2 size={14} />
                <span>Delete my voice data</span>
              </button>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--success)' }}>Voice transcript deleted.</div>
            )}

            <button
              type="button"
              onClick={() => {
                setConfirmation(null);
                setInterpretation(null);
                setFollowUpAnswer('');
                setUploadedFile(null);
                setFilePreview('');
                setSelectedSeedImage('');
                dispatch({ type: 'RESET' });
              }}
              style={{ background: 'none', border: 'none', color: 'var(--brand)', cursor: 'pointer', fontSize: 13, fontWeight: 600, padding: 8 }}
            >
              File another issue
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showSection2 = Boolean(state.description.trim() || interpretation);

  return (
    <div style={{ maxWidth: 840, margin: '12px auto 80px', display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Top Bar: Title + Language Selector */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            Report an Issue
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
            Mohalla Awaaz · Speak or type in Marathi, Hindi, Hinglish, or English. No login required.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <select
            aria-label="Select language"
            value={language}
            onChange={e => setLanguage(e.target.value as LanguageCode)}
            style={{
              padding: '8px 12px', borderRadius: 8, minHeight: 44,
              border: '1px solid var(--border)', background: 'var(--bg-secondary)',
              color: 'var(--text-primary)', fontSize: 13, fontWeight: 600,
            }}
          >
            <option value="mr-IN">Marathi (मराठी)</option>
            <option value="hi-IN">Hindi / Hinglish</option>
            <option value="en-IN">English (India)</option>
          </select>
          <button
            type="button"
            onClick={() => setMuted(m => !m)}
            aria-label={muted ? 'Unmute voice replies' : 'Mute voice replies'}
            className="btn btn-secondary"
            style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" aria-live="polite" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--critical)', fontSize: 13 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ── SECTION 1: SPEAK YOUR COMPLAINT ─────────────────────────────────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 20, borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#0D9488' }}>
            1. Speak your complaint (or type below)
          </span>
          <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4, background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            {engineLabel}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={transcribing}
            className="btn btn-primary"
            style={{
              minHeight: 56,
              padding: '0 26px',
              borderRadius: 28,
              background: isRecording ? '#EF4444' : '#0D9488',
              borderColor: isRecording ? '#EF4444' : '#0D9488',
              fontSize: 15,
              fontWeight: 700,
              gap: 10,
            }}
          >
            {transcribing ? <Loader2 size={20} className="spin" /> : isRecording ? <Square size={18} /> : <Mic size={20} />}
            <span>
              {transcribing
                ? 'Transcribing...'
                : isRecording
                ? `Stop (${recordSeconds}s / ${MAX_RECORD_SECONDS}s)`
                : 'Tap and speak'}
            </span>
          </button>

          {isRecording && (
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ height: 8, background: 'var(--bg-tertiary)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${audioLevel}%`, height: '100%', background: '#0D9488', transition: 'width 0.1s ease' }} />
              </div>
            </div>
          )}
        </div>

        {statusNote && (
          <div aria-live="polite" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{statusNote}</div>
        )}
        {interimText && (
          <div style={{ fontSize: 13, fontStyle: 'italic', color: 'var(--text-muted)' }}>Listening: {interimText}</div>
        )}

        {/* Plain, focusable textarea for typing or Wispr Flow desktop dictation */}
        <textarea
          id="report-description"
          rows={3}
          value={state.description}
          onChange={e => {
            dispatch({ type: 'SET_DESCRIPTION', description: e.target.value, source: 'typed' });
            setEngineLabel('Typed');
          }}
          placeholder="Describe the problem here (or speak above)..."
          style={{
            width: '100%', padding: 12, borderRadius: 8,
            border: '1px solid var(--border)', background: 'var(--bg-secondary)',
            color: 'var(--text-primary)', fontSize: 15, lineHeight: 1.5, resize: 'vertical',
          }}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Already use Wispr Flow? Click above and dictate with your Flow shortcut.
          </span>
          {state.description.trim() && (
            <button
              type="button"
              disabled={interpreting}
              onClick={() => runInterpret(state.description, language)}
              className="btn btn-secondary"
              style={{ minHeight: 40, fontSize: 12, fontWeight: 600, gap: 6 }}
            >
              {interpreting ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} color="#0D9488" />}
              <span>{interpreting ? 'Understanding...' : 'Auto-fill details from text'}</span>
            </button>
          )}
        </div>

        {/* Sample voice notes row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Try a sample voice note:</span>
          {SAMPLE_NOTES.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSampleNote(s)}
              className="btn btn-secondary"
              style={{ fontSize: 12, minHeight: 36, padding: '4px 12px' }}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* One-line privacy note */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
          <Shield size={12} color="var(--brand)" />
          <span>We store your transcript and approximate location for officers. Raw audio is never saved.</span>
        </div>
      </section>

      {/* ── SECTION 2: WHAT WE UNDERSTOOD (Progressive Reveal) ─────────────────── */}
      {showSection2 && (
        <section
          ref={section2Ref}
          tabIndex={-1}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 20, borderBottom: '1px solid var(--border)', outline: 'none' }}
        >
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand)' }}>
            2. What we understood (tap any field to edit)
          </span>

          {/* Issue Chips */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>Issue</span>
              {state.provenance.issueType === 'voice' && (
                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(13,148,136,0.14)', color: '#0D9488', fontWeight: 600 }}>
                  Filled from your voice
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {ISSUE_CHIPS.map(chip => {
                const active = state.issueType === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => dispatch({ type: 'SET_ISSUE', issueType: chip.id })}
                    style={{
                      minHeight: 40,
                      padding: '6px 14px',
                      borderRadius: 20,
                      fontSize: 13,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      border: active ? '1px solid var(--brand)' : '1px solid var(--border)',
                      background: active ? 'var(--brand-soft)' : 'var(--bg-secondary)',
                      color: active ? 'var(--brand)' : 'var(--text-primary)',
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Where: Landmark search, GPS, collapsible map */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>Where</span>
              {state.provenance.location === 'voice' && (
                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(13,148,136,0.14)', color: '#0D9488', fontWeight: 600 }}>
                  Filled from your voice
                </span>
              )}
              {state.address && (
                <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 4, background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                  <MapPin size={11} style={{ display: 'inline', marginRight: 4 }} />
                  {state.address} ({state.locationPrecision})
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flex: 1, minWidth: 200, gap: 6 }}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleGeocodeSearch(); } }}
                  placeholder="Search landmark or street..."
                  style={{
                    flex: 1, padding: '8px 12px', borderRadius: 8, minHeight: 44,
                    border: '1px solid var(--border)', background: 'var(--bg-secondary)',
                    color: 'var(--text-primary)', fontSize: 14,
                  }}
                />
                <button type="button" onClick={handleGeocodeSearch} disabled={isSearching} className="btn btn-secondary" style={{ minHeight: 44 }}>
                  <Search size={15} />
                </button>
              </div>
              <button type="button" onClick={handleUseGps} className="btn btn-secondary" style={{ minHeight: 44, gap: 6 }}>
                <Compass size={15} />
                <span>Use my GPS</span>
              </button>
              <button type="button" onClick={() => setShowMap(m => !m)} className="btn btn-secondary" style={{ minHeight: 44 }}>
                {showMap ? 'Hide map' : 'Show map to adjust pin'}
              </button>
            </div>

            {gpsStatus && <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{gpsStatus}</div>}

            {searchResults.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
                {searchResults.slice(0, 4).map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      dispatch({
                        type: 'SET_LOCATION',
                        lat: r.latitude,
                        lon: r.longitude,
                        address: r.display_name,
                        ward: r.ward || '',
                        precision: 'approximate',
                        source: 'map',
                      });
                      setSearchResults([]);
                    }}
                    style={{ textAlign: 'left', padding: '8px 10px', background: 'none', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', fontSize: 13 }}
                  >
                    {r.display_name}
                  </button>
                ))}
              </div>
            )}

            {/* Isolated map container so Leaflet panes never cover the sticky header */}
            {showMap && (
              <div style={{ position: 'relative', isolation: 'isolate', zIndex: 0, height: 240, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
                <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />
              </div>
            )}

            {state.latitude === null && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={state.locationPrecision === 'unknown'}
                  onChange={e => {
                    dispatch({
                      type: 'SET_LOCATION',
                      lat: null,
                      lon: null,
                      address: e.target.checked ? 'Location not specified' : '',
                      precision: e.target.checked ? 'unknown' : 'approximate',
                      source: 'typed',
                    });
                  }}
                />
                <span>I&apos;m not sure of the exact place (officers will confirm location)</span>
              </label>
            )}
          </div>

          {/* For how long */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 320 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label htmlFor="duration-input" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                For how long
              </label>
              {state.provenance.durationText === 'voice' && (
                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(13,148,136,0.14)', color: '#0D9488', fontWeight: 600 }}>
                  Filled from your voice
                </span>
              )}
            </div>
            <input
              id="duration-input"
              type="text"
              value={state.durationText}
              onChange={e => dispatch({ type: 'SET_DURATION', durationText: e.target.value })}
              placeholder="e.g. 2 days"
              style={{
                padding: '8px 12px', borderRadius: 8, minHeight: 44,
                border: '1px solid var(--border)', background: 'var(--bg-secondary)',
                color: 'var(--text-primary)', fontSize: 14,
              }}
            />
          </div>

          {/* Single Assistant Follow-up */}
          {interpretation && !followUpSkipped && (
            <div style={{ padding: 12, borderRadius: 8, background: 'var(--brand-soft)', border: '1px solid rgba(37,99,235,0.2)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                  <MessageSquare size={14} color="var(--brand)" />
                  <span aria-live="polite">{interpretation.follow_up_question}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFollowUpSkipped(true)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 12 }}
                >
                  Skip
                </button>
              </div>
              <input
                type="text"
                value={followUpAnswer}
                onChange={e => setFollowUpAnswer(e.target.value)}
                placeholder="Optional nearby school, hospital, or landmark..."
                style={{
                  padding: '8px 12px', borderRadius: 8, minHeight: 42,
                  border: '1px solid var(--border)', background: 'var(--bg-primary)',
                  color: 'var(--text-primary)', fontSize: 13,
                }}
              />
            </div>
          )}

          {/* Read-back summary */}
          <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.28)', fontSize: 13, color: 'var(--text-primary)' }}>
            <strong>Maine samjha:</strong> {ISSUE_CHIPS.find(c => c.id === state.issueType)?.label || 'Civic issue'}
            {state.address ? ` near ${state.address}` : ''}
            {state.durationText ? ` (${state.durationText})` : ''}
            {followUpAnswer ? ` — ${followUpAnswer}` : ''}.
          </div>
        </section>
      )}

      {/* ── SECTION 3: OPTIONAL PHOTO & CONTACT (Collapsed by default) ─────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <button
          type="button"
          onClick={() => setShowOptional(s => !s)}
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)',
            background: 'var(--bg-secondary)', color: 'var(--text-primary)',
            cursor: 'pointer', fontSize: 13, fontWeight: 600, minHeight: 44,
          }}
        >
          <span>Add photo or contact details (optional)</span>
          {showOptional ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showOptional && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '8px 4px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="optional-photo" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                Add a photo (optional — a photo helps officers)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <label
                  htmlFor="optional-photo"
                  className="btn btn-secondary"
                  style={{ minHeight: 44, cursor: 'pointer', gap: 6 }}
                >
                  <UploadCloud size={15} />
                  <span>Choose photo</span>
                </label>
                <input
                  id="optional-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
                {filePreview && (
                  <div style={{ position: 'relative', width: 72, height: 54, borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border)' }}>
                    <img src={filePreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      onClick={() => { setUploadedFile(null); setFilePreview(''); }}
                      aria-label="Remove photo"
                      style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,0.7)', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <X size={11} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label htmlFor="citizen-name" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Your name (optional)
                </label>
                <input
                  id="citizen-name"
                  type="text"
                  autoComplete="name"
                  value={citizenName}
                  onChange={e => setCitizenName(e.target.value)}
                  placeholder="Optional"
                  style={{ padding: '8px 12px', borderRadius: 8, minHeight: 44, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: 14 }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label htmlFor="citizen-phone" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Contact phone (optional)
                </label>
                <input
                  id="citizen-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="Optional"
                  style={{ padding: '8px 12px', borderRadius: 8, minHeight: 44, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: 14 }}
                />
              </div>
            </div>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Optional. Lets officers contact you. This prototype does not send real SMS.
            </span>
          </div>
        )}
      </section>

      {/* ── PRIMARY ACTION BAR (Sticky on Mobile) ─────────────────────────────── */}
      <div style={{ position: 'sticky', bottom: 12, zIndex: 20 }}>
        <button
          type="button"
          disabled={submitting || !state.description.trim()}
          onClick={handleSubmit}
          className="btn btn-primary"
          style={{
            width: '100%',
            minHeight: 52,
            justifyContent: 'center',
            fontSize: 15,
            fontWeight: 700,
            gap: 8,
            boxShadow: '0 6px 20px rgba(37, 99, 235, 0.35)',
          }}
        >
          {submitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
          <span>{submitting ? 'Filing complaint...' : 'File complaint'}</span>
        </button>
      </div>

      {/* ── DEMO TOOLS (Hidden unless demo mode) ──────────────────────────────── */}
      {showDemoTools && seedImages.length > 0 && (
        <section className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--high)' }}>
            Demo Seed Presets (Demo Mode Only)
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {seedImages.slice(0, 7).map(img => (
              <button
                key={img}
                type="button"
                onClick={() => setSelectedSeedImage(img)}
                className="btn btn-secondary"
                style={{ fontSize: 11, padding: '4px 10px', borderColor: selectedSeedImage === img ? 'var(--brand)' : undefined }}
              >
                <img src={`${API_BASE}/seed-images/${img}`} alt={img} style={{ width: 20, height: 20, borderRadius: 3, objectFit: 'cover' }} />
                <span>{img}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
