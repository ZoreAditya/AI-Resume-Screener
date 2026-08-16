import { useCallback, useEffect, useRef, useState } from "react";

const interviewTypes = ["Technical", "Behavioral", "Full Interview"];
const durations = [15, 30, 45];

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function stopStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function CandidateVideo({ stream, cameraEnabled }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream || null;
      videoRef.current.play().catch(() => {});
    }
  }, [stream, cameraEnabled]);

  if (!cameraEnabled || !stream) {
    return <div className="interview-camera-placeholder">Camera off</div>;
  }

  return <video ref={videoRef} className="interview-camera-video" autoPlay muted playsInline />;
}

function InterviewSetup({ completedScreenings, isAuthenticated, onContinue, onClose }) {
  const [resumeId, setResumeId] = useState(completedScreenings[0]?.id || "");
  const [interviewType, setInterviewType] = useState("Technical");
  const [duration, setDuration] = useState(15);

  const canContinue = isAuthenticated && resumeId;

  return (
    <main className="interview-shell">
      <header className="interview-topbar">
        <button type="button" className="interview-back" onClick={onClose}>Back to screening</button>
        <span className="interview-wordmark">AI Interview</span>
        <span className="interview-phase">Practice workspace</span>
      </header>

      <section className="interview-setup-layout">
        <div className="interview-intro">
          <span className="interview-eyebrow">Practice with context</span>
          <h1>Turn your resume analysis into a realistic interview.</h1>
          <p>Questions will be generated from your selected resume and job description. This first version prepares your devices and interview environment.</p>
          <div className="interview-step-list">
            <span>1. Select a completed resume screening</span>
            <span>2. Check camera and microphone</span>
            <span>3. Start the interview room</span>
          </div>
        </div>

        <div className="interview-setup-card">
          <div className="interview-card-heading"><span>Interview setup</span><small>Phase 1 preview</small></div>
          <label className="interview-field">
            <span>Resume and job</span>
            <select value={resumeId} onChange={(event) => setResumeId(event.target.value)} disabled={!isAuthenticated}>
              {!isAuthenticated && <option value="">Log in to select a resume</option>}
              {isAuthenticated && !completedScreenings.length && <option value="">No completed screenings yet</option>}
              {completedScreenings.map((screening) => (
                <option key={screening.id} value={screening.id}>{screening.fileName} - {screening.candidateName}</option>
              ))}
            </select>
          </label>

          <div className="interview-field">
            <span>Interview type</span>
            <div className="interview-choice-row">
              {interviewTypes.map((type) => (
                <button type="button" key={type} className={interviewType === type ? "interview-choice active" : "interview-choice"} onClick={() => setInterviewType(type)}>{type}</button>
              ))}
            </div>
          </div>

          <div className="interview-field">
            <span>Duration</span>
            <div className="interview-choice-row">
              {durations.map((option) => (
                <button type="button" key={option} className={duration === option ? "interview-choice active" : "interview-choice"} onClick={() => setDuration(option)}>{option} min</button>
              ))}
            </div>
          </div>

          {!isAuthenticated && <p className="interview-note">Log in to use one of your completed resume screenings.</p>}
          {isAuthenticated && !completedScreenings.length && <p className="interview-note">Complete a resume screening first, then return here to practice from it.</p>}
          <button type="button" className="interview-primary-button" disabled={!canContinue} onClick={() => onContinue({ resumeId, interviewType, duration })}>Continue to device check</button>
        </div>
      </section>
    </main>
  );
}

function DeviceCheck({ interview, stream, onStreamReady, onBack, onStart }) {
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [deviceError, setDeviceError] = useState("");
  const streamRef = useRef(stream);

  streamRef.current = stream;

  const requestDevices = useCallback(async () => {
    try {
      stopStream(streamRef.current);
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setDeviceError("");
      onStreamReady(mediaStream);
    } catch (error) {
      setDeviceError("Camera or microphone access was not granted. Check your browser permissions and try again.");
    }
  }, [onStreamReady]);

  useEffect(() => {
    requestDevices();
  }, [requestDevices]);

  function toggleCamera() {
    const nextValue = !cameraEnabled;
    stream?.getVideoTracks().forEach((track) => { track.enabled = nextValue; });
    setCameraEnabled(nextValue);
  }

  function toggleMicrophone() {
    const nextValue = !microphoneEnabled;
    stream?.getAudioTracks().forEach((track) => { track.enabled = nextValue; });
    setMicrophoneEnabled(nextValue);
  }

  return (
    <main className="interview-shell">
      <header className="interview-topbar">
        <button type="button" className="interview-back" onClick={onBack}>Back to setup</button>
        <span className="interview-wordmark">Device check</span>
        <span className="interview-phase">{interview.interviewType} interview</span>
      </header>
      <section className="device-check-layout">
        <div className="device-preview-card">
          <CandidateVideo stream={stream} cameraEnabled={cameraEnabled} />
          <div className="device-preview-caption"><strong>Your preview</strong><span>Camera video stays in your browser and is not evaluated.</span></div>
        </div>
        <div className="device-check-card">
          <span className="interview-eyebrow">Before you begin</span>
          <h1>Check your interview setup.</h1>
          <p>Choose the devices you want to use. You can adjust these controls again in the interview room.</p>
          <div className="device-status-list">
            <div><span>Camera</span><strong>{stream && cameraEnabled ? "Ready" : "Off"}</strong></div>
            <div><span>Microphone</span><strong>{stream && microphoneEnabled ? "Ready" : "Off"}</strong></div>
            <div><span>Speaker</span><strong>Ready</strong></div>
          </div>
          {deviceError && <p className="interview-warning">{deviceError}</p>}
          <div className="device-actions">
            <button type="button" className="interview-secondary-button" onClick={toggleCamera}>{cameraEnabled ? "Turn camera off" : "Turn camera on"}</button>
            <button type="button" className="interview-secondary-button" onClick={toggleMicrophone}>{microphoneEnabled ? "Mute microphone" : "Unmute microphone"}</button>
            <button type="button" className="interview-secondary-button" onClick={requestDevices}>Retry camera</button>
          </div>
          <button type="button" className="interview-primary-button" onClick={() => onStart({ cameraEnabled, microphoneEnabled })}>Start interview</button>
        </div>
      </section>
    </main>
  );
}

function InterviewRoom({ interview, stream, settings, onClose }) {
  const [secondsLeft, setSecondsLeft] = useState(interview.duration * 60);
  const [cameraEnabled, setCameraEnabled] = useState(settings.cameraEnabled);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(settings.microphoneEnabled);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  function toggleCamera() {
    const nextValue = !cameraEnabled;
    stream?.getVideoTracks().forEach((track) => { track.enabled = nextValue; });
    setCameraEnabled(nextValue);
  }

  function toggleMicrophone() {
    const nextValue = !microphoneEnabled;
    stream?.getAudioTracks().forEach((track) => { track.enabled = nextValue; });
    setMicrophoneEnabled(nextValue);
  }

  const question = interview.interviewType === "Behavioral"
    ? "Tell me about a time you solved a difficult problem while working on a team."
    : interview.interviewType === "Full Interview"
      ? "Please introduce yourself and explain the project from your resume that best matches this role."
      : "Tell me about the Spring Boot project mentioned in your resume and the decisions you made while building it.";
  const elapsed = interview.duration * 60 - secondsLeft;

  return (
    <main className="interview-room">
      <header className="interview-room-header">
        <div><span className="interview-eyebrow">AI Interview</span><strong>{interview.interviewType} practice</strong></div>
        <div className="interview-room-status"><span className="connection-dot" />Preview mode <strong>{formatTime(elapsed)} / {formatTime(interview.duration * 60)}</strong></div>
      </header>
      <section className="interview-session-card">
        <div className="interview-session-tabs">
          <span className="active">Live interview</span>
          <span>Transcript</span>
          <strong>In progress</strong>
        </div>
        <div className="interview-session-grid">
          <div className="candidate-camera-card">
            <span className="ai-card-label">Your camera</span>
            <CandidateVideo stream={stream} cameraEnabled={cameraEnabled} />
            <span className="camera-name">You</span>
          </div>
          <div className="ai-question-card">
            <div className="ai-question-heading"><span className="ai-mini-orbit">AI</span><strong>AI Interviewer</strong></div>
            <span className="question-label">Opening question</span>
            <h1>{question}</h1>
            <div className="listening-status"><span className="listening-dot" /> Listening for your answer <div className="voice-bars compact"><i /><i /><i /><i /><i /></div></div>
          </div>
        </div>
        <div className="interview-session-footer">
          <div className="transcript-preview"><strong>Live transcript</strong><p><span>AI</span>{question}</p></div>
          <div className="report-preview"><div><strong>Interview report</strong><span>Evaluation will appear after the interview.</span></div><button type="button" className="interview-secondary-button" disabled>View report</button></div>
        </div>
      </section>
      <footer className="interview-controls">
        <button type="button" className={microphoneEnabled ? "room-icon-control active" : "room-icon-control"} onClick={toggleMicrophone} aria-label={microphoneEnabled ? "Turn microphone off" : "Turn microphone on"} title={microphoneEnabled ? "Microphone on" : "Microphone off"}><span className="mic-glyph" /></button>
        <button type="button" className={cameraEnabled ? "room-icon-control active" : "room-icon-control"} onClick={toggleCamera} aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"} title={cameraEnabled ? "Camera on" : "Camera off"}><span className="camera-glyph" /></button>
        <button type="button" className="room-control" onClick={() => setShowTranscript((current) => !current)}>Transcript</button>
        <button type="button" className="room-control end" onClick={() => setShowEndConfirm(true)}>End interview</button>
      </footer>
      {showTranscript && (
        <aside className="transcript-panel">
          <div><strong>Live transcript</strong><button type="button" onClick={() => setShowTranscript(false)}>Close</button></div>
          <p><span>AI</span>{question}</p>
          <p className="transcript-empty">Your spoken answer will appear here when live voice is connected.</p>
        </aside>
      )}
      {showEndConfirm && (
        <div className="interview-confirm-backdrop"><div className="interview-confirm-card">
          <span className="interview-eyebrow">End interview?</span><h2>Your current practice session will end.</h2>
          <p>Interview evaluation and reporting will be added in a later phase.</p>
          <div><button type="button" className="interview-secondary-button" onClick={() => setShowEndConfirm(false)}>Continue interview</button><button type="button" className="interview-primary-button" onClick={onClose}>End interview</button></div>
        </div></div>
      )}
    </main>
  );
}

export default function InterviewExperience({ history, isAuthenticated, onClose }) {
  const [step, setStep] = useState("setup");
  const [interview, setInterview] = useState(null);
  const [stream, setStream] = useState(null);
  const [settings, setSettings] = useState(null);
  const completedScreenings = history.filter((item) => item.status === "COMPLETED");

  function closeInterview() {
    stopStream(stream);
    onClose();
  }

  if (step === "devices") {
    return <DeviceCheck interview={interview} stream={stream} onStreamReady={setStream} onBack={() => { stopStream(stream); setStream(null); setStep("setup"); }} onStart={(nextSettings) => { setSettings(nextSettings); setStep("room"); }} />;
  }

  if (step === "room") {
    return <InterviewRoom interview={interview} stream={stream} settings={settings} onClose={closeInterview} />;
  }

  return <InterviewSetup completedScreenings={completedScreenings} isAuthenticated={isAuthenticated} onContinue={(nextInterview) => { setInterview(nextInterview); setStep("devices"); }} onClose={closeInterview} />;
}
