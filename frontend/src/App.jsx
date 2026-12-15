import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { Truck, MapPin, CalendarClock, Weight, Route as RouteIcon, ShieldCheck, Clock3, AlertTriangle, CloudRain, Wind, Snowflake, ChevronRight, LoaderCircle } from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const colors = { Low: "#15966b", Moderate: "#d6a52b", High: "#e47b31", Severe: "#d64b4b", "No Travel": "#8f263d" };

function FitRoute({ route }) {
  const map = useMap();
  useEffect(() => {
    if (!route?.coordinates?.length) return;
    const points = route.coordinates.map(([lon, lat]) => [lat, lon]);
    map.fitBounds(points, { padding: [35, 35], maxZoom: 12 });
  }, [route, map]);
  return null;
}

function formatDuration(hours) {
  const total = Math.round(hours * 60);
  const days = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  return `${days ? `${days}d ` : ""}${h}h ${m}m`;
}

function getRequestError(error, fallback) {
  if (error instanceof TypeError) {
    return "Backend unavailable. Start Django at http://127.0.0.1:8000 and retry.";
  }
  return error instanceof Error ? error.message : fallback;
}

function RiskPill({ risk }) {
  return <span className="risk-pill" style={{ background: `${colors[risk]}18`, color: colors[risk], borderColor: `${colors[risk]}55` }}>{risk}</span>;
}

function App() {
  const [form, setForm] = useState({
    origin: "Chennai, India",
    destination: "Bengaluru, India",
    departure: new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16),
    load_weight: "25000",
    interval: "25"
  });
  const [result, setResult] = useState(null);
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [forecastOffset, setForecastOffset] = useState(0);
  const [forecastData, setForecastData] = useState({});
  const [forecastLoading, setForecastLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  async function planTrip(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    setSelectedRoute(null);
    try {
      const response = await fetch(`${API_URL}/api/plan-trip/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, load_weight: Number(form.load_weight), interval: Number(form.interval), departure: new Date(form.departure).toISOString() })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The trip could not be planned.");
      setResult(payload);
      setSelectedRoute(payload.routes[0]?.id || null);
    } catch (err) {
      setError(getRequestError(err, "Could not plan this trip. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  const activeRoute = result?.routes.find(route => route.id === selectedRoute);
  useEffect(() => {
    if (!activeRoute || !result) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setForecastLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/corridor-forecast/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            points: activeRoute.checkpoints.map(({ id, coordinates, arrival }) => ({ id, coordinates, arrival })),
            offset_hours: forecastOffset,
            load_weight: Number(result.load_weight)
          })
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Forecast could not be refreshed.");
        if (!cancelled) {
          setForecastData(Object.fromEntries(payload.forecasts.map(item => [item.id, item])));
        }
      } catch (err) {
        if (!cancelled) setError(getRequestError(err, "Could not refresh the forecast."));
      } finally {
        if (!cancelled) setForecastLoading(false);
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeRoute, forecastOffset, result]);

  const heatPoints = useMemo(() => {
    if (!activeRoute) return [];
    return activeRoute.checkpoints.map(point => {
      const forecast = forecastData[point.id];
      const shifted = new Date(new Date(point.arrival).getTime() + forecastOffset * 3600000);
      return {
        ...point,
        weather: forecast?.weather || point.weather,
        risk: forecast?.risk || point.risk,
        forecastLabel: shifted.toLocaleString([], { dateStyle: "short", timeStyle: "short" })
      };
    });
  }, [activeRoute, forecastOffset, forecastData]);

  return (
    <div className="app-shell">
      <main className="page">
        <section className="hero">
          <div className="eyebrow"><span></span> SMART FLEET PLANNING</div>
          <h1>Weather-aware <em>truck routing.</em></h1>
          <p>Plan safer trips with weather-aware routing.</p>
        </section>

        <section className="planner card">
          <div className="section-heading">
            <div className="heading-icon"><Truck size={20}/></div>
            <div><h2>Plan your journey</h2></div>
          </div>
          <form onSubmit={planTrip}>
            <div className="form-grid">
              <label className="field"><span><MapPin size={15}/> ORIGIN</span><input value={form.origin} onChange={e => update("origin", e.target.value)} placeholder="City, state or address" required /></label>
              <label className="field"><span><MapPin size={15}/> DESTINATION</span><input value={form.destination} onChange={e => update("destination", e.target.value)} placeholder="City, state or address" required /></label>
              <label className="field"><span><CalendarClock size={15}/> DEPARTURE DATE & TIME</span><input type="datetime-local" value={form.departure} onChange={e => update("departure", e.target.value)} required /></label>
              <label className="field"><span><Weight size={15}/> LOAD WEIGHT (LB)</span><input type="number" min="0" step="100" value={form.load_weight} onChange={e => update("load_weight", e.target.value)} required /></label>
              <label className="field interval-field"><span><RouteIcon size={15}/> WEATHER CHECKPOINT INTERVAL</span><select value={form.interval} onChange={e => update("interval", e.target.value)}><option value="10">Every 10 miles</option><option value="25">Every 25 miles</option><option value="50">Every 50 miles</option></select></label>
              <div className="submit-wrap"><button className="primary-button" type="submit" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={17}/> Finding routes...</> : <>Find safer routes <ChevronRight size={18}/></>}</button></div>
            </div>
          </form>
          {error && <div className="error-message"><AlertTriangle size={17}/>{error}</div>}
        </section>

        {loading && <div className="loading-panel"><div className="loader-ring"></div><h3>Planning your trip</h3><p>Checking routes and forecast conditions.</p></div>}

        {result && !loading && <>
          <section className="results-heading">
            <div><div className="eyebrow"><span></span> TRIP ANALYSIS</div><h2>{result.origin.label.split(",").slice(0,2).join(",")} <span>to</span> {result.destination.label.split(",").slice(0,2).join(",")}</h2><p>{Number(result.load_weight).toLocaleString()} lb load · Checkpoints every {result.interval} miles · {result.routes.length} route option(s) returned</p></div>
            <div className="recommended-tag"><ShieldCheck size={16}/> TOP {Math.min(3, result.routes.length)} RECOMMENDED</div>
          </section>

          <section className="summary-grid">
            <div className="summary-card"><span className="summary-icon green"><ShieldCheck size={18}/></span><small>TOP-RANKED ROUTE</small><strong>{result.routes[0]?.name || "—"}</strong><span>Highest recommendation</span></div>
            <div className="summary-card"><span className="summary-icon blue"><RouteIcon size={18}/></span><small>ROUTE DISTANCE</small><strong>{result.routes[0]?.distance_miles ?? "—"} mi</strong><span>Recommended route</span></div>
            <div className="summary-card"><span className="summary-icon amber"><Clock3 size={18}/></span><small>ESTIMATED DRIVE</small><strong>{result.routes[0] ? formatDuration(result.routes[0].duration_hours) : "—"}</strong><span>Driving time estimate</span></div>
            <div className="summary-card"><span className="summary-icon red"><AlertTriangle size={18}/></span><small>SEVERE EXPOSURE</small><strong>{result.routes[0]?.severe_miles ?? "—"} mi</strong><span>Estimated severe miles</span></div>
          </section>

          <section className="content-grid">
            <div className="route-panel card">
              <div className="panel-title"><div><h3>Route comparison</h3><p>Ranked by weather risk, then travel time.</p></div><span className="tiny-label">RANKED</span></div>
              <div className="route-list">
                {result.routes.map(route => <button key={route.id} type="button" aria-pressed={selectedRoute === route.id} className={`route-option ${selectedRoute === route.id ? "selected" : ""}`} onClick={() => setSelectedRoute(route.id)}>
                  <div className="route-top"><span className="route-number">{route.rank}</span><div className="route-name"><strong>{route.name}</strong>{route.recommended && <span className="best-label">{route.rank === 1 ? "TOP RECOMMENDATION" : "RECOMMENDED"}</span>}</div><span className="route-distance">{route.distance_miles} mi</span></div>
                  <div className="route-stats"><span><Clock3 size={14}/>{formatDuration(route.duration_hours)}</span><span><AlertTriangle size={14}/>{route.severe_miles} severe mi</span><span><span className="mini-dot" style={{background: colors.High}}></span>{route.high_miles} high mi</span></div>
                  <div className="route-bottom"><span>ETA {new Date(route.eta).toLocaleString([], {dateStyle:"medium",timeStyle:"short"})}</span><span>Avg. risk score {route.average_risk}/4</span></div>
                </button>)}
              </div>
              <div className="ranking-note"><strong>Ranking order</strong><ol><li>Fewest severe miles</li><li>Fewest high miles</li><li>Lowest average risk</li><li>Shortest travel time</li></ol></div>
            </div>

            <div className="map-panel card">
              <div className="panel-title"><div><h3>Route and checkpoints</h3><p>Full road path with {result.interval}-mile checkpoints.</p></div><span className="map-live"><i></i> MAP VIEW</span></div>
              <div className="map-wrap">
                <MapContainer center={[20, 78]} zoom={5} scrollWheelZoom className="leaflet-map">
                  <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
                  <FitRoute route={activeRoute}/>
                  {activeRoute && <Polyline key={`${activeRoute.id}-outline`} positions={activeRoute.coordinates.map(([lon,lat]) => [lat,lon])} pathOptions={{ color: "#ffffff", weight: 9, opacity: 0.95, lineCap: "round", lineJoin: "round" }} smoothFactor={0} interactive={false}/>}
                  {activeRoute && <Polyline key={activeRoute.id} positions={activeRoute.coordinates.map(([lon,lat]) => [lat,lon])} pathOptions={{ color: "#087f8c", weight: 5, opacity: 1, lineCap: "round", lineJoin: "round" }} smoothFactor={0}/>}
                  {activeRoute && heatPoints.map(point => <CircleMarker key={point.id} center={[point.coordinates[1], point.coordinates[0]]} radius={6} pathOptions={{ color: colors[point.risk.overall], fillColor: colors[point.risk.overall], fillOpacity: 1, weight: 2 }}><Tooltip permanent direction="top" offset={[0, -5]} className="checkpoint-mile-label">{point.distance_miles.toFixed(1)} mi</Tooltip><Popup><div className="map-popup"><strong>{point.distance_miles.toFixed(1)} miles from start</strong><RiskPill risk={point.risk.overall}/><span>ETA: {new Date(point.arrival).toLocaleString()}</span><span>Wind: {point.weather.wind_mph.toFixed(1)} mph</span><span>Rain: {point.weather.rain_in_hr.toFixed(2)} in/hr</span><span>Snow: {point.weather.snow_in_hr.toFixed(2)} in/hr</span></div></Popup></CircleMarker>)}
                </MapContainer>
              </div>
              <div className="map-legend"><span><i style={{background:colors.Low}}></i>Low</span><span><i style={{background:colors.Moderate}}></i>Moderate</span><span><i style={{background:colors.High}}></i>High</span><span><i style={{background:colors.Severe}}></i>Severe</span><span><i style={{background:colors["No Travel"]}}></i>No Travel</span></div>
              <div className="forecast-control"><div className="forecast-title"><div><strong>Weather forecast</strong><small>Adjust the forecast time.</small></div><span>+{forecastOffset} HOURS {forecastLoading ? "· UPDATING" : ""}</span></div><input type="range" min="0" max="48" step="1" value={forecastOffset} onChange={e => setForecastOffset(Number(e.target.value))}/><div className="range-labels"><span>Departure</span><span>24 hours</span><span>48 hours</span></div><p className="forecast-hint">Checkpoint colors show weather risk. Route rankings use conditions at the estimated arrival time.</p></div>
            </div>
          </section>

          <section className="checkpoint-panel card">
            <div className="panel-title"><div><h3>Checkpoint weather details</h3><p>{activeRoute?.name || "Selected route"} · Forecast at estimated arrival time</p></div><span className="tiny-label">{activeRoute?.checkpoints.length || 0} CHECKPOINTS</span></div>
            <div className="table-scroll"><table><thead><tr><th>LOCATION</th><th>ESTIMATED ARRIVAL</th><th>WIND</th><th>RAIN</th><th>SNOW</th><th>OVERALL RISK</th></tr></thead><tbody>{activeRoute?.checkpoints.map(point => <tr key={point.id}><td><strong>{point.distance_miles} mi</strong><small>from origin</small></td><td>{new Date(point.arrival).toLocaleString([], {dateStyle:"medium",timeStyle:"short"})}</td><td><Wind size={14}/>{point.weather.wind_mph.toFixed(1)} mph <RiskPill risk={point.risk.wind}/></td><td><CloudRain size={14}/>{point.weather.rain_in_hr.toFixed(2)} in/hr <RiskPill risk={point.risk.rain}/></td><td><Snowflake size={14}/>{point.weather.snow_in_hr.toFixed(2)} in/hr <RiskPill risk={point.risk.snow}/></td><td><RiskPill risk={point.risk.overall}/></td></tr>)}</tbody></table></div>
          </section>
          <p className="disclaimer"><AlertTriangle size={15}/> Planning aid only. Check official weather alerts and road restrictions before departure.</p>
        </>}
        <footer><span> Weather-aware fleet planning</span></footer>
      </main>
    </div>
  );
}

export default App;
