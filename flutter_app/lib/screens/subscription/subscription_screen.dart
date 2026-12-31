import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';

/// Complete Subscription, Checkout, Invoices, Cancellation & Refunds (Screens 64–81).
class SubscriptionScreen extends StatefulWidget {
  const SubscriptionScreen({super.key});

  @override
  State<SubscriptionScreen> createState() => _SubscriptionScreenState();
}

class _SubscriptionScreenState extends State<SubscriptionScreen> {
  List<Map<String, dynamic>> _invoices = [];
  List<Map<String, dynamic>> _refunds = [];
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadBilling();
  }

  Future<void> _loadBilling() async {
    final app = context.read<AppStateProvider>();
    try {
      final inv = await app.apiClient.get('/invoices', token: app.accessToken);
      final ref = await app.apiClient.get('/refund-requests', token: app.accessToken);
      if (mounted) {
        setState(() {
          _invoices = (inv as List<dynamic>).whereType<Map<String, dynamic>>().toList();
          _refunds = (ref as List<dynamic>).whereType<Map<String, dynamic>>().toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _startCheckout(String planSlug, String planName, int priceCents) async {
    final ok = await showNeonConfirmDialog(
      context,
      title: 'Checkout Review — $planName',
      message: 'Server price: \$${(priceCents / 100).toStringAsFixed(2)}/month.\n\n'
          'No raw card details are collected by the app. Payment activates ONLY after verified gateway webhook.',
      confirmLabel: 'Create Order',
    );
    if (!ok || !mounted) return;
    final app = context.read<AppStateProvider>();
    setState(() => _busy = true);
    try {
      final res = await app.apiClient.post(
        '/payments/orders',
        {'plan_slug': planSlug, 'gateway': 'sandbox'},
        token: app.accessToken,
      ) as Map<String, dynamic>;
      if (mounted) {
        showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Payment Pending Verification'),
            content: Text(
              'Order Ref: ${res['gateway_order_ref']}\n'
              'Status: ${res['status']}\n\n'
              'Plan activates automatically once the payment gateway delivers a signed webhook.',
            ),
            actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Order failed: $e')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancelPlan() async {
    final ok = await showNeonConfirmDialog(
      context,
      title: 'Cancel Subscription?',
      message: 'Your conversations remain intact and normal AI Chat continues on Free policy while Agents pause.',
      confirmLabel: 'Confirm Cancel',
      destructive: true,
    );
    if (!ok || !mounted) return;
    final app = context.read<AppStateProvider>();
    try {
      await app.apiClient.post('/subscriptions/cancel', {}, token: app.accessToken);
      await app.refreshEntitlements();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Subscription cancellation recorded.')));
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final ent = app.entitlements;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Subscription & Billing'),
        actions: [
          IconButton(
            tooltip: 'Refresh Entitlements',
            onPressed: () async {
              await app.refreshEntitlements();
              await app.refreshPlans();
              await _loadBilling();
            },
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const NeonHeroBanner(
            imageAsset: 'assets/images/subscription_plans.jpg',
            badge: 'Plans & Entitlements',
            title: 'Server-Verified Subscriptions',
            subtitle: 'Zero card storage in app. Webhooks verify every activation.',
            height: 158,
          ),
          const SizedBox(height: 16),
          if (ent != null)
            Card(
              color: ent.isDowngradedToFree
                  ? AppColors.warning.withValues(alpha: 0.14)
                  : AppColors.primary.withValues(alpha: 0.16),
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${ent.planName} Plan${ent.isTrial ? ' (Free Trial)' : ''}',
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 6),
                    Text('Status: ${ent.subscriptionStatus.toUpperCase()}'),
                    Text('Daily AI Usage: ${ent.dailyUsed} / ${ent.dailyLimit}'),
                    Text('Monthly AI Usage: ${ent.monthlyUsed} / ${ent.monthlyLimit}'),
                    if (ent.expiresAt != null) Text('Expires: ${ent.expiresAt}'),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: ent.effectiveFeatures.entries
                          .map(
                            (e) => Chip(
                              avatar: Icon(
                                e.value ? Icons.check_circle_rounded : Icons.block_rounded,
                                size: 15,
                                color: e.value ? AppColors.success : AppColors.error,
                              ),
                              label: Text(e.key.replaceAll('_', ' '), style: const TextStyle(fontSize: 11)),
                            ),
                          )
                          .toList(),
                    ),
                    if (ent.planSlug != 'free') ...[
                      const SizedBox(height: 12),
                      TextButton.icon(
                        onPressed: _cancelPlan,
                        icon: const Icon(Icons.cancel_outlined, color: AppColors.error, size: 18),
                        label: const Text('Cancel Subscription', style: TextStyle(color: AppColors.error)),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          const SizedBox(height: 18),
          const Text('Available Plans', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 8),
          for (final p in app.plans)
            Card(
              child: ListTile(
                title: Text(
                  '${p.name} — ${p.priceCents == 0 ? 'Free' : '\$${(p.priceCents / 100).toStringAsFixed(2)}/${p.billingPeriod}'}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: Text('${p.description}\nDaily: ${p.dailyLimit} • Monthly: ${p.monthlyLimit}'),
                isThreeLine: true,
                trailing: p.priceCents > 0
                    ? ElevatedButton(
                        onPressed: _busy ? null : () => _startCheckout(p.slug, p.name, p.priceCents),
                        child: const Text('Select'),
                      )
                    : const Chip(label: Text('Base')),
              ),
            ),
          const SizedBox(height: 18),
          const Text('Invoices & Receipts', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 8),
          if (_invoices.isEmpty)
            const Card(child: ListTile(title: Text('No invoices issued yet.')))
          else
            for (final inv in _invoices)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.receipt_long_rounded, color: AppColors.accent),
                  title: Text('${inv['invoice_number']} — ${inv['plan_name']}'),
                  subtitle: Text('${inv['currency']} ${((inv['total_cents'] as num) / 100).toStringAsFixed(2)} • ${inv['status']}'),
                ),
              ),
          if (_refunds.isNotEmpty) ...[
            const SizedBox(height: 18),
            const Text('Refund Requests', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            for (final r in _refunds)
              Card(child: ListTile(title: Text(r['reason']?.toString() ?? ''), subtitle: Text('Status: ${r['status']}'))),
          ],
        ],
      ),
    );
  }
}
