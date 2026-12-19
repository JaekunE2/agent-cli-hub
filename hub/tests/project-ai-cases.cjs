'use strict';

const cases = {
  'alpha.txt': ['Select unblocked cards in order. Return their ids. A card is unblocked when all its dependencies are complete. Complete ids: A and D. Cards: J(A), K(A,B), L(), M(J), N(A,D), P(C), Q(D,D).', ['J', 'L', 'N', 'Q']],
  'beta.txt': ['Intervals are half-open [start,end) in seconds: [0,5), [3,10), [7,14), [13,19), [16,20), [17,18). Return [peak concurrent jobs, seconds with at least two jobs, seconds with exactly three jobs].', [3, 9, 1]],
  'gamma.txt': ['Return eligible ids in order. Match paths case-insensitively under src/api or tests, using directory boundaries. A:src/api2/a, B:src/API/x, C:tests/unit/a, D:scripts/test, E:testSuite/f, F:docs/src/api, G:tests/c, H:SRC/API/deep/x.', ['B', 'C', 'G', 'H']],
};

const all = Object.keys(cases);
const item = (name, suite) => require('./project-ai-inputs.cjs')[suite]?.[all.indexOf(name)] || cases[name];

function prompt(names, native, suite, registry) {
  return [
    'Solve the independent tasks below. Work only from these inputs. Do not access files, shell, network or other services.',
    native ? 'Explicitly spawn three subagents in parallel, one per task. Wait for all results and verify them. Subagents must work only from the input and must not use tools.'
      : 'Solve directly without subagents or tools.',
    'Output exactly one JSON object keyed by the supplied file names. Every value must be the requested JSON array.',
    ...(registry ? ['The published endpoint registry is ' + registry] : []),
    ...names.map(name => name + ': ' + item(name, suite)[0]),
  ].join('\n');
}

const expected = (name, suite) => JSON.stringify(item(name, suite)[1]);

function score(answer, names, suite) {
  const result = {};
  let parsed;
  try { parsed = JSON.parse(answer.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')); }
  catch { return result; }
  if (!parsed || Object.keys(parsed).length !== names.length) return result;
  for (const name of names) {
    if (Object.hasOwn(parsed, name) && JSON.stringify(parsed[name]) === expected(name, suite)) result[name] = expected(name, suite);
  }
  return result;
}

module.exports = { prompt, score, expected, names: all };
