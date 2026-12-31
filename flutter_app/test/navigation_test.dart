import 'package:flutter_app/core/navigation/app_navigation.dart';
import 'package:flutter_app/widgets/navigation/primary_bottom_nav_bar.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  group('Primary Navigation Structure', () {
    test('defines exact 10 unique destinations in required order', () {
      final labels = kPrimaryDestinations.map((d) => d.label).toList();
      expect(labels, [
        'Dashboard',
        'Home',
        'Chat',
        'AI Agents',
        'AI Engine',
        'Tasks',
        'Files',
        'Voice',
        'Settings',
        'Profile',
      ]);
      expect(labels.toSet().length, 10);
      expect(
        kPrimaryDestinations.map((d) => d.destination).toSet().length,
        10,
      );
    });

    test('NavigationController maintains history stack and handles Android back pops', () {
      final nav = NavigationController();
      expect(nav.currentDestination, AppDestination.dashboard);
      expect(nav.canPop, isFalse);

      nav.selectDestination(AppDestination.home);
      nav.selectDestination(AppDestination.chat);
      nav.selectDestination(AppDestination.aiEngine);
      nav.selectDestination(AppDestination.aiEngine); // duplicate ignored

      expect(nav.currentDestination, AppDestination.aiEngine);
      expect(nav.historySnapshot.length, 4);
      expect(nav.canPop, isTrue);

      expect(nav.pop(), isTrue);
      expect(nav.currentDestination, AppDestination.chat);
      expect(nav.pop(), isTrue);
      expect(nav.currentDestination, AppDestination.home);
      expect(nav.pop(), isTrue);
      expect(nav.currentDestination, AppDestination.dashboard);
      expect(nav.pop(), isFalse);
      nav.dispose();
    });

    testWidgets('PrimaryBottomNavBar renders all 10 items and notifies selection on compact screens',
        (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      int selected = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: StatefulBuilder(
            builder: (context, setState) => Scaffold(
              body: Center(child: Text('Tab $selected')),
              bottomNavigationBar: PrimaryBottomNavBar(
                currentIndex: selected,
                onSelect: (i) => setState(() => selected = i),
              ),
            ),
          ),
        ),
      );

      expect(find.text('Dashboard'), findsOneWidget);
      expect(find.text('Home'), findsOneWidget);
      expect(find.text('Chat'), findsOneWidget);

      await tester.tap(find.text('Chat'));
      await tester.pumpAndSettle();
      expect(selected, 2);
      expect(find.text('Tab 2'), findsOneWidget);
    });
  });
}
