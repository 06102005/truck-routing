# Weather-Aware Truck Routing

A React + Django application that compares up to three available driving routes using weather conditions, truck load weight and estimated travel time.

## Features
- Origin, destination, departure date/time and load weight.
- Up to three available OSRM routes, ranked and recommended by weather risk and travel time.
- Weather checkpoints every 10, 25 or 50 miles.
- Checkpoint forecasts matched to estimated arrival time.
- Wind, rain and snow risk classification with the assignment's load rules.
- Route ranking: fewest severe miles, fewest high miles, lowest average risk, then shortest duration.
- Interactive Leaflet map that follows the full OSRM road geometry, focuses on the selected route and labels checkpoints by their exact mile interval.
- Forecast slider from 0 to 48 hours.

## Requirements
- Python 3.10+
- Node.js 18+
- npm

## 1. Start the Django backend

Open a terminal in the project folder:

```bash
cd backend
python -m venv venv
```

Activate the environment:

**Windows PowerShell**
```powershell
venv\Scripts\Activate.ps1
```

**Windows Git Bash**
```bash
source venv/Scripts/activate
```

**macOS/Linux**
```bash
source venv/bin/activate
```

Install dependencies and start the server:

```bash
pip install -r requirements.txt
python manage.py runserver
```

The API runs at `http://127.0.0.1:8000`.

## 2. Start the React frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

## APIs used
- **Nominatim** – converts place names into coordinates.
- **OSRM** – obtains driving routes and route geometry. The public demo service may occasionally limit requests or return fewer than three alternatives for a particular trip.
- **Open-Meteo** – hourly wind, precipitation and snowfall forecasts. No API key is required for the public forecast endpoint.

These are public services, so availability and usage limits are controlled by their providers. For a production deployment, use provider-approved API plans and observe their usage policies.

## Notes on the assignment logic
- Wind thresholds: below 25, 25–34, 35–44, 45–54, and 55+ mph.
- Rain thresholds are inches per hour: below 0.10, 0.10–0.25, 0.25–0.50, 0.50–1.00, and above 1.00.
- Snow thresholds are inches per hour: below 0.5, 0.5–1.0, 1.0–2.0, 2.0–3.0, and above 3.0.
- The assignment's load rules are applied to the wind category:
  - 55+ mph: No Travel for every load.
  - 45–54 mph with a load above 30,000 lb: No Travel.
  - 35–44 mph with a load above 40,000 lb: Severe.
- The checkpoint risk is the highest adjusted category among wind, rain and snow.
- Severe miles and high miles are estimated by assigning each checkpoint the road distance since the previous checkpoint (with the final segment assigned to the last checkpoint). This keeps the comparison consistent across routes.
- The public weather API returns forecast data, not guaranteed road-condition measurements. Treat the recommendation as decision support and verify conditions before dispatch.

## Project structure

```text
weather-aware-truck-routing/
├── backend/
│   ├── manage.py
│   ├── requirements.txt
│   ├── config/
│   └── routing/
└── frontend/
    ├── package.json
    ├── index.html
    └── src/
```

## Troubleshooting
- If the backend cannot reach an API, check your internet connection and try again.
- The app recommends all routes returned by OSRM (up to three) and focuses the map on the selected route. OSRM does not guarantee three alternatives for every origin/destination pair.
- If the requested departure is outside the forecast window, Open-Meteo may not have forecast data for that time. Try a departure within the available forecast period.
- If port 8000 is already in use, run `python manage.py runserver 8001` and update `VITE_API_URL` in `frontend/.env`.
