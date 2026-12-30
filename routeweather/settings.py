import os
from pathlib import Path
BASE_DIR = Path(__file__).resolve().parent.parent
# No accounts, cookies, or persistent data. Production secret is optional for
# this read-only, stateless API; never use the development key for signed state.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "routeweather-stateless-dev-only")
DEBUG = os.environ.get("DJANGO_DEBUG") == "1"
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver", ".vercel.app"]
ROOT_URLCONF = "routeweather.urls"
WSGI_APPLICATION = "routeweather.wsgi.application"
INSTALLED_APPS = []
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware", "django.middleware.common.CommonMiddleware"]
DATABASES = {}
USE_TZ = True
TIME_ZONE = "UTC"
DATA_UPLOAD_MAX_MEMORY_SIZE = 16384
APPEND_SLASH = False
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SECURE_REFERRER_POLICY = "same-origin"
