RISK_ORDER = {
    "Low": 0,
    "Moderate": 1,
    "High": 2,
    "Severe": 3,
    "No Travel": 4,
}

def category_for(value, thresholds):
    for limit, category, inclusive in thresholds:
        if (value >= limit if inclusive else value > limit):
            return category
    return "Low"

def wind_category(mph, load_weight):
    if mph >= 55:
        return "No Travel"
    if mph >= 45:
        return "No Travel" if load_weight > 30000 else "Severe"
    if mph >= 35:
        return "Severe" if load_weight > 40000 else "High"
    if mph >= 25:
        return "Moderate"
    return "Low"

def rain_category(inches_per_hour):
    if inches_per_hour > 1.0:
        return "No Travel"
    if inches_per_hour >= 0.5:
        return "Severe"
    if inches_per_hour >= 0.25:
        return "High"
    if inches_per_hour >= 0.10:
        return "Moderate"
    return "Low"

def snow_category(inches_per_hour):
    if inches_per_hour > 3.0:
        return "No Travel"
    if inches_per_hour >= 2.0:
        return "Severe"
    if inches_per_hour >= 1.0:
        return "High"
    if inches_per_hour >= 0.5:
        return "Moderate"
    return "Low"

def assess_weather(wind_mph, rain_in_hr, snow_in_hr, load_weight):
    wind = wind_category(wind_mph, load_weight)
    rain = rain_category(rain_in_hr)
    snow = snow_category(snow_in_hr)
    categories = {"wind": wind, "rain": rain, "snow": snow}
    overall = max(categories.values(), key=lambda item: RISK_ORDER[item])
    return {"wind": wind, "rain": rain, "snow": snow, "overall": overall}
