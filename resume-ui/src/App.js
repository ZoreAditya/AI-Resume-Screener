import React, { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import InterviewExperience from "./interview/InterviewExperience";

const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || "http://localhost:8080";
const SCREENING_API_BASE_URL = `${API_BASE_URL}/api/screening`;
const AUTH_API_BASE_URL = `${API_BASE_URL}/api/auth`;
const AUTH_STORAGE_KEY = "resume-screener-auth";

function decodeJwtPayload(token) {
  try {
    const payload = token.split(".")[1];
    if (!payload) {
      return null;
    }

    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return JSON.parse(window.atob(padded));
  } catch (error) {
    return null;
  }
}

function getTokenExpiryMs(token) {
  const payload = decodeJwtPayload(token);
  if (!payload?.exp) {
    return null;
  }

  return payload.exp * 1000;
}

function App() {
  const [aiStatus, setAiStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [authMode, setAuthMode] = useState("login");
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [sessionModalMessage, setSessionModalMessage] = useState("");
  const [authForm, setAuthForm] = useState({
    fullName: "",
    email: "",
    password: "",
  });
  const [authState, setAuthState] = useState(() => {
    try {
      const stored = window.localStorage.getItem(AUTH_STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch (error) {
      return null;
    }
  });
  const [authError, setAuthError] = useState("");
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [resumeFile, setResumeFile] = useState(null);
  const [fileName, setFileName] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [requestId, setRequestId] = useState("");
  const [result, setResult] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isInterviewOpen, setIsInterviewOpen] = useState(false);
  const intervalRef = useRef(null);
  const expiryTimeoutRef = useRef(null);

  const authToken = authState?.token || "";

  const openAuthModal = useCallback((mode = "login") => {
    setAuthMode(mode);
    setAuthError("");
    setIsMobileMenuOpen(false);
    setIsAuthModalOpen(true);
  }, []);

  const resetAuthState = useCallback(() => {
    setAuthState(null);
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    setHistory([]);
    setRequestId("");
    setResult(null);
    setAnalysis(null);
  }, []);

  const handleSessionExpired = useCallback((message = "Your session expired. Please log in again.") => {
    resetAuthState();
    setError("");
    setAuthError("");
    setIsAuthModalOpen(false);
    setSessionModalMessage(message);
    setIsSessionModalOpen(true);
  }, [resetAuthState]);

  useEffect(() => {
    fetch(`${SCREENING_API_BASE_URL}/status`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data) {
          setAiStatus(data);
        }
      })
      .catch(() => {
        setAiStatus({
          configured: false,
          provider: "Gemini",
          model: "unknown",
          message: "Backend status check failed. Make sure the Spring Boot API is running.",
        });
      });

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      if (expiryTimeoutRef.current) {
        clearTimeout(expiryTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (expiryTimeoutRef.current) {
      clearTimeout(expiryTimeoutRef.current);
      expiryTimeoutRef.current = null;
    }

    if (!authToken) {
      return;
    }

    const expiryMs = getTokenExpiryMs(authToken);
    if (!expiryMs || expiryMs <= Date.now()) {
      handleSessionExpired();
      return;
    }

    expiryTimeoutRef.current = window.setTimeout(() => {
      handleSessionExpired();
    }, expiryMs - Date.now());
  }, [authToken, handleSessionExpired]);

  useEffect(() => {
    if (!isMobileMenuOpen) {
      return undefined;
    }

    function handleEscape(event) {
      if (event.key === "Escape") {
        setIsMobileMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (authToken) {
      const expiryMs = getTokenExpiryMs(authToken);
      if (!expiryMs || expiryMs <= Date.now()) {
        handleSessionExpired();
        return;
      }

      (async () => {
        try {
          const response = await fetch(`${SCREENING_API_BASE_URL}/history`, {
            headers: {
              Authorization: `Bearer ${authToken}`,
            },
          });
          if (response.status === 401) {
            handleSessionExpired();
            return;
          }
          if (response.ok) {
            setHistory(await response.json());
          }
        } catch (historyError) {
          setHistory([]);
        }
      })();
    } else {
      setHistory([]);
    }
  }, [authToken, handleSessionExpired]);

  function persistAuth(nextAuth) {
    setAuthState(nextAuth);
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
  }

  function clearAuthState(message) {
    resetAuthState();
    if (message) {
      setError(message);
    }
  }

  function ensureValidSession() {
    if (!authToken) {
      setError("");
      openAuthModal("login");
      return false;
    }

    const expiryMs = getTokenExpiryMs(authToken);
    if (!expiryMs || expiryMs <= Date.now()) {
      handleSessionExpired();
      return false;
    }

    return true;
  }

  function buildHeaders(extraHeaders = {}, tokenOverride = authToken) {
    const headers = { ...extraHeaders };
    if (tokenOverride) {
      headers.Authorization = `Bearer ${tokenOverride}`;
    }
    return headers;
  }

  async function authorizedFetch(url, options = {}, tokenOverride = authToken) {
    if (!tokenOverride) {
      setError("");
      openAuthModal("login");
      throw new Error("Please log in to continue.");
    }

    const expiryMs = getTokenExpiryMs(tokenOverride);
    if (!expiryMs || expiryMs <= Date.now()) {
      handleSessionExpired();
      throw new Error("Your session expired. Please log in again.");
    }

    const response = await fetch(url, {
      ...options,
      headers: buildHeaders(options.headers, tokenOverride),
    });

    if (response.status === 401) {
      handleSessionExpired();
      throw new Error("Your session expired. Please log in again.");
    }

    return response;
  }

  function handleFile(event) {
    const selectedFile = event.target.files?.[0];
    setResumeFile(selectedFile || null);
    setFileName(selectedFile ? selectedFile.name : "");
  }

  function handleAuthChange(event) {
    const { name, value } = event.target;
    setAuthForm((current) => ({ ...current, [name]: value }));
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    setAuthError("");

    if (!authForm.email.trim() || !authForm.password.trim()) {
      setAuthError("Email and password are required.");
      return;
    }

    if (authMode === "register" && !authForm.fullName.trim()) {
      setAuthError("Full name is required for registration.");
      return;
    }

    const endpoint = authMode === "register" ? "register" : "login";
    const payload =
      authMode === "register"
        ? {
            fullName: authForm.fullName.trim(),
            email: authForm.email.trim(),
            password: authForm.password,
          }
        : {
            email: authForm.email.trim(),
            password: authForm.password,
          };

    try {
      setIsAuthenticating(true);

      const response = await fetch(`${AUTH_API_BASE_URL}/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || "Authentication failed.");
      }

      persistAuth(data);
      setAuthForm((current) => ({
        ...current,
        password: "",
      }));
      setIsSessionModalOpen(false);
      setIsAuthModalOpen(false);
      setError("");
      await refreshHistory(data.token);
    } catch (submitError) {
      setAuthError(submitError.message);
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function fetchResult(id, tokenOverride = authToken) {
    const response = await authorizedFetch(
      `${SCREENING_API_BASE_URL}/result/${id}`,
      {},
      tokenOverride
    );

    if (response.status === 404) {
      return;
    }

    if (!response.ok) {
      throw new Error("Unable to fetch the screening result.");
    }

    const data = await response.json();
    setResult(data);
    setRequestId(data.id || id);

    if (data.resultJson) {
      try {
        setAnalysis(JSON.parse(data.resultJson));
      } catch (parseError) {
        setAnalysis(null);
      }
    } else {
      setAnalysis(null);
    }

    if (data.status === "COMPLETED" || data.status === "FAILED") {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
      setIsPolling(false);
      refreshHistory(tokenOverride);
    }
  }

  async function refreshHistory(tokenOverride = authToken) {
    if (!tokenOverride) {
      setHistory([]);
      return;
    }

    try {
      const response = await authorizedFetch(
        `${SCREENING_API_BASE_URL}/history`,
        {},
        tokenOverride
      );
      if (response.ok) {
        setHistory(await response.json());
      }
    } catch (historyError) {
      setHistory([]);
    }
  }

  function startPolling(id, tokenOverride = authToken) {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    setIsPolling(true);
    fetchResult(id, tokenOverride).catch((pollError) => {
      setError(pollError.message);
      setIsPolling(false);
    });

    intervalRef.current = setInterval(() => {
      fetchResult(id, tokenOverride).catch((pollError) => {
        setError(pollError.message);
        clearInterval(intervalRef.current);
        intervalRef.current = null;
        setIsPolling(false);
      });
    }, 2500);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    setAnalysis(null);

    if (!ensureValidSession()) {
      return;
    }

    if (!resumeFile) {
      setError("Please choose a PDF resume first.");
      return;
    }

    if (!candidateName.trim() || !jobDescription.trim()) {
      setError("Please fill in your name and the job description.");
      return;
    }

    const formData = new FormData();
    formData.append("resume", resumeFile);
    formData.append("candidateName", candidateName.trim());
    formData.append("jobDescription", jobDescription.trim());

    try {
      setIsSubmitting(true);

      const response = await authorizedFetch(`${SCREENING_API_BASE_URL}/submit`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({}));
        const message =
          errorPayload.message ||
          (!aiStatus?.configured
            ? "Real AI is not configured yet. Add GOOGLE_API_KEY in the backend terminal and restart Spring Boot."
            : "Upload failed. Make sure the Spring Boot API is running and you are logged in.");
        throw new Error(message);
      }

      const data = await response.json();
      setRequestId(data.requestId);
      refreshHistory();
      startPolling(data.requestId);
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function downloadReport() {
    if (!requestId || !ensureValidSession()) {
      return;
    }

    if (result?.status !== "COMPLETED") {
      setError("PDF export is available only for completed screenings.");
      return;
    }

    return downloadHistoryReport(requestId, analysis?.candidateName);
  }

  async function downloadHistoryReport(targetRequestId, candidateLabel) {
    if (!targetRequestId || !ensureValidSession()) {
      return;
    }

    try {
      setIsExporting(true);
      const response = await authorizedFetch(
        `${SCREENING_API_BASE_URL}/export/${targetRequestId}`
      );

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({}));
        throw new Error(errorPayload.message || "PDF export is available only for completed screenings.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${(candidateLabel || "screening-report")
        .replace(/\s+/g, "-")
        .toLowerCase()}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError.message);
    } finally {
      setIsExporting(false);
    }
  }

  async function openHistoryItem(itemId) {
    setError("");
    if (!ensureValidSession()) {
      return;
    }
    try {
      await fetchResult(itemId);
      refreshHistory();
    } catch (historyError) {
      setError("Unable to load the selected screening result.");
    }
  }

  function handleLogout() {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    clearAuthState("");
    setIsPolling(false);
    setResumeFile(null);
    setFileName("");
    setJobDescription("");
    setIsMobileMenuOpen(false);
  }

  const statusLabel = result?.status || (isPolling ? "PROCESSING" : "READY");
  const candidateName = authState?.fullName || "";
  const statusMessage =
    result?.status === "QUEUED"
      ? "Your resume is queued in Kafka and waiting for the worker to pick it up."
      : result?.status === "PROCESSING"
      ? "The screening worker is analyzing the resume now."
      : result?.status === "COMPLETED"
      ? "Analysis completed successfully."
      : result?.status === "FAILED"
      ? "Analysis failed. Review the message below and try again."
      : isPolling
      ? "Polling backend for updates..."
      : "Result will appear here after analysis.";
  const factorEntries = analysis?.factorScores ? Object.entries(analysis.factorScores) : [];
  const authHeading =
    authMode === "login" ? "Login to save your screenings" : "Create your screening account";
  const authSubheading =
    authMode === "login"
      ? "Access your saved resume analyses, PDF exports, and private history."
      : "Create your account to keep your screenings and recruiter-ready reports in one place.";

  if (isInterviewOpen) {
    return (
      <InterviewExperience
        history={history}
        isAuthenticated={Boolean(authToken)}
        onClose={() => setIsInterviewOpen(false)}
      />
    );
  }

  return (
    <div className="main">
      <div className="glow glow1"></div>
      <div className="glow glow2"></div>

      <div className="container">
        <div className="topbar">
          <div className="topbar-desktop">
            <button
              type="button"
              className="secondary-button topbar-button"
              onClick={() => setIsInterviewOpen(true)}
            >
              AI Interview
            </button>
            {authState ? (
              <div className="account-menu">
                <div className="account-chip">
                  <strong>{authState.fullName}</strong>
                  <span>{authState.email}</span>
                </div>
                <button
                  type="button"
                  className="secondary-button topbar-button"
                  onClick={handleLogout}
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="topbar-actions">
                <button
                  type="button"
                  className="secondary-button topbar-button"
                  onClick={() => openAuthModal("login")}
                >
                  Login
                </button>
                <button
                  type="button"
                  className="secondary-button topbar-button topbar-button-accent"
                  onClick={() => openAuthModal("register")}
                >
                  Register
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`menu-toggle ${isMobileMenuOpen ? "menu-toggle-open" : ""}`}
            aria-label={isMobileMenuOpen ? "Close account menu" : "Open account menu"}
            aria-expanded={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen((current) => !current)}
          >
            <span></span>
            <span></span>
            <span></span>
          </button>
        </div>

        <div
          className={`mobile-drawer-backdrop ${isMobileMenuOpen ? "mobile-drawer-backdrop-open" : ""}`}
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <aside
            className={`mobile-drawer ${isMobileMenuOpen ? "mobile-drawer-open" : ""}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mobile-drawer-header">
              <div className="mobile-drawer-heading">
                <span className="brand-kicker">AI Resume Screener</span>
                <strong>Account</strong>
              </div>
              <button
                type="button"
                className="mobile-drawer-close"
                aria-label="Close account menu"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="mobile-drawer-body">
              {authState ? (
                <div className="mobile-account-card">
                  <div className="mobile-avatar">{authState.fullName?.charAt(0) || "U"}</div>
                  <strong>{authState.fullName}</strong>
                  <span>{authState.email}</span>
                </div>
              ) : (
                <div className="mobile-account-card mobile-account-card-guest">
                  <div className="mobile-avatar">?</div>
                  <strong>Guest session</strong>
                  <span>Login to save screenings, history, and PDF exports.</span>
                </div>
              )}

              <div className="mobile-drawer-actions">
                <button
                  type="button"
                  className="secondary-button mobile-drawer-button"
                  onClick={() => setIsInterviewOpen(true)}
                >
                  AI Interview
                </button>
                {authState ? (
                  <>
                    <button
                      type="button"
                      className="secondary-button mobile-drawer-button mobile-drawer-button-accent"
                      onClick={handleLogout}
                    >
                      Logout
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="secondary-button mobile-drawer-button"
                      onClick={() => openAuthModal("login")}
                    >
                      Login
                    </button>
                    <button
                      type="button"
                      className="secondary-button mobile-drawer-button mobile-drawer-button-accent"
                      onClick={() => openAuthModal("register")}
                    >
                      Sign In
                    </button>
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>

        <section className="hero">
          <div className="badge">AI Powered Resume Screening</div>

          {aiStatus && (
            <div className={`ai-banner ${aiStatus.configured ? "ai-ready" : "ai-missing"}`}>
              <strong>
                {aiStatus.provider} | {aiStatus.model}
              </strong>
              <span>{aiStatus.message}</span>
            </div>
          )}

          <h1>
            Check your <span>Resume</span>
            <br />
            against job description
            <br />
            with AI precision
          </h1>

          <p>
            Upload a resume PDF, compare it to the role requirements, and get
            an instant screening score with improvement guidance.
          </p>

          <div className="cards">
            <div className="card">
              <h2>Secure</h2>
              <small>JWT login</small>
            </div>

            <div className="card">
              <h2>History</h2>
              <small>Last 10 analyses</small>
            </div>

            <div className="card">
              <h2>PDF</h2>
              <small>Export reports</small>
            </div>
          </div>

          <div className="tech">
            <span>Spring Boot</span>
            <span>JWT</span>
            <span>Gemini</span>
            <span>Kafka</span>
            <span>Redis</span>
            <span>React</span>
          </div>

          <div className="architecture">
            <h3>Flow</h3>
            <ol>
              <li>User logs in and gets a JWT-secured session.</li>
              <li>Frontend uploads the resume PDF and job description.</li>
              <li>API stores the request and pushes a screening event to Kafka.</li>
              <li>A worker consumes the event, calls Gemini, and saves the result for history and PDF export.</li>
            </ol>
          </div>
        </section>

        <section className="panel">
          <form className="form" onSubmit={handleSubmit}>
            <div className="panel-heading">
              <div>
                <h2>Upload Resume</h2>
                <p className="subtext">Submit a PDF and track the analysis live.</p>
              </div>
              <span className={`status-chip status-${statusLabel.toLowerCase()}`}>
                {statusLabel}
              </span>
            </div>

            <label className="upload">
              <p>{fileName || "Drag & Drop Resume PDF"}</p>
              <small>Click to select a PDF file</small>
              <input type="file" accept="application/pdf" onChange={handleFile} />
            </label>

            <div className="locked-field">
              <span className="locked-field-label">Candidate Name</span>
              <input
                value={candidateName}
                readOnly
                placeholder="Login to auto-fill candidate name"
                className="locked-input"
              />
            </div>

            <textarea
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              placeholder="Paste Job Description..."
              rows="8"
            ></textarea>

            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Submitting..." : authToken ? "Upload Resume" : "Login to Submit"}
            </button>

            {aiStatus && (
              <div className={`inline-status ${aiStatus.configured ? "inline-ready" : "inline-missing"}`}>
                <strong>{aiStatus.configured ? "AI Ready" : "AI Setup Needed"}</strong>
                <span>{aiStatus.message}</span>
              </div>
            )}

            <div className="info">PDF only • max 10MB • backend on port 8080</div>

            {requestId && (
              <div className="request-box">
                <strong>Request ID</strong>
                <span>{requestId}</span>
              </div>
            )}

            {error && <div className="error-box">{error}</div>}
          </form>

          <div className="history-card">
            <div className="history-header">
              <h3>Recent Screenings</h3>
              <small>
                {authToken ? "Open any of your last 10 analyses" : "Login to load your personal history"}
              </small>
            </div>

            {authToken ? (
              history.length ? (
                <div className="history-list">
                  {history.map((item) => (
                    <div
                      className={`history-item ${requestId === item.id ? "history-item-active" : ""}`}
                      key={item.id}
                    >
                      <button
                        type="button"
                        className="history-item-main"
                        onClick={() => openHistoryItem(item.id)}
                      >
                        <div>
                          <strong>{item.candidateName}</strong>
                          <span>{item.fileName}</span>
                        </div>
                        <small>{item.status}</small>
                      </button>
                      {item.status === "COMPLETED" ? (
                        <button
                          type="button"
                          className="history-download-button"
                          onClick={() => downloadHistoryReport(item.id, item.candidateName)}
                          disabled={isExporting}
                        >
                          PDF
                        </button>
                      ) : (
                        <span className="history-item-status-note">{item.status}</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-history">Your recent screenings will appear here.</div>
              )
            ) : (
              <div className="empty-history">Sign in to unlock your user-specific analysis history.</div>
            )}
          </div>
        </section>

        <section className="result-card result-card-wide">
            <div className="result-header">
              <div>
                <h2>Screening Result</h2>
                <small>{statusMessage}</small>
              </div>
              <div className="result-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={downloadReport}
                disabled={!analysis || Boolean(analysis?.error) || isExporting || !authToken}
              >
                {isExporting ? "Exporting..." : "Download PDF"}
              </button>
            </div>
          </div>

          {analysis ? (
            <div className="result-body">
              {analysis.error ? (
                <div className="error-box">{analysis.error}</div>
              ) : (
                <>
                  <div className="result-top">
                    <div className="score-ring">
                      <span>{analysis.matchScore}</span>
                      <small>Match</small>
                    </div>

                    <div className="summary-box summary-expanded">
                      <h3>{analysis.candidateName}</h3>
                      <p>{analysis.summary}</p>
                      <div className="pill-row">
                        <span>{analysis.interviewReadiness || "MEDIUM"} Interview Readiness</span>
                        <span>{analysis.atsReadiness || "MODERATE"} ATS Readiness</span>
                      </div>
                    </div>
                  </div>

                  {factorEntries.length > 0 && (
                    <div className="factor-grid">
                      {factorEntries.map(([key, value]) => (
                        <div className="factor-card" key={key}>
                          <small>{key.replace(/([A-Z])/g, " $1").trim()}</small>
                          <strong>{value}/100</strong>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="result-grid-wide">
                    <div className="result-section">
                      <h4>Matched Skills</h4>
                      <ul>
                        {analysis.matchedSkills?.length ? (
                          analysis.matchedSkills.map((skill) => <li key={skill}>{skill}</li>)
                        ) : (
                          <li>No strong overlaps detected yet.</li>
                        )}
                      </ul>
                    </div>

                    <div className="result-section">
                      <h4>Missing Skills</h4>
                      <ul>
                        {analysis.missingSkills?.length ? (
                          analysis.missingSkills.map((skill) => <li key={skill}>{skill}</li>)
                        ) : (
                          <li>No major gaps detected.</li>
                        )}
                      </ul>
                    </div>

                    <div className="result-section">
                      <h4>Strengths</h4>
                      <ul>
                        {analysis.strengths?.length ? (
                          analysis.strengths.map((item) => <li key={item}>{item}</li>)
                        ) : (
                          <li>No strengths provided.</li>
                        )}
                      </ul>
                    </div>

                    <div className="result-section">
                      <h4>Concerns</h4>
                      <ul>
                        {analysis.concerns?.length ? (
                          analysis.concerns.map((item) => <li key={item}>{item}</li>)
                        ) : (
                          <li>No major concerns highlighted.</li>
                        )}
                      </ul>
                    </div>
                  </div>

                  <div className="result-section recommendation-section">
                    <h4>Recommendations</h4>
                    <ul>
                      {analysis.recommendations?.length ? (
                        analysis.recommendations.map((item) => <li key={item}>{item}</li>)
                      ) : (
                        <li>No recommendations generated yet.</li>
                      )}
                    </ul>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <h3>Ready for analysis</h3>
              <p>
                Login, upload a resume, and we&apos;ll queue it through Kafka, analyze it with
                Gemini, and save the result with PDF export in your account history.
              </p>
            </div>
          )}
        </section>
      </div>

      {isAuthModalOpen && (
        <div className="auth-modal-backdrop" onClick={() => setIsAuthModalOpen(false)}>
          <div className="auth-modal" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="auth-modal-close"
              onClick={() => setIsAuthModalOpen(false)}
              aria-label="Close authentication dialog"
            >
              ×
            </button>

            <div className="auth-header">
              <div>
                <h2>{authHeading}</h2>
                <p className="subtext">{authSubheading}</p>
              </div>
              <div className="auth-toggle">
                <button
                  type="button"
                  className={`toggle-button ${authMode === "login" ? "toggle-button-active" : ""}`}
                  onClick={() => setAuthMode("login")}
                >
                  Login
                </button>
                <button
                  type="button"
                  className={`toggle-button ${authMode === "register" ? "toggle-button-active" : ""}`}
                  onClick={() => setAuthMode("register")}
                >
                  Register
                </button>
              </div>
            </div>

            <form className="auth-form" onSubmit={handleAuthSubmit}>
              {authMode === "register" && (
                <input
                  name="fullName"
                  value={authForm.fullName}
                  onChange={handleAuthChange}
                  placeholder="Full Name"
                />
              )}

              <input
                name="email"
                type="email"
                value={authForm.email}
                onChange={handleAuthChange}
                placeholder="Email"
              />

              <input
                name="password"
                type="password"
                value={authForm.password}
                onChange={handleAuthChange}
                placeholder="Password"
              />

              <button type="submit" disabled={isAuthenticating}>
                {isAuthenticating
                  ? authMode === "login"
                    ? "Signing in..."
                    : "Creating account..."
                  : authMode === "login"
                  ? "Login"
                  : "Create Account"}
              </button>

              {authError && <div className="error-box">{authError}</div>}
            </form>
          </div>
        </div>
      )}

      {isSessionModalOpen && (
        <div className="auth-modal-backdrop" onClick={() => setIsSessionModalOpen(false)}>
          <div className="auth-modal session-modal" onClick={(event) => event.stopPropagation()}>
            <div className="auth-header">
              <div>
                <h2>Session Expired</h2>
                <p className="subtext">{sessionModalMessage}</p>
              </div>
            </div>

            <div className="session-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setIsSessionModalOpen(false);
                  openAuthModal("login");
                }}
              >
                Login Again
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setIsSessionModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
