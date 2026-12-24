import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/glass_container.dart';

class FilesScreen extends StatelessWidget {
  const FilesScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('File Center', style: TextStyle(fontWeight: FontWeight.w800))),
    body: ListView(padding: const EdgeInsets.all(18), children: [
      Container(
        padding: const EdgeInsets.all(22),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(24),
          gradient: const LinearGradient(colors: [Color(0xFF34206F), Color(0xFF143C5A)]),
        ),
        child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(Icons.folder_special_rounded, size: 34),
          SizedBox(height: 14),
          Text('Understand your files with AI', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
          SizedBox(height: 8),
          Text('Upload documents and ask questions about their content.',
            style: TextStyle(color: Color(0xFFDCD5FF), height: 1.4)),
        ]),
      ),
      const SizedBox(height: 18),
      const _FileType(icon: Icons.picture_as_pdf_rounded, title: 'PDF documents', detail: 'Extract text and ask questions'),
      const _FileType(icon: Icons.description_rounded, title: 'Word & text files', detail: 'Summaries and document insights'),
      const _FileType(icon: Icons.image_rounded, title: 'Images', detail: 'Image understanding where supported by the selected model'),
      const _FileType(icon: Icons.slideshow_rounded, title: 'Presentations', detail: 'Presentation content analysis'),
      const SizedBox(height: 12),
      GlassContainer(child: const Row(children: [
        Icon(Icons.info_outline, color: AppColors.accent),
        SizedBox(width: 10),
        Expanded(child: Text('The backend upload and analysis endpoints are available. File-picker and multipart upload UI will be connected in the next implementation pass.',
          style: TextStyle(color: AppColors.textSecondary, height: 1.4))),
      ])),
    ]),
  );
}

class _FileType extends StatelessWidget {
  const _FileType({required this.icon, required this.title, required this.detail});
  final IconData icon; final String title, detail;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: GlassContainer(
      child: Row(children: [
        Icon(icon, size: 26, color: AppColors.accent),
        const SizedBox(width: 13),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(detail, style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
        ])),
      ]),
    ),
  );
}
