import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/services/phone_control_service.dart';
import '../../core/theme/app_colors.dart';

class PhoneControllerScreen extends StatefulWidget {
  const PhoneControllerScreen({super.key});

  @override
  State<PhoneControllerScreen> createState() => _PhoneControllerScreenState();
}

class _PhoneControllerScreenState extends State<PhoneControllerScreen> {
  final _cmdCtrl = TextEditingController();
  Map<String, dynamic>? _deviceStatus;
  String? _lastFeedback;
  bool _flashlightOn = false;

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  @override
  void dispose() {
    _cmdCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadStatus() async {
    final status = await context.read<AppStateProvider>().phoneControlService.getDeviceStatus();
    if (mounted) setState(() => _deviceStatus = status);
  }

  Future<void> _confirmAndExecute({
    required String actionType,
    required Map<String, dynamic> args,
    required String targetLabel,
    required String permissionNote,
  }) async {
    final app = context.read<AppStateProvider>();
    if (app.entitlements != null && !app.entitlements!.canUsePhoneControl) {
      setState(() {
        _lastFeedback =
            'Phone Control is disabled on the Free Plan or after subscription expiry. Normal AI Chat remains active.';
      });
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm Phone Action'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Action: $targetLabel', style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text(permissionNote, style: const TextStyle(fontSize: 13)),
            const SizedBox(height: 8),
            const Text(
              'Executed locally via Android Kotlin native bridge after server entitlement check.',
              style: TextStyle(fontSize: 12),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Confirm & Run')),
        ],
      ),
    );
    if (confirmed != true) return;

    final result = await app.executePhoneAction(
      actionType: actionType,
      args: args,
      targetLabel: targetLabel,
    );
    if (!mounted) return;
    setState(() {
      _lastFeedback = '${result.verified ? 'Verified' : 'Unverified/Failed'}: ${result.message}';
      if (actionType == 'setFlashlight' && result.success) {
        _flashlightOn = args['enabled'] == true;
      }
    });
  }

  Future<void> _handleNaturalCommand() async {
    final input = _cmdCtrl.text.trim();
    if (input.isEmpty) return;
    final parsed = PhoneControlService.parseCommandIntent(input);
    if (parsed == null) {
      setState(() {
        _lastFeedback =
            'Unsupported command. Try: "open camera", "open wifi settings", "flashlight on", or "dial 1234567890".';
      });
      return;
    }
    _cmdCtrl.clear();
    await _confirmAndExecute(
      actionType: parsed['actionType'] as String,
      args: Map<String, dynamic>.from(parsed['args'] as Map),
      targetLabel: parsed['targetLabel'] as String,
      permissionNote: parsed['permissionNote'] as String,
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final allowed = app.entitlements?.canUsePhoneControl ?? false;

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Row(
          children: [
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Android Phone Controller', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                  Text('Kotlin native • Permission-gated • Local execution only', style: TextStyle(fontSize: 12)),
                ],
              ),
            ),
            IconButton(
              tooltip: 'Refresh Device Status',
              onPressed: _loadStatus,
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (!allowed)
          Card(
            color: AppColors.warning.withValues(alpha: 0.14),
            child: const ListTile(
              leading: Icon(Icons.lock_rounded, color: AppColors.warning),
              title: Text('Phone Control Paused'),
              subtitle: Text(
                'Requires an active Pro, Premium, or Free Trial subscription. Backend enforces this restriction.',
              ),
            ),
          ),
        if (_deviceStatus != null) ...[
          const SizedBox(height: 10),
          Card(
            child: ListTile(
              leading: const Icon(Icons.phone_android_rounded, color: AppColors.cyan),
              title: Text(_deviceStatus!['deviceModel']?.toString() ?? 'Device Status'),
              subtitle: Text(
                _deviceStatus!['verified'] == true
                    ? 'Battery: ${_deviceStatus!['batteryPercent']}% • Android SDK ${_deviceStatus!['androidSdk']} • Flash: ${_deviceStatus!['hasFlashlight']}'
                    : (_deviceStatus!['message']?.toString() ?? 'Unavailable on non-Android platform'),
              ),
            ),
          ),
        ],
        const SizedBox(height: 14),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _cmdCtrl,
                onSubmitted: (_) => _handleNaturalCommand(),
                decoration: const InputDecoration(
                  hintText: 'e.g. open wifi settings, flashlight on',
                  prefixIcon: Icon(Icons.terminal_rounded),
                ),
              ),
            ),
            const SizedBox(width: 8),
            ElevatedButton(
              onPressed: _handleNaturalCommand,
              child: const Text('Plan'),
            ),
          ],
        ),
        if (_lastFeedback != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.backgroundSecondary,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.accent.withValues(alpha: 0.35)),
            ),
            child: Text(_lastFeedback!, style: const TextStyle(fontSize: 13)),
          ),
        ],
        const SizedBox(height: 18),
        const Text('Approved Quick Controls', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
        const SizedBox(height: 10),
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            _ControlChip(
              icon: _flashlightOn ? Icons.flashlight_on_rounded : Icons.flashlight_off_rounded,
              label: _flashlightOn ? 'Torch OFF' : 'Torch ON',
              onTap: () => _confirmAndExecute(
                actionType: 'setFlashlight',
                args: {'enabled': !_flashlightOn},
                targetLabel: _flashlightOn ? 'Flashlight OFF' : 'Flashlight ON',
                permissionNote: 'Uses Android Camera Torch API (no camera capture).',
              ),
            ),
            _ControlChip(
              icon: Icons.wifi_rounded,
              label: 'Wi-Fi Settings',
              onTap: () => _confirmAndExecute(
                actionType: 'openSettings',
                args: {'settingKey': 'wifi'},
                targetLabel: 'Wi-Fi Settings',
                permissionNote: 'Navigates to Android Wi-Fi settings screen.',
              ),
            ),
            _ControlChip(
              icon: Icons.bluetooth_rounded,
              label: 'Bluetooth',
              onTap: () => _confirmAndExecute(
                actionType: 'openSettings',
                args: {'settingKey': 'bluetooth'},
                targetLabel: 'Bluetooth Settings',
                permissionNote: 'Navigates to Android Bluetooth settings screen.',
              ),
            ),
            _ControlChip(
              icon: Icons.settings_rounded,
              label: 'Settings',
              onTap: () => _confirmAndExecute(
                actionType: 'openSettings',
                args: {'settingKey': 'main'},
                targetLabel: 'Android Settings',
                permissionNote: 'Opens main Android Settings screen.',
              ),
            ),
            _ControlChip(
              icon: Icons.camera_alt_outlined,
              label: 'Open Camera',
              onTap: () => _confirmAndExecute(
                actionType: 'openApp',
                args: {'target': 'camera'},
                targetLabel: 'Camera App',
                permissionNote: 'Launches device Camera app if installed.',
              ),
            ),
            _ControlChip(
              icon: Icons.calculate_outlined,
              label: 'Calculator',
              onTap: () => _confirmAndExecute(
                actionType: 'openApp',
                args: {'target': 'calculator'},
                targetLabel: 'Calculator App',
                permissionNote: 'Launches device Calculator app if installed.',
              ),
            ),
          ],
        ),
        const SizedBox(height: 22),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Execution History', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
            if (app.phoneHistory.isNotEmpty)
              TextButton(
                onPressed: app.clearPhoneHistory,
                child: const Text('Clear'),
              ),
          ],
        ),
        if (app.phoneHistory.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No device operations executed yet.'),
            ),
          )
        else
          ...app.phoneHistory.take(15).map(
                (entry) => Card(
                  child: ListTile(
                    leading: Icon(
                      entry.success && entry.verified
                          ? Icons.verified_rounded
                          : Icons.error_outline_rounded,
                      color: entry.success && entry.verified ? AppColors.success : AppColors.error,
                    ),
                    title: Text('${entry.actionType}: ${entry.target}'),
                    subtitle: Text('${entry.message}\n${entry.timestamp.toLocal().toString().split('.').first}'),
                    isThreeLine: true,
                  ),
                ),
              ),
      ],
    );
  }
}

class _ControlChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _ControlChip({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return ActionChip(
      avatar: Icon(icon, size: 18, color: AppColors.accent),
      label: Text(label),
      onPressed: onTap,
    );
  }
}
