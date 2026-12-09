#!/usr/bin/env node
'use strict';
// Moves a project set up under the old name Flux to Velox's names, once (see lib/migrate.js).
//   node migrate.js [project folder]   prints what it moved, or nothing when there is nothing to move
const path = require('path');
const { migrateFrom, installSchedule } = require('../lib/migrate');
const res = migrateFrom(path.resolve(process.argv[2] || '.'), { installSchedule });
if (res) console.log(`Velox was called Flux: ${res.lines.join(' ')}`);
