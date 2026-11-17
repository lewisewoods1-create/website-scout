// Onboards the store's Stripe account onto your platform (Stripe Connect,
// Standard account). The owner clicks "Connect Stripe" in Settings -> Payments,
// completes Stripe's hosted onboarding, and from then on card payments flow to
// them with your fee deducted automatically.
import { corsHeaders, json } from '../_shared/cors.ts';
import { admin, getCaller, stripe } from '../_shared/clients.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const caller = await getCaller(req);
    if (!caller || !['owner', 'platform'].includes(caller.role)) return json({ error: 'Owner only' }, 403);

    const { action, return_url } = await req.json();
    const { data: platform } = await admin.from('platform_settings').select('*').eq('id', 1).single();
    let account = platform?.stripe_connected_account_id as string | null;

    if (action === 'status') {
      if (!account) return json({ connected: false });
      const a = await stripe.accounts.retrieve(account);
      return json({ connected: true, charges_enabled: a.charges_enabled, details_submitted: a.details_submitted });
    }

    if (!account) {
      const { data: store } = await admin.from('store_settings').select('name, email').eq('id', 1).single();
      const a = await stripe.accounts.create({
        type: 'standard',
        country: 'GB',
        email: store?.email ?? caller.email ?? undefined,
        business_profile: { name: store?.name },
      });
      account = a.id;
      await admin.from('platform_settings').update({ stripe_connected_account_id: account }).eq('id', 1);
    }

    const link = await stripe.accountLinks.create({
      account,
      type: 'account_onboarding',
      refresh_url: return_url,
      return_url,
    });
    return json({ url: link.url });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
