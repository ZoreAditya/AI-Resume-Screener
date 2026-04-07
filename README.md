# AI Resume Screener

An AI-powered, backend-centric resume screening platform that compares a candidate's resume against a job description and returns recruiter-style feedback with structured scoring, strengths, concerns, missing skills, and recommendations.

The project uses a microservices-oriented architecture:

- `api-service` handles authentication, PDF upload, text extraction, request persistence, result/history APIs, and PDF export
- `ai-worker-service` consumes Kafka events and performs Gemini-based resume analysis asynchronously
- `PostgreSQL` stores users and screening requests
- `Redis` speeds up completed-result reads on the API side
- `Kafka` decouples API intake from AI processing
- `React` provides the user interface

## Project Structure

```text
AI Resume Screnner
├── ai-resume-screener
│   ├── api-service
│   ├── ai-worker-service
│   └── docker-compose.yml
├── resume-ui
└── README.md
```

## Key Features

- JWT-based authentication with protected screening actions
- Resume PDF upload and text extraction using Apache PDFBox
- Asynchronous screening workflow using Kafka
- Separate AI worker service for Gemini-based resume evaluation
- User-specific screening history
- PDF export for completed screening reports
- Redis-backed read caching for completed results
- Live frontend status updates for:
  - `QUEUED`
  - `PROCESSING`
  - `COMPLETED`
  - `FAILED`
- Responsive React UI with authentication modal, session-expiry handling, and mobile drawer navigation

## Tech Stack

### Frontend

- React
- CSS

### Backend

- Java 21
- Spring Boot
- Spring Web
- Spring Data JPA
- Hibernate
- Spring Security
- JWT

### AI / Messaging / Data

- Gemini API
- Apache Kafka
- PostgreSQL
- Redis
- Apache PDFBox

### Tooling

- Docker Compose
- Maven
- npm
- Swagger / OpenAPI

## Architecture Overview

### Request Flow

1. The user logs in from the React frontend.
2. The frontend sends a resume PDF and job description to `api-service`.
3. `api-service` extracts resume text from the PDF using PDFBox.
4. `api-service` stores the screening request in PostgreSQL.
5. `api-service` publishes a screening event to Kafka.
6. `ai-worker-service` consumes the event asynchronously.
7. The worker calls Gemini API with the resume text and job description.
8. The worker stores the structured result in PostgreSQL.
9. The frontend polls the result endpoint until the screening is completed.
10. `api-service` serves results and caches completed reads in Redis.

### Service Responsibilities

#### `api-service`

- authentication
- JWT validation
- screening submit endpoint
- PDF text extraction
- history/result/export APIs
- Redis caching on GET/result history path

#### `ai-worker-service`

- Kafka consumer
- Gemini API integration
- result scoring and structured output handling
- status updates in PostgreSQL

## Resume Evaluation Logic

The project uses Gemini to analyze extracted resume text against the job description and return strict JSON.

### Main Output Fields

- `matchScore` (0 to 100)
- `interviewReadiness` (`HIGH`, `MEDIUM`, `LOW`)
- `atsReadiness` (`STRONG`, `MODERATE`, `WEAK`)
- `summary`
- `matchedSkills`
- `missingSkills`
- `strengths`
- `concerns`
- `recommendations`

### Factor Scores Used

- Skills match
- Experience relevance
- Project impact
- ATS compatibility
- Role alignment
- Communication

### Design Notes

- scoring is AI-driven, not a fixed hardcoded formula
- the prompt is strict and evidence-based
- the worker requests structured JSON from Gemini using a response schema

## Running the Project

There are two common ways to run the project:

- mixed mode: infrastructure in Docker, Spring services from IDE/terminal
- full Docker backend mode: infrastructure + Spring services from Docker

## Option 1: Mixed Mode

Recommended for local development because debugging is easier.

### Step 1: Start infrastructure

From:

```powershell
cd "D:\AI Resume Screnner\ai-resume-screener"
```

Run:

```powershell
docker compose up -d postgres redis zookeeper kafka
```

### Step 2: Run `api-service`

From:

```powershell
cd "D:\AI Resume Screnner\ai-resume-screener\api-service"
```

Set env vars:

```powershell
$env:JWT_SECRET="your-long-random-jwt-secret"
```

Run:

```powershell
.\mvnw.cmd spring-boot:run
```

### Step 3: Run `ai-worker-service`

From:

```powershell
cd "D:\AI Resume Screnner\ai-resume-screener\ai-worker-service"
```

Set env vars:

```powershell
$env:GOOGLE_API_KEY="your-gemini-api-key"
```

Run:

```powershell
.\mvnw.cmd spring-boot:run
```

### Step 4: Run frontend

From:

```powershell
cd "D:\AI Resume Screnner\resume-ui"
npm install
npm start
```

Frontend usually opens at:

- `http://localhost:3000`

Backend API:

- `http://localhost:8080`

Swagger:

- `http://localhost:8080/swagger-ui.html`

## Option 2: Docker Backend Mode

Run backend services and infrastructure through Docker, and frontend separately.

From:

```powershell
cd "D:\AI Resume Screnner\ai-resume-screener"
```

Run:

```powershell
docker compose up -d --build
```

Then run frontend:

```powershell
cd "D:\AI Resume Screnner\resume-ui"
npm install
npm start
```

### Notes

- Docker Desktop must be running
- required ports must be free, especially `8080`
- environment variables must be passed to containers via `docker-compose.yml` or `.env`

## Environment Variables

### Backend / API Service

- `JWT_SECRET`

### AI Worker Service

- `GOOGLE_API_KEY`

Optional compatibility fallback:

- `GEMINI_API_KEY`

## Docker Services

Defined in `ai-resume-screener/docker-compose.yml`:

- `postgres`
- `redis`
- `zookeeper`
- `kafka`
- `api-service`
- `ai-worker-service`

## Database

### Runtime Database

- PostgreSQL

### Test Database

- H2

### Core Tables

- `app_users`
- `screening_requests`

## API Endpoints

### Auth

- `POST /api/auth/register`
- `POST /api/auth/login`

### Screening

- `GET /api/screening/status`
- `POST /api/screening/submit`
- `GET /api/screening/result/{id}`
- `GET /api/screening/history`
- `GET /api/screening/export/{id}`

## Frontend Behavior

- auto-decodes JWT expiry
- auto-logs out on token expiry
- shows a session-expired modal
- prevents protected actions when session is expired
- locks candidate name to the logged-in user's name
- only allows PDF export for completed screenings
- mobile-friendly auth drawer and responsive cards/layout

## Troubleshooting

### 1. PostgreSQL connection refused

Symptom:

- `Connection to 127.0.0.1:5433 refused`

Cause:

- Docker Desktop or PostgreSQL container is not running

Fix:

```powershell
docker compose up -d postgres
docker ps
```

### 2. Port 8080 already in use

Symptom:

- `Port 8080 was already in use`

Fix:

```powershell
netstat -ano | findstr :8080
taskkill /PID <PID> /F
```

### 3. Kafka retry spam

Symptom:

- repeated connection warnings to `localhost:9092`

Cause:

- Kafka container is not running

Fix:

```powershell
docker compose up -d kafka zookeeper
docker compose logs kafka
```

### 4. Worker container exits immediately

Common causes:

- missing `GOOGLE_API_KEY`
- stale Docker image
- startup bean/dependency issue

Check:

```powershell
docker compose logs ai-worker-service
```

### 5. Docker command not working

Symptom:

- `dockerDesktopLinuxEngine` pipe not found

Cause:

- Docker Desktop is not running

Fix:

- start Docker Desktop

### 6. Session expired shown incorrectly

Cause:

- frontend previously treated non-session errors as expiry issues

Resolution:

- only actual 401/session-expired scenarios now trigger forced logout

## Why This Project Is Strong

- shows real backend design, not only CRUD
- includes asynchronous processing with Kafka
- uses a separate worker service for heavy AI tasks
- combines auth, persistence, caching, AI integration, and PDF handling
- closer to real production architecture than a basic single-service app

## Suggested Future Improvements

- refresh-token flow
- admin dashboard and analytics
- retry and dead-letter queue for failed screening events
- Actuator, Prometheus, and Grafana monitoring
- CI/CD pipeline
- AWS deployment
- role-based authorization
- API gateway

## Resume / Interview Summary

Built an AI-powered resume screening platform with a microservices-oriented architecture where the API service accepts uploads, extracts PDF text, stores screening requests, and publishes Kafka events, while a separate AI worker service consumes those events, performs Gemini-based analysis asynchronously, and saves structured results in PostgreSQL. The frontend supports authentication, live status tracking, history, and PDF export, while Redis improves completed-result retrieval on the API read path.

## Author

**Aditya Zore**

- GitHub: [ZoreAditya](https://github.com/ZoreAditya)

