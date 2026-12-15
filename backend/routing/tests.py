import json
from unittest.mock import patch

from django.test import RequestFactory, SimpleTestCase

from .services import haversine_miles, route_checkpoints
from .views import plan_trip


class RouteCheckpointDistanceTests(SimpleTestCase):
    def test_checkpoints_keep_the_selected_mile_intervals(self):
        coordinates = [[0, 0], [1, 0]]

        checkpoints = route_checkpoints(coordinates, 25)

        self.assertEqual(len(checkpoints), 4)
        self.assertEqual([distance for _, distance in checkpoints[:3]], [0.0, 25.0, 50.0])
        self.assertAlmostEqual(
            checkpoints[-1][1],
            haversine_miles(coordinates[0], coordinates[-1]),
        )


class PlanTripRecommendationsTests(SimpleTestCase):
    def test_all_three_ranked_routes_are_recommended(self):
        routes = [
            {"id": "route-1", "severe_miles": 2, "high_miles": 0, "average_risk": 1, "duration_hours": 5},
            {"id": "route-2", "severe_miles": 0, "high_miles": 0, "average_risk": 1, "duration_hours": 6},
            {"id": "route-3", "severe_miles": 0, "high_miles": 1, "average_risk": 2, "duration_hours": 7},
        ]
        request = RequestFactory().post(
            "/api/plan-trip/",
            data=json.dumps({
                "origin": "Chennai",
                "destination": "Bengaluru",
                "load_weight": 25000,
                "interval": 25,
                "departure": "2026-12-15T12:00:00Z",
            }),
            content_type="application/json",
        )

        with (
            patch("routing.views.geocode", side_effect=[{"label": "Chennai"}, {"label": "Bengaluru"}]),
            patch("routing.views.get_routes", return_value=[{}, {}, {}]),
            patch("routing.views.summarize_route", side_effect=routes),
        ):
            response = plan_trip(request)

        payload = json.loads(response.content)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([route["id"] for route in payload["routes"]], ["route-2", "route-3", "route-1"])
        self.assertEqual([route["rank"] for route in payload["routes"]], [1, 2, 3])
        self.assertTrue(all(route["recommended"] for route in payload["routes"]))
