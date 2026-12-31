import 'package:material_ui/material_ui.dart';

/// Obsidian Atelier — Premium Luxury Palette (Obsidian + Liquid Amethyst + Champagne Gold).
class AppColors {
  AppColors._();

  // Dark Luxury Surfaces
  static const background = Color(0xFF06040D);
  static const backgroundSecondary = Color(0xFF0F0B1D);
  static const surfaceElevated = Color(0xFF17112B);
  static const surfaceCard = Color(0xFF120E24);

  // Jewel & Metallic Accents
  static const primary = Color(0xFF9D4EDD);
  static const secondary = Color(0xFF6A1B9A);
  static const accent = Color(0xFFC8B6FF);
  static const champagne = Color(0xFFE5C787);
  static const champagneDeep = Color(0xFFB0893D);
  static const cyan = Color(0xFF5CE1E6);

  // Specular Glass Tokens
  static const glass = Color(0x19FFFFFF);
  static const glassStrong = Color(0x261B1433);
  static const glassBorder = Color(0x33C8B6FF);
  static const goldBorder = Color(0x47E5C787);

  // Dark Typography
  static const textPrimary = Color(0xFFF8F6FF);
  static const textSecondary = Color(0xFFD1C6EC);
  static const textMuted = Color(0xFF9687B8);

  // Light Alabaster Luxury Palette
  static const lightBackground = Color(0xFFFAF8FF);
  static const lightSurface = Color(0xFFFFFFFF);
  static const lightSurfaceElevated = Color(0xFFF2EDFC);
  static const lightTextPrimary = Color(0xFF130B26);
  static const lightTextSecondary = Color(0xFF4F3E72);
  static const lightBorder = Color(0xFFE2D8F5);

  // Semantic Status Colors
  static const success = Color(0xFF34D399);
  static const warning = Color(0xFFFBBF24);
  static const error = Color(0xFFFB7185);
  static const info = Color(0xFF38BDF8);

  // Signature Gradients
  static const LinearGradient brandGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFB56CFF), Color(0xFF7B2CBF), Color(0xFF4C1D95)],
  );

  static const LinearGradient goldGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFF6E2B3), Color(0xFFD8B065), Color(0xFFA97C2E)],
  );

  static const LinearGradient heroScrim = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [Color(0x2E06040D), Color(0x9E06040D), Color(0xF506040D)],
  );
}
