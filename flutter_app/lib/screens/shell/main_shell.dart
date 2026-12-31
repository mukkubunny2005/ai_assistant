import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/navigation/app_navigation.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';
import '../../widgets/navigation/primary_bottom_nav_bar.dart';
import '../agents/agents_hub_screen.dart';
import '../automation/automation_screen.dart';
import '../chat/chat_screen.dart';
import '../dashboard/dashboard_screen.dart';
import '../engine/ai_engine_screen.dart';
import '../files/files_screen.dart';
import '../home/home_screen.dart';
import '../profile/profile_hub_screen.dart';
import '../settings/settings_screen.dart';
import '../voice/voice_assistant_screen.dart';

/// Primary Navigation Shell — 10 ordered destinations, preserved IndexedStack state,
/// smooth animated transitions, Android back-button history, and NO Navigation Drawer.
class MainShell extends StatefulWidget {
  final int initialIndex;

  const MainShell({super.key, this.initialIndex = 0});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> with SingleTickerProviderStateMixin {
  late final NavigationController _nav;
  late final AnimationController _transitionCtrl;
  late final Animation<double> _fadeAnim;
  late final Animation<Offset> _slideAnim;
  late final List<Widget> _destinations;

  @override
  void initState() {
    super.initState();
    _nav = NavigationController()..reset(initialIndex: widget.initialIndex);
    _nav.addListener(_onDestinationChanged);

    _transitionCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 240),
      value: 1.0,
    );
    _fadeAnim = CurvedAnimation(
      parent: _transitionCtrl,
      curve: Curves.easeOutCubic,
    );
    _slideAnim = Tween<Offset>(
      begin: const Offset(0, 0.025),
      end: Offset.zero,
    ).animate(CurvedAnimation(
      parent: _transitionCtrl,
      curve: Curves.easeOutCubic,
    ));

    // Exact 10 primary screens matching kPrimaryDestinations order — built once so state is preserved.
    _destinations = [
      DashboardScreen(onNavigate: _nav.selectDestination),
      HomeScreen(onOpenTab: _handleHomeLegacyTab),
      const ChatScreen(),
      const AgentsHubScreen(),
      const AiEngineScreen(),
      const AutomationScreen(),
      const FilesScreen(),
      const VoiceAssistantScreen(),
      const SettingsScreen(),
      const ProfileHubScreen(),
    ];
  }

  /// Preserves HomeScreen's existing tab callbacks without altering HomeScreen itself.
  void _handleHomeLegacyTab(int legacyIndex) {
    switch (legacyIndex) {
      case 0:
        _nav.selectDestination(AppDestination.home);
      case 1:
        _nav.selectDestination(AppDestination.chat);
      case 2:
        _nav.selectDestination(AppDestination.files);
      case 3:
        _nav.selectDestination(AppDestination.aiAgents);
      case 4:
        _nav.selectDestination(AppDestination.profile);
      default:
        break;
    }
  }

  void _onDestinationChanged() {
    if (!mounted) return;
    _transitionCtrl
      ..value = 0.0
      ..forward();
    setState(() {});
  }

  @override
  void dispose() {
    _nav.removeListener(_onDestinationChanged);
    _nav.dispose();
    _transitionCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final entitlements = context.watch<AppStateProvider>().entitlements;

    return PopScope(
      canPop: !_nav.canPop,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) {
          _nav.pop();
        }
      },
      child: Scaffold(
        extendBody: true,
        body: LuxuryAuroraBackdrop(
          child: SafeArea(
            bottom: false,
            child: Column(
              children: [
                if (entitlements != null && entitlements.isDowngradedToFree)
                  Container(
                    margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                    decoration: BoxDecoration(
                      color: AppColors.warning.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppColors.warning.withValues(alpha: 0.35)),
                    ),
                    child: const Row(
                      children: [
                        Icon(Icons.workspace_premium_outlined, size: 16, color: AppColors.warning),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Free Plan active — AI Chat continues; Agents are paused.',
                            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 84),
                    child: FadeTransition(
                      opacity: _fadeAnim,
                      child: SlideTransition(
                        position: _slideAnim,
                        child: IndexedStack(
                          index: _nav.currentIndex,
                          children: _destinations,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        bottomNavigationBar: PrimaryBottomNavBar(
          currentIndex: _nav.currentIndex,
          onSelect: _nav.selectIndex,
        ),
      ),
    );
  }
}
