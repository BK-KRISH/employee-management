# Cloud-Based Employee and Project Management Portal

An enterprise three-tier web application for workforce administration, project lifecycle tracking, task delegation, and operational auditing.

## Architecture

- **Presentation Layer:** React.js (JavaScript), HTML5, CSS3, Tailwind CSS, Vite
- **Application Layer:** Python, FastAPI, Pydantic, Synchronous SQLAlchemy 2.0, JWT Authentication
- **Data Layer:** PostgreSQL, Alembic

## Project Structure

```text
employee-manegement/
├── .github/workflows/ # GitHub Actions CI workflow (ci.yml)
├── frontend/          # React + Vite + Tailwind CSS SPA
├── backend/           # FastAPI REST API + SQLAlchemy + Alembic
└── docs/              # Requirements, architecture, and demo documentation
```

## Documentation

- [Requirements Analysis](docs/requirements-analysis.md)
- [Architecture Overview](docs/architecture.md)

## Local Development Startup

### Prerequisites
- PostgreSQL 16 running locally on `localhost:5432` with `backend/.env` configured and Alembic migrations applied (`alembic upgrade head`).
- Backend virtual environment installed at `backend/.venv`.
- Frontend dependencies installed at `frontend/node_modules`.
- Initial Admin user seeded via `.venv/bin/python -m app.cli seed-admin` (run once in `backend/`).

### One-Command Startup (macOS)
Start both the FastAPI backend and Vite frontend concurrently in a single terminal:

```bash
cd ~/Cloud-Based/employee-manegement
./start.sh
```

### Application URLs
- **Frontend:** http://localhost:5173
- **Backend:** http://localhost:8000
- **API Docs (Swagger UI):** http://localhost:8000/docs

### Stopping Both Servers
Press **`Ctrl+C`** in the terminal running `./start.sh`. The script traps the interrupt signal and cleanly stops both the FastAPI and Vite process trees without leaving background servers running.

## Continuous Integration (GitHub Actions)

- **Workflow Location:** `.github/workflows/ci.yml`
- **Workflow Name:** `ATS v2.0 CI`
- **Triggers:** `push` and `pull_request` targeting branch `v.2.0` (with least-privilege `contents: read` permissions and concurrency cancellation per branch/PR).

Two independent jobs run in parallel on `ubuntu-latest`:

1. **`backend-ci` (`working-directory: backend`)**
   - Sets up **Python 3.14** with pip caching (`backend/requirements.txt`).
   - Upgrades `pip` and installs dependencies via `pip install -r requirements.txt`.
   - Runs `pip-audit -r requirements.txt` for Python dependency vulnerability scanning.
   - Runs `python -m compileall -q app tests` and `pytest -v` (isolated SQLite in-memory tests).
2. **`frontend-ci` (`working-directory: frontend`)**
   - Sets up **Node.js 22** with npm caching (`frontend/package-lock.json`).
   - Installs exact lockfile dependencies via `npm ci`.
   - Runs `npm audit --audit-level=high` for Node.js dependency vulnerability scanning.
   - Runs `npm run build` (`vite build`).

Any test, build, or dependency vulnerability failure at the configured audit threshold fails the CI job (`continue-on-error` is not used). Developers can view workflow runs and job logs in the repository's **Actions** tab on GitHub and on **Pull Request** status checks.

## Development Status

Localhost application and GitHub Actions CI (on branch `v.2.0`) are implemented. Continuous Deployment (CD), Docker, and AWS cloud infrastructure remain deferred until supervisor approval.
