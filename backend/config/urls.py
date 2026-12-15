from django.urls import path
from routing.views import health, plan_trip, corridor_forecast

urlpatterns = [
    path("api/health/", health),
    path("api/plan-trip/", plan_trip),
    path("api/corridor-forecast/", corridor_forecast),
]
