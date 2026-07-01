"use strict";

// Gateway health checks.

const http = require("http");
const https = require("https");

// Return whether the Anthropic-compatible gateway accepts a connection.
// Any HTTP status in [200, 500) on either probe path counts as reachable.
function isGatewayReachable(baseUrl = "http://127.0.0.1:9000", timeout = 2000) {
  const probes = ["/v1/models", "/"];
  const root = baseUrl.replace(/\/+$/, "");

  return new Promise((resolve) => {
    let index = 0;

    const tryNext = () => {
      if (index >= probes.length) return resolve(false);
      let url;
      try {
        url = new URL(root + probes[index++]);
      } catch (err) {
        return resolve(false);
      }
      const lib = url.protocol === "https:" ? https : http;
      const req = lib.request(url, { method: "GET", timeout }, (res) => {
        res.resume();
        const ok = res.statusCode >= 200 && res.statusCode < 500;
        if (ok) return resolve(true);
        tryNext();
      });
      req.on("timeout", () => {
        req.destroy();
        tryNext();
      });
      req.on("error", () => tryNext());
      req.end();
    };

    tryNext();
  });
}

module.exports = { isGatewayReachable };
