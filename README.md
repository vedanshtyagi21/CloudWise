# CloudWise — Cloud Service Model & Cost Advisor

React + TypeScript dashboard with a FastAPI REST backend and PostgreSQL persistence. Estimates use the fictional ABES rate card from the Cloud Hackathon 2026 Problem 2 brief. The simulator does not call a cloud provider, provision resources, or incur cloud charges.

## Features

- Workload form with editable 24-hour requests/second curve and Campus ERP, Food delivery, and Steady API templates.
- Deterministic service-model and deployment-model recommendation with visible reasons.
- 30-day on-demand IaaS, reserved IaaS, PaaS, SaaS, and on-premise cost comparison with compute, storage, and transfer separated.
- 24-hour elasticity simulation with 70% target utilization, one-hour scale-up delay, over-provisioning waste, saved cost, and SLA breach hours.
- Saved scenarios in PostgreSQL, shareable `/scenario/{id}` links, and side-by-side comparison.
- `GET /health`, `POST /api/estimate`, `GET/POST /api/scenarios`, `GET /api/scenarios/{id}`, and `GET /api/scenarios/compare?id=1&id=2`.

## Local setup

1. Install Node.js 20+ and Python 3.11+.
2. Create a free Neon PostgreSQL project. Copy its pooled connection string into a root `.env` file as `DATABASE_URL`. Include `sslmode=require`.
3. Install and start the API:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn backend.main:app --reload --port 8000
   ```

4. In a second terminal, install and start the React app:

   ```powershell
   npm install
   npm run dev
   ```

5. Open `http://localhost:5173`. Vite proxies `/api/*` and `/health` to FastAPI on port 8000.

The API creates its two PostgreSQL tables when it starts. It stays available for stateless estimate requests if the database has not been configured; health and scenario endpoints report database errors until Neon is connected. All saved workload data and results live in PostgreSQL.

## API example

```json
{
  "trafficCurve": [30,24,20,18,22,35,70,110,145,180,195,210,220,205,190,180,200,235,255,230,180,120,75,45],
  "storageGb": 250,
  "dataTransferGb": 500,
  "userCount": 80,
  "osControl": false,
  "campusOnly": false,
  "dataSetGb": 120
}
```

`POST /api/estimate` accepts that JSON and returns both the monthly cost breakdown and the 24-hour elasticity result. Inputs are validated by Pydantic. Monthly compute uses 720 hours, storage is ₹2/GB-month, and outbound transfer is ₹5/GB.

## Free-tier deployment

- Connect this repository to a Vercel Hobby project. `vercel.json` builds the React/Vite static frontend and routes FastAPI through a Python Function. Set `DATABASE_URL` in Vercel project environment variables to the Neon pooled connection string. Keep both platforms on their free tiers; do not enable paid add-ons or enter payment details.
- Keep the Neon project on its free plan. Do not commit `.env` or connection strings.
- After deploying, verify `/health`, `/api/estimate`, and a saved scenario URL. A fresh visit to `/scenario/{id}` is served by the React app and loaded from PostgreSQL.
- The frontend and backend use same-origin `/api` paths on Vercel. For a separately hosted API, set `VITE_API_URL` to its HTTPS origin and allow that origin in FastAPI CORS.

## Rate-card assumptions

| Option | Price | Capacity |
| --- | ---: | ---: |
| IaaS Small (2 vCPU, 4 GB) | ₹4/hour | 100 req/s |
| IaaS Medium (4 vCPU, 8 GB) | ₹8/hour | 200 req/s |
| IaaS Large (8 vCPU, 16 GB) | ₹16/hour | 400 req/s |
| Reserved IaaS | 40% off, charged for 720 hours | Same as selected tier |
| PaaS app instance | ₹6/hour | 150 req/s |
| SaaS | ₹150/user/month | Unlimited |
| On-premise server | ₹2,40,000 amortized over 36 months + ₹3,000/month upkeep | 400 req/s |
| Storage | ₹2/GB-month | — |
| Data transfer out | ₹5/GB | — |

Instance count is `max(1, ceil(requests per second / (capacity × 70%)))`. For the elasticity chart, the fixed plan provisions to the 24-hour peak; the elastic plan follows each hour's demand, and the previous hour's instance count serves the current hour to represent the specified one-hour scale-up delay.

## Architecture and ORM note

The requested React and FastAPI stack is implemented with SQLAlchemy 2 for PostgreSQL. Prisma is a JavaScript/TypeScript ORM and does not run inside a Python FastAPI service; adding a separate Node data-access service would add an extra deployed service and database boundary. SQLAlchemy is the direct Python ORM for the FastAPI backend. There is one database schema, defined in `backend/models.py`.
