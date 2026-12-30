# RouteWeather
A React + TypeScript / Django assessment for weather-aware truck route comparison.

## Run locally
Requirements: Python 3.12+, Node.js 22+ and npm. No API keys required for this non-commercial assessment prototype.

In one terminal:
```sh
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py runserver 127.0.0.1:8000
```

In another terminal:
```sh
npm ci
npm run dev -- --host 127.0.0.1
```
Open the Vite URL. The initial demo uses three real truck routes recorded from the Valhalla routing API for Chicago–Indianapolis with **explicitly synthetic weather**. Select Live forecast, search cities and compare routes to fetch current data. Public API coverage and alternatives vary; the app never fabricates live data.

## Implementation

- **React + TypeScript + Vite**: route form, searchable locations, map and route cards, forecast slider, risk breakdown, checkpoint table and responsive layout.
- **Django**: provider integration, request validation, distance-based checkpoint interpolation, estimated arrival time, risk rules and recommendation engine.
- **Valhalla**: truck-costing route alternatives, route distance and travel duration, polyline6 geometry, maneuver timings.
- **Open-Meteo**: geocoding and hourly wind, rain and snow forecasts; batched by coordinates; UTC time, mph and inches. Data are nearest forecast hour to the checkpoint ETA. Rain/snow are provider hourly amounts and converted to inches if needed.
- **Leaflet + leaflet.heat**: route selection, risk markers and interactive 0–48-hour forecast heat layer sampled at trip corridor checkpoints. Heat layer is a qualitative corridor visualization, not a meteorological raster.
- **No Travel** routes are excluded. Among eligible routes, select fewest severe miles, then fewest high miles, then lowest distance-weighted average risk (0–4), then shortest duration. Assign each interval the maximum risk of its two endpoints; include the final fractional interval. No Travel remains distinct from Severe.
- Boundary policy: shared rain/snow threshold boundaries use the more conservative higher category (except 1.00 rain and 3.00 snow, which remain Severe because No Travel is strictly greater). Cargo thresholds are strictly greater than 30,000 and 40,000 lb.

## API

`GET /api/health`: Django service status.
`GET /api/geocode?q=Chicago`: place suggestions.
`POST /api/plan`: JSON input:

```json
{
  "origin": {"label":"Chicago, Illinois, US","lat":41.8781,"lon":-87.6298},
  "destination": {"label":"Indianapolis, Indiana, US","lat":39.7684,"lon":-86.1581},
  "departure":"2026-12-31T12:00:00Z",
  "loadWeight":35000,
  "intervalMiles":25,
  "mode":"demo"
}
```

For live mode, use a departure within 48 hours of now. Result includes routes, geometry, ETAs, checkpoints, conditions, distance by risk, recommended ID, provider details and 49 hourly forecast-risk values per checkpoint. Trips capped at 48 hours and 450 checkpoints to avoid excessive calls.

## Tests
```sh
python manage.py test planner -v 2
npm run build
```
Tests cover all weather thresholds, strict cargo inequalities, invalid input, route ranking, no-travel exclusion, weighted intervals, polyline, checkpoint ETA, forecast coverage and Django API responses.

## Hosting
The root is a Vite project with Django WSGI adapters under `api/`. Vercel builds static React assets and Python functions from the same source. `vercel.json` configures Vite and function duration; the demo fixture is included. No database or authentication required. Use a free/hobby account for a non-commercial assessment. For production, configure an appropriate private routing service, licensed forecast access, operational monitoring and vehicle-specific restrictions.

## Limitations and attribution
This is an **assessment prototype, not a certified truck navigation or safety system**. Actual vehicle routing depends on gross weight, dimensions, legal restrictions, current road advisories and professional judgment; the assessment only specifies cargo load. Valhalla uses generic truck costing, not verified vehicle-specific constraints. The free APIs may return fewer than three distinct routes; display all returned routes with a warning rather than inventing alternatives. The forecast heat layer shows local samples, not full-resolution weather radar. The demo fixture contains real recorded Valhalla road geometries and generated illustrative weather, explicitly distinguished from live mode. Forecasts can change and nearest-hour sampling is approximate. This prototype is for non-commercial assessment only.

- [Valhalla documentation](https://valhalla.github.io/valhalla/) and OpenStreetMap contributors (ODbL); demo endpoint fair use applies.
- [Open-Meteo documentation](https://open-meteo.com/en/docs), forecast data CC BY 4.0; free service limited to non-commercial use.
- Basemap: OpenStreetMap contributors; public tiles subject to the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
