import { runFullEval } from '../server/evalRunner.js';

async function main() {
  console.log('Running Dellivery NDR Rescue Eval Harness on 300 sample conversations...\n');
  const summary = await runFullEval({ saveToMainDb: true });

  console.log('=== EVAL SUMMARY ===');
  console.log(`Total:          ${summary.total}`);
  console.log(`Passed:         ${summary.passed}`);
  console.log(`Failed:         ${summary.failed}`);
  console.log(`Accuracy:       ${summary.accuracy}%`);
  console.log(`Rescued:        ${summary.rescuedCount}`);
  console.log(`PII Leaks:      ${summary.piiLeakCount} (target: 0)`);
  console.log(`Policy Blocks:  ${summary.policyBlockCount}`);
  console.log(`Bad Pincodes:   ${summary.pincodeRejectCaught}/${summary.pincodeRejectTotal} rejected (${summary.pincodeRejectRate}%)`);
  console.log(`Cost / Rescue:  ₹${summary.costBreakdownInr.costPerRescueInr} (budget ceiling: ₹${summary.costBreakdownInr.budgetCeilingInr})`);
  console.log(`Net ₹ Saved:    ₹${summary.costBreakdownInr.savingsVsRtoInr}`);
  console.log(`Provider:       ${summary.llmProvider}\n`);

  console.log('--- By Action ---');
  for (const [k, v] of Object.entries(summary.byAction).sort()) {
    console.log(`  ${k.padEnd(16)} ${v.passed}/${v.total} (${v.accuracy}%)`);
  }

  console.log('\n--- By Language ---');
  for (const [k, v] of Object.entries(summary.byLanguage).sort()) {
    console.log(`  ${k.padEnd(10)} ${v.passed}/${v.total} (${v.accuracy}%)`);
  }

  if (summary.failures.length > 0) {
    console.log('\n--- Sample Failures ---');
    for (const f of summary.failures.slice(0, 15)) {
      console.log(`  [${f.conversationId}] (${f.language}/${f.reasonCode}) ${f.failureReason}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
