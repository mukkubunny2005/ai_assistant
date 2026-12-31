import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';
import '../agents/agents_hub_screen.dart';
import '../chat/chat_screen.dart';
import '../home/home_screen.dart';
import '../profile/profile_hub_screen.dart';
import '../tools/tools_hub_screen.dart';

/// Main Shell with Floating Frosted-Glass Pill Dock across 5 Blueprint Tabs.
class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _index = 0;

  void _navigateToTab(int tabIndex) {
    setState(() => _index = tabIndex);
  }

  @override
  Widget build(BuildContext context) {
    final entitlements = context.watch<AppStateProvider>().entitlements;
    final screens = [
      HomeScreen(onOpenTab: _navigateToTab),
      const ChatScreen(),
      const ToolsHubScreen(),
      const AgentsHubScreen(),
      const ProfileHubScreen(),
    ];

    return Scaffold(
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
                  padding: const EdgeInsets.only(bottom: 78),
                  child: IndexedStack(index: _index, children: screens),
                ),
              ),
            ],
          ),
        ),
      ),
      bottomNavigationBar: LuxuryFloatingDock(
        currentIndex: _index,
        onSelect: _navigateToTab,
      ),
    );
  }
}
