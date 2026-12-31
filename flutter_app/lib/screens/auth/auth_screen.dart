import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/config/app_config.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Luxury Obsidian Atelier Authentication Screen with 1-tap server presets.
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _isRegister = false;
  bool _isRecover = false;
  bool _obscurePassword = true;
  String? _error;
  String? _infoNotice;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _error = null;
      _infoNotice = null;
    });
    final app = context.read<AppStateProvider>();
    try {
      if (_isRecover) {
        await app.apiClient.post('/auth/forgot-password', {'email': _emailCtrl.text.trim()});
        if (!mounted) return;
        setState(() {
          _infoNotice = 'If an account exists for that email, a recovery link has been dispatched.';
          _isRecover = false;
        });
      } else if (_isRegister) {
        await app.register(_emailCtrl.text, _passwordCtrl.text, _nameCtrl.text);
      } else {
        await app.login(_emailCtrl.text, _passwordCtrl.text);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _showServerConfigDialog() async {
    await showDialog<void>(
      context: context,
      builder: (_) => const _ServerConfigDialog(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final theme = Theme.of(context);

    return Scaffold(
      body: LuxuryAuroraBackdrop(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(22),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 430),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 36,
                              height: 36,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: AppColors.brandGradient,
                                border: Border.all(color: AppColors.champagne.withValues(alpha: 0.5)),
                              ),
                              child: const Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 18),
                            ),
                            const SizedBox(width: 10),
                            Text(
                              'AI CONTROLLER',
                              style: theme.textTheme.labelLarge?.copyWith(
                                letterSpacing: 2.2,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                        IconButton(
                          tooltip: 'Server Connection',
                          onPressed: _showServerConfigDialog,
                          icon: const Icon(Icons.settings_ethernet_rounded, color: AppColors.champagne),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Container(
                          width: 7,
                          height: 7,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: app.backendOnline ? AppColors.success : AppColors.warning,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            app.backendOnline
                                ? 'Connected to ${app.apiBaseUrl}'
                                : 'Offline — tap ethernet icon to configure server URL',
                            style: theme.textTheme.bodySmall,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    const NeonHeroBanner(
                      imageAsset: 'assets/images/luxury_home_hero.jpg',
                      badge: 'Private Access',
                      title: 'Welcome to AI Controller',
                      subtitle: 'Encrypted provider routing & strict personal privacy.',
                      height: 152,
                    ),
                    const SizedBox(height: 20),
                    LuxuryGlassCard(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          SegmentedButton<bool>(
                            segments: const [
                              ButtonSegment(value: false, label: Text('Sign In')),
                              ButtonSegment(value: true, label: Text('Create Account')),
                            ],
                            selected: {_isRegister},
                            onSelectionChanged: (sel) => setState(() {
                              _isRegister = sel.first;
                              _isRecover = false;
                              _error = null;
                            }),
                          ),
                          const SizedBox(height: 18),
                          Form(
                            key: _formKey,
                            child: Column(
                              children: [
                                if (_isRegister) ...[
                                  TextFormField(
                                    controller: _nameCtrl,
                                    decoration: const InputDecoration(
                                      labelText: 'Full Name',
                                      prefixIcon: Icon(Icons.person_outline_rounded),
                                    ),
                                    validator: (v) =>
                                        (v == null || v.trim().isEmpty) ? 'Enter your name' : null,
                                  ),
                                  const SizedBox(height: 14),
                                ],
                                TextFormField(
                                  controller: _emailCtrl,
                                  keyboardType: TextInputType.emailAddress,
                                  decoration: const InputDecoration(
                                    labelText: 'Email Address',
                                    prefixIcon: Icon(Icons.email_outlined),
                                  ),
                                  validator: (v) =>
                                      (v == null || !v.contains('@')) ? 'Enter a valid email' : null,
                                ),
                                if (!_isRecover) ...[
                                  const SizedBox(height: 14),
                                  TextFormField(
                                    controller: _passwordCtrl,
                                    obscureText: _obscurePassword,
                                    decoration: InputDecoration(
                                      labelText: 'Password',
                                      prefixIcon: const Icon(Icons.lock_outline_rounded),
                                      suffixIcon: IconButton(
                                        onPressed: () =>
                                            setState(() => _obscurePassword = !_obscurePassword),
                                        icon: Icon(_obscurePassword
                                            ? Icons.visibility_outlined
                                            : Icons.visibility_off_outlined),
                                      ),
                                    ),
                                    validator: (v) => (v == null || v.length < 8)
                                        ? 'Password must be at least 8 characters'
                                        : null,
                                  ),
                                ],
                              ],
                            ),
                          ),
                          if (_infoNotice != null) ...[
                            const SizedBox(height: 14),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: AppColors.success.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: AppColors.success.withValues(alpha: 0.45)),
                              ),
                              child: Text(_infoNotice!,
                                  style: const TextStyle(color: AppColors.success, fontSize: 13)),
                            ),
                          ],
                          if (_error != null) ...[
                            const SizedBox(height: 14),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: AppColors.error.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: AppColors.error.withValues(alpha: 0.45)),
                              ),
                              child: Text(_error!,
                                  style: const TextStyle(color: AppColors.error, fontSize: 13)),
                            ),
                          ],
                          const SizedBox(height: 20),
                          LuxuryGradientButton(
                            label: _isRecover
                                ? 'Send Recovery Link'
                                : (_isRegister ? 'Create Account' : 'Sign In'),
                            gold: !_isRecover && !_isRegister,
                            loading: app.isBusy,
                            onPressed: app.isBusy ? null : _submit,
                          ),
                          const SizedBox(height: 8),
                          TextButton(
                            onPressed: () => setState(() {
                              _isRecover = !_isRecover;
                              _isRegister = false;
                              _error = null;
                              _infoNotice = null;
                            }),
                            style: TextButton.styleFrom(foregroundColor: AppColors.champagne),
                            child: Text(_isRecover ? 'Back to Sign In' : 'Forgot Password?'),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _ServerConfigDialog extends StatefulWidget {
  const _ServerConfigDialog();

  @override
  State<_ServerConfigDialog> createState() => _ServerConfigDialogState();
}

class _ServerConfigDialogState extends State<_ServerConfigDialog> {
  late final TextEditingController _apiCtrl;
  late final TextEditingController _sbUrlCtrl;
  late final TextEditingController _sbAnonCtrl;

  @override
  void initState() {
    super.initState();
    final app = context.read<AppStateProvider>();
    _apiCtrl = TextEditingController(text: app.apiBaseUrl);
    _sbUrlCtrl = TextEditingController(text: app.supabaseUrl);
    _sbAnonCtrl = TextEditingController(text: app.supabaseAnonKey);
  }

  @override
  void dispose() {
    _apiCtrl.dispose();
    _sbUrlCtrl.dispose();
    _sbAnonCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppStateProvider>();
    return AlertDialog(
      title: const Text('Server Connection', style: TextStyle(fontWeight: FontWeight.w800)),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: _apiCtrl,
              decoration: const InputDecoration(
                labelText: 'FastAPI Base URL',
                hintText: 'http://127.0.0.1:8000/api/v1',
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                ActionChip(
                  label: const Text('USB / PC'),
                  onPressed: () => _apiCtrl.text = AppConfig.localhostApiBaseUrl,
                ),
                ActionChip(
                  label: const Text('Emulator'),
                  onPressed: () => _apiCtrl.text = AppConfig.emulatorApiBaseUrl,
                ),
                ActionChip(
                  label: const Text('Wi-Fi Phone'),
                  onPressed: () => _apiCtrl.text = AppConfig.lanApiBaseUrl,
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _sbUrlCtrl,
              decoration: const InputDecoration(
                labelText: 'Supabase Project URL',
                hintText: 'https://your-project.supabase.co',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _sbAnonCtrl,
              decoration: const InputDecoration(
                labelText: 'Supabase Public Anon Key',
                helperText: 'Public key only. Never paste service_role or AI provider keys.',
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        ElevatedButton(
          onPressed: () async {
            await app.saveServerConfig(
              newApiBaseUrl: _apiCtrl.text,
              newSupabaseUrl: _sbUrlCtrl.text,
              newSupabaseAnonKey: _sbAnonCtrl.text,
            );
            if (context.mounted) Navigator.pop(context);
          },
          child: const Text('Save'),
        ),
      ],
    );
  }
}
