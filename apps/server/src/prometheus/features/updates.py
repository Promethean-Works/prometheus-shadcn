"""Release notices and self-update from the repo's GitHub releases."""

from prometheus.api import update
from prometheus.features import Feature

feature = Feature(routers=(update.router,))
