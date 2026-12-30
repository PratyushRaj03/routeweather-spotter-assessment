from django.urls import path
from planner import views
urlpatterns = [
    path("api/health", views.health), path("api/plan", views.plan),
    path("api/geocode", views.geocode),
    path("health", views.health), path("plan", views.plan), path("geocode", views.geocode),
]
