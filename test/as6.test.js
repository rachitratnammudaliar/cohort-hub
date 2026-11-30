'use strict';
const test = require('node:test');
const { cases } = require('./as6.cases');

for (const c of cases) {
  test(`AS6 ${c.fr} ${c.id}: ${c.desc}`, () => c.check());
}
