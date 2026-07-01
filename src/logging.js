"use strict";

// Minimal colored logger. Everything goes to stderr so command results printed
// to stdout stay clean and pipeable.

let COLOR = true;
let VERBOSE = false;

function paint(code, text) {
  return COLOR ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function configureLogging({ verbose = false, color = true } = {}) {
  VERBOSE = verbose;
  COLOR = color && process.stderr.isTTY !== false;
}

const log = {
  info: (msg) => console.error(`${paint("36", "info")}  ${msg}`),
  warn: (msg) => console.error(`${paint("33", "warn")}  ${msg}`),
  error: (msg) => console.error(`${paint("31", "error")} ${msg}`),
  debug: (msg) => {
    if (VERBOSE) console.error(`${paint("90", "debug")} ${msg}`);
  },
};

module.exports = { configureLogging, log };
