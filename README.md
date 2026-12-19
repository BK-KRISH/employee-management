# Cloud-Based Employee and Project Management Portal

An enterprise three-tier web application for workforce administration, project lifecycle tracking, task delegation, and operational auditing.

## Architecture

- **Presentation Layer:** React.js (JavaScript), HTML5, CSS3, Tailwind CSS, Vite
- **Application Layer:** Python, FastAPI, Pydantic, Synchronous SQLAlchemy 2.0, JWT Authentication
- **Data Layer:** PostgreSQL, Alembic

## Project Structure

```text
employee-project-portal/
├── frontend/          # React + Vite + Tailwind CSS SPA
├── backend/           # FastAPI REST API + SQLAlchemy + Alembic
└── docs/              # Requirements analysis and architecture documentation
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
cd ~/Cloud-Based/employee-project-portal
./start.sh
```

### Application URLs
- **Frontend:** http://localhost:5173
- **Backend:** http://localhost:8000
- **API Docs (Swagger UI):** http://localhost:8000/docs

### Stopping Both Servers
Press **`Ctrl+C`** in the terminal running `./start.sh`. The script traps the interrupt signal and cleanly stops both the FastAPI and Vite process trees without leaving background servers running.

## Development Status

Workspace initialized for localhost-only development. Cloud deployment (AWS) and DevOps automation are deferred until supervisor approval.
# employee-management
