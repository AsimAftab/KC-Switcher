"""Gateway health checks."""

from __future__ import annotations

from urllib.error import URLError
from urllib.request import Request, urlopen


def is_gateway_reachable(base_url: str = "http://127.0.0.1:9000", timeout: float = 2.0) -> bool:
    """Return whether the Anthropic-compatible gateway accepts a connection."""

    for path in ("/v1/models", "/"):
        request = Request(f"{base_url.rstrip('/')}{path}", method="GET")
        try:
            with urlopen(request, timeout=timeout) as response:
                return 200 <= response.status < 500
        except URLError:
            continue
        except OSError:
            continue
    return False
