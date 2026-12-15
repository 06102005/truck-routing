import json
from datetime import datetime, timedelta, timezone
from django.http import JsonResponse
from django.views.decorators.http import require_GET, require_POST
from .services import (
    geocode, get_routes, route_checkpoints, fetch_hourly_weather,
    ExternalServiceError,
)
from .risk import assess_weather, RISK_ORDER

def health(request):
    return JsonResponse({"status": "ok", "service": "Weather-Aware Truck Routing API"})

def parse_departure(value):
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        raise ValueError("Enter a valid departure date and time.")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)

def summarize_route(route, index, departure, interval, load_weight):
    coordinates = route["geometry"]["coordinates"]
    distance_miles = route["distance"] / 1609.344
    duration_hours = route["duration"] / 3600
    checkpoints = route_checkpoints(coordinates, interval)
    checkpoint_data = []
    total_severe = 0.0
    total_high = 0.0
    weighted_risk = 0.0
    for point, miles_at_point in checkpoints:
        arrival = departure + timedelta(hours=(miles_at_point / distance_miles) * duration_hours if distance_miles else 0)
        weather = fetch_hourly_weather(point[1], point[0], arrival, departure + timedelta(hours=168))
        risk = assess_weather(
            weather["wind_mph"], weather["rain_in_hr"], weather["snow_in_hr"], load_weight
        )
        previous_miles = checkpoint_data[-1]["distance_miles"] if checkpoint_data else 0.0
        segment_miles = max(0.0, miles_at_point - previous_miles)
        if risk["overall"] == "Severe":
            total_severe += segment_miles
        elif risk["overall"] == "High":
            total_high += segment_miles
        weighted_risk += RISK_ORDER[risk["overall"]]
        checkpoint_data.append({
            "id": f"{index}-{len(checkpoint_data) + 1}",
            "coordinates": point,
            "distance_miles": round(miles_at_point, 1),
            "segment_miles": round(segment_miles, 1),
            "arrival": arrival.isoformat(),
            "weather_time": weather["time"],
            "weather": weather,
            "risk": risk,
        })
    average_risk = weighted_risk / len(checkpoint_data) if checkpoint_data else 0
    return {
        "id": f"route-{index + 1}",
        "name": f"Route {index + 1}",
        "coordinates": coordinates,
        "distance_miles": round(distance_miles, 1),
        "duration_hours": round(duration_hours, 2),
        "eta": (departure + timedelta(seconds=route["duration"])).isoformat(),
        "severe_miles": round(total_severe, 1),
        "high_miles": round(total_high, 1),
        "average_risk": round(average_risk, 2),
        "checkpoints": checkpoint_data,
    }

@require_POST
def plan_trip(request):
    try:
        data = json.loads(request.body or "{}")
        origin_text = str(data.get("origin", "")).strip()
        destination_text = str(data.get("destination", "")).strip()
        load_weight = float(data.get("load_weight", 0))
        interval = int(data.get("interval", 25))
        departure = parse_departure(data.get("departure"))
        if not origin_text or not destination_text:
            return JsonResponse({"error": "Enter both an origin and a destination."}, status=400)
        if load_weight < 0:
            return JsonResponse({"error": "Load weight cannot be negative."}, status=400)
        if interval not in (10, 25, 50):
            return JsonResponse({"error": "Checkpoint interval must be 10, 25 or 50 miles."}, status=400)

        origin = geocode(origin_text)
        destination = geocode(destination_text)
        raw_routes = get_routes(origin, destination)
        routes = [
            summarize_route(route, index, departure, interval, load_weight)
            for index, route in enumerate(raw_routes)
        ]
        routes.sort(key=lambda route: (
            route["severe_miles"],
            route["high_miles"],
            route["average_risk"],
            route["duration_hours"],
        ))
        for index, route in enumerate(routes):
            route["rank"] = index + 1
            route["recommended"] = index < 3
        return JsonResponse({
            "origin": origin,
            "destination": destination,
            "departure": departure.isoformat(),
            "load_weight": load_weight,
            "interval": interval,
            "routes": routes,
            "message": "Three alternatives are requested from OSRM. The service may return fewer for some trips.",
        })
    except ValueError as error:
        return JsonResponse({"error": str(error)}, status=400)
    except ExternalServiceError as error:
        return JsonResponse({"error": str(error)}, status=502)
    except Exception as error:
        return JsonResponse({"error": f"Unable to plan this trip: {error}"}, status=502)


@require_POST
def corridor_forecast(request):
    try:
        data = json.loads(request.body or "{}")
        points = data.get("points", [])
        offset = int(data.get("offset_hours", 0))
        load_weight = float(data.get("load_weight", 0))
        if not 0 <= offset <= 48:
            return JsonResponse({"error": "Forecast offset must be between 0 and 48 hours."}, status=400)
        if len(points) > 100:
            return JsonResponse({"error": "Too many checkpoints in one forecast request."}, status=400)
        forecasts = []
        for point in points:
            coordinates = point.get("coordinates", [])
            if len(coordinates) != 2:
                continue
            base_arrival = parse_departure(point.get("arrival"))
            target = base_arrival + timedelta(hours=offset)
            weather = fetch_hourly_weather(
                float(coordinates[1]), float(coordinates[0]),
                target, target + timedelta(days=7)
            )
            risk = assess_weather(
                weather["wind_mph"], weather["rain_in_hr"],
                weather["snow_in_hr"], load_weight
            )
            forecasts.append({"id": point.get("id"), "weather": weather, "risk": risk})
        return JsonResponse({"forecasts": forecasts, "offset_hours": offset})
    except (ValueError, TypeError) as error:
        return JsonResponse({"error": str(error)}, status=400)
    except ExternalServiceError as error:
        return JsonResponse({"error": str(error)}, status=502)
    except Exception as error:
        return JsonResponse({"error": f"Unable to load corridor forecast: {error}"}, status=502)
