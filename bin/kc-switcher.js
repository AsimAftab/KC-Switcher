#!/usr/bin/env node
"use strict";

const { main } = require("../src/cli");

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exit(1);
  });
