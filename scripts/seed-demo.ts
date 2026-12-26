import { createSandboxTenant, TmsClient } from '../server/tmsClient.js';
import { startConversation, handleCustomerMessage } from '../server/agent.js';

async function main() {
  const apiKey = process.env.TMS_API_KEY || (await createSandboxTenant(`dellivery-seed-${Date.now()}`)).api_key;
  console.log('Using TMS sandbox tenant key (first 10 chars):', apiKey.slice(0, 10) + '...');
  const client = new TmsClient({ apiKey });
  const ndr = await client.createSandboxNdr({
    reason_code: 'ADDRESS_ISSUE',
    language: 'hinglish',
    customer_name: 'Karan Malhotra',
  });
  console.log('Created live sandbox NDR:', ndr.awb);
  const started = await startConversation({ ndr, tmsApiKey: apiKey, source: 'seed_script' });
  const r1 = await handleCustomerMessage({
    conversationId: started.conversationId,
    text: 'Address galat hai. Flat 302, Shanti Apartments, SBI ATM ke paas, pincode 400013',
    tmsClient: client,
  });
  console.log('Turn 1 reply:', r1.messages[0]?.text);
  const r2 = await handleCustomerMessage({
    conversationId: started.conversationId,
    text: 'Haan sahi hai',
    tmsClient: client,
  });
  console.log('Turn 2 reply:', r2.messages[0]?.text);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
