from datetime import datetime, timedelta, timezone
import math
import requests

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
OSRM_URL = "https://router.project-osrm.org/route/v1/driving"
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
HEADERS = {"User-Agent": "WeatherAwareTruckRouting/1.0 (educational project)"}

class ExternalServiceError(Exception):
    pass

def geocode(place):
    response = requests.get(
        NOMINATIM_URL,
        params={"q": place, "format": "jsonv2", "limit": 1},
        headers=HEADERS,
        timeout=20,
    )
    response.raise_for_status()
    results = response.json()
    if not results:
        raise ExternalServiceError(f"Could not find the location: {place}")
    item = results[0]
    return {
        "lat": float(item["lat"]),
        "lon": float(item["lon"]),
        "label": item.get("display_name", place),
    }

def get_routes(origin, destination):
    coordinates = f'{origin["lon"]},{origin["lat"]};{destination["lon"]},{destination["lat"]}'
    response = requests.get(
        f"{OSRM_URL}/{coordinates}",
        params={
            "overview": "full",
            "geometries": "geojson",
            "steps": "false",
            "alternatives": "3",
        },
        timeout=30,
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("code") != "Ok" or not payload.get("routes"):
        raise ExternalServiceError("The routing service could not find a driving route.")
    return payload["routes"][:3]

def haversine_miles(a, b):
    radius = 3958.8
    lat1, lon1 = math.radians(a[1]), math.radians(a[0])
    lat2, lon2 = math.radians(b[1]), math.radians(b[0])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    value = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(value))

def route_checkpoints(coordinates, interval):
    points = [(coordinates[0], 0.0)]
    accumulated = 0.0
    next_mark = float(interval)
    for index in range(1, len(coordinates)):
        previous, current = coordinates[index - 1], coordinates[index]
        segment = haversine_miles(previous, current)
        while accumulated + segment >= next_mark:
            fraction = (next_mark - accumulated) / segment if segment else 0
            point = [
                previous[0] + (current[0] - previous[0]) * fraction,
                previous[1] + (current[1] - previous[1]) * fraction,
            ]
            points.append((point, next_mark))
            next_mark += interval
        accumulated += segment

    if abs(points[-1][1] - accumulated) < 1e-6:
        points[-1] = (coordinates[-1], accumulated)
    else:
        points.append((coordinates[-1], accumulated))
    return points

def fetch_hourly_weather(lat, lon, start, end):
    response = requests.get(
        WEATHER_URL,
        params={
            "latitude": lat,
            "longitude": lon,
            "hourly": "wind_speed_10m,precipitation,snowfall",
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timezone": "UTC",
            "forecast_days": 7,
        },
        timeout=25,
    )
    response.raise_for_status()
    hourly = response.json().get("hourly", {})
    times = hourly.get("time", [])
    if not times:
        raise ExternalServiceError("Weather forecast data is not available for this location.")
    target = start.replace(minute=0, second=0, microsecond=0)
    if target < datetime.fromisoformat(times[0]).replace(tzinfo=timezone.utc):
        target = datetime.fromisoformat(times[0]).replace(tzinfo=timezone.utc)
    if target > end:
        target = end
    index = min(range(len(times)), key=lambda i: abs(
        (datetime.fromisoformat(times[i]).replace(tzinfo=timezone.utc) - target).total_seconds()
    ))
    def value(name):
        values = hourly.get(name, [])
        return float(values[index] or 0) if index < len(values) and values[index] is not None else 0.0
    return {
        "time": times[index],
        "wind_mph": value("wind_speed_10m"),
        "rain_in_hr": value("precipitation"),
        "snow_in_hr": value("snowfall") / 2.54,
    }
