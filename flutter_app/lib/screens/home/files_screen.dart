import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/glass_container.dart';
import '../../data/assistant_repository.dart';

class FilesScreen extends StatefulWidget {
  const FilesScreen({super.key});

  @override
  State<FilesScreen> createState() => _FilesScreenState();
}

class _FilesScreenState extends State<FilesScreen> {
  final _repository = AssistantRepository();
  List<dynamic> _files = [];
  bool _loading = false;
  bool _uploading = false;
  String? _error;
  String? _notice;

  @override
  void initState() {
    super.initState();
    _loadFiles();
  }

  Future<void> _loadFiles() async {
    setState(() { _loading = true; _error = null; });
    try {
      final files = await _repository.files();
      if (mounted) setState(() => _files = files);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickAndUpload() async {
    if (_uploading) return;
    try {
      final file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: [
          'pdf', 'txt', 'md', 'doc', 'docx', 'ppt', 'pptx',
          'png', 'jpg', 'jpeg', 'webp',
        ],
      );
      if (file == null) return;

      final length = file.lengthSync() ?? await file.length();
      if (length == null || length == 0) {
        setState(() => _error = 'The selected file is empty or cannot be read.');
        return;
      }
      if (length > 20 * 1024 * 1024) {
        setState(() => _error = 'This file is larger than the 20 MB upload limit.');
        return;
      }

      setState(() { _uploading = true; _error = null; _notice = null; });
      final bytes = await file.readAsBytes();
      await _repository.uploadFile(
        filename: file.name,
        bytes: bytes,
        mimeType: _mimeType(file.extension),
      );
      if (mounted) {
        setState(() => _notice = '${file.name} uploaded securely.');
        await _loadFiles();
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (e) {
      if (mounted) setState(() => _error = 'Could not select or upload this file: $e');
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  String _mimeType(String? extension) {
    switch ((extension ?? '').toLowerCase()) {
      case 'pdf': return 'application/pdf';
      case 'png': return 'image/png';
      case 'jpg':
      case 'jpeg': return 'image/jpeg';
      case 'webp': return 'image/webp';
      case 'doc': return 'application/msword';
      case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      case 'ppt': return 'application/vnd.ms-powerpoint';
      case 'pptx': return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      case 'md': return 'text/markdown';
      default: return 'text/plain';
    }
  }

  Future<void> _analyze(Map file) async {
    final promptController = TextEditingController(text: 'Summarize this file and explain its key points.');
    final prompt = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Analyze file'),
        content: TextField(
          controller: promptController,
          minLines: 2,
          maxLines: 5,
          decoration: const InputDecoration(
            hintText: 'What would you like to know about this file?',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(dialogContext, promptController.text.trim()),
            child: const Text('Analyze')),
        ],
      ),
    );
    promptController.dispose();
    if (prompt == null || prompt.isEmpty) return;

    setState(() { _loading = true; _error = null; _notice = null; });
    try {
      final result = await _repository.analyzeFile(
        fileId: file['id'].toString(),
        prompt: prompt,
      );
      if (!mounted) return;
      final response = result['response']?.toString() ?? 'No analysis response was returned.';
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: Text(file['filename']?.toString() ?? 'File analysis'),
          content: SingleChildScrollView(child: SelectableText(response)),
          actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Close'))],
        ),
      );
      if (mounted) setState(() => _notice = 'Analysis completed.');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _delete(Map file) async {
    final id = file['id']?.toString();
    if (id == null) return;
    try {
      await _repository.deleteFile(id);
      if (mounted) {
        setState(() => _notice = 'File deleted.');
        await _loadFiles();
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('File Center', style: TextStyle(fontWeight: FontWeight.w800)),
      actions: [IconButton(onPressed: _loadFiles, icon: const Icon(Icons.refresh_rounded))],
    ),
    body: RefreshIndicator(
      onRefresh: _loadFiles,
      child: ListView(
        padding: const EdgeInsets.all(18),
        children: [
          Container(
            padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(24),
              gradient: const LinearGradient(colors: [Color(0xFF34206F), Color(0xFF143C5A)]),
            ),
            child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.folder_special_rounded, size: 34),
              SizedBox(height: 14),
              Text('Understand your files with AI',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
              SizedBox(height: 8),
              Text('Upload documents and ask questions about their content.',
                style: TextStyle(color: Color(0xFFDCD5FF), height: 1.4)),
            ]),
          ),
          const SizedBox(height: 16),
          SizedBox(
            height: 52,
            child: FilledButton.icon(
              onPressed: _uploading ? null : _pickAndUpload,
              icon: _uploading
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.cloud_upload_outlined),
              label: Text(_uploading ? 'Uploading…' : 'Choose and upload a file'),
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primary,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
              ),
            ),
          ),
          const SizedBox(height: 8),
          const Text('PDF, Word, PowerPoint, text and image files • Maximum 20 MB',
            style: TextStyle(color: AppColors.textSecondary, fontSize: 11)),
          if (_notice != null) ...[
            const SizedBox(height: 12),
            Text(_notice!, style: const TextStyle(color: AppColors.accent)),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: const TextStyle(color: Color(0xFFFF9AA8))),
          ],
          const SizedBox(height: 24),
          const Text('Your files', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          if (_loading) const Center(child: Padding(
            padding: EdgeInsets.all(18), child: CircularProgressIndicator(),
          )),
          if (!_loading && _files.isEmpty)
            GlassContainer(child: const Text(
              'No uploaded files yet. Choose a document or image to begin.',
              style: TextStyle(color: AppColors.textSecondary),
            )),
          ..._files.map((item) {
            final file = item is Map ? item : const {};
            final filename = file['filename']?.toString() ?? 'Uploaded file';
            final size = file['size_bytes'] is num
                ? '${((file['size_bytes'] as num) / (1024 * 1024)).toStringAsFixed(2)} MB'
                : 'File';
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: GlassContainer(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    const Icon(Icons.description_outlined, color: AppColors.accent, size: 25),
                    const SizedBox(width: 11),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(filename, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text(size, style: const TextStyle(color: AppColors.textSecondary, fontSize: 11)),
                    ])),
                    IconButton(
                      tooltip: 'Delete file',
                      onPressed: () => _delete(file),
                      icon: const Icon(Icons.delete_outline, color: Color(0xFFFF9AA8)),
                    ),
                  ]),
                  if ((file['summary_preview']?.toString() ?? '').isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(file['summary_preview'].toString(), maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
                  ],
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: _loading ? null : () => _analyze(file),
                      icon: const Icon(Icons.auto_awesome, size: 17),
                      label: const Text('Ask AI about this file'),
                    ),
                  ),
                ]),
              ),
            );
          }),
        ],
      ),
    ),
  );
}
