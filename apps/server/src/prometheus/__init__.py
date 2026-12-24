"""Prometheus: self-hosted admin dashboard backend."""

import os

# The release workflow builds the image with the tag it is releasing.
__version__ = os.environ.get("APP_VERSION", "").removeprefix("v") or "0.1.0"
