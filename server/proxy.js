#!/usr/bin/env node
// VAI-TWIN local server. Kept as the start command (`node server/proxy.js`); the server itself is proxy.mjs and lib/*.mjs.
import('./proxy.mjs').catch(e => { console.error(e); process.exit(1); });
