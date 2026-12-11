// Prints the synthetic test plan (src/domain/syntheticPlan.ts) starting on a date (default today), for
// the simulator walkthrough.   node scripts/synthetic-plan.mjs [YYYY-MM-DD]
import { syntheticPlan } from '../src/domain/syntheticPlan.ts';

console.log(JSON.stringify(syntheticPlan(process.argv[2])));
