'use strict';

// Answer keys are data only. No model-generated scripts or shell commands are run.
const outputs = {
  independent: ['alpha.txt', 'beta.txt', 'gamma.txt'],
  single: ['settings.json'],
  shared: ['registry.json', 'server.json', 'client.json'],
};
const single = [
  ['Repair the limits array in settings.json. Clamp each entry to inclusive [1,6]. Input [0,7,3,-2,5,1,6,9]. Return the repaired integer array.', [1, 6, 3, 1, 5, 1, 6, 6]],
  ['Repair the selected cards array in settings.json. Remove duplicates retaining the first exact spelling, case sensitive. Input ["B","A","b","B","C","A","b","D"].', ['B', 'A', 'b', 'C', 'D']],
  ['Repair the retry delays in settings.json. Return seven delays in milliseconds starting at 350. Double every step up to a cap of 3000.', [350, 700, 1400, 2800, 3000, 3000, 3000]],
];
const shared = [
  ['Publish a registry of endpoint ids for GET /items=41, POST /items=17, GET /items/:id=29. Return ids in ascending numerical order.', [17, 29, 41]],
  ['Implement server dispatch under GET /items=41, POST /items=17, GET /items/:id=29. Return registered ids for GET /items/1, POST /items, GET /items, GET /items/2. Use the published registry.', [29, 17, 41, 29]],
  ['Implement client dispatch under GET /items=41, POST /items=17, GET /items/:id=29. Return registered ids for listing, opening an item, creating an item, and listing again. Use the published registry.', [41, 29, 17, 41]],
];

module.exports = { outputs, single, shared };
