import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/models/domain_models.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';

class FilesScreen extends StatefulWidget {
  const FilesScreen({super.key});

  @override
  State<FilesScreen> createState() => _FilesScreenState();
}

class _FilesScreenState extends State<FilesScreen> {
  bool _uploading = false;
  String? _statusError;

  Future<void> _pickAndUpload() async {
    setState(() {
      _uploading = true;
      _statusError = null;
    });
    try {
      final result = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'xlsx', 'json', 'png', 'jpg', 'jpeg', 'webp'],
      );
      if (result.isEmpty) {
        setState(() => _uploading = false);
        return;
      }
      final picked = result.first;
      final bytes = await picked.readAsBytes();
      if (!mounted) return;
      await context.read<AppStateProvider>().uploadFile(
            filename: picked.name,
            bytes: bytes,
            retentionDays: 7,
          );
    } catch (e) {
      if (!mounted) return;
      setState(() => _statusError = e.toString());
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _showAnalyzeDialog(UploadedFileItem file) async {
    final promptCtrl = TextEditingController(text: 'Summarize this document and extract key points.');
    String? analysisOutput;
    bool running = false;
    String? err;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.viewInsetsOf(ctx).bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(file.filename, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                const SizedBox(height: 4),
                Text(
                  '${file.fileExt.toUpperCase()} • ${(file.sizeBytes / 1024).toStringAsFixed(1)} KB • Auto-expires in ${file.retentionDays} days',
                  style: Theme.of(ctx).textTheme.bodySmall,
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: promptCtrl,
                  minLines: 2,
                  maxLines: 4,
                  decoration: const InputDecoration(labelText: 'Question or Analysis Instruction'),
                ),
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  onPressed: running
                      ? null
                      : () async {
                          setSheetState(() {
                            running = true;
                            err = null;
                          });
                          try {
                            final out = await context.read<AppStateProvider>().analyzeFile(
                                  fileId: file.id,
                                  prompt: promptCtrl.text.trim(),
                                );
                            setSheetState(() {
                              analysisOutput = out;
                              running = false;
                            });
                          } catch (e) {
                            setSheetState(() {
                              err = e.toString();
                              running = false;
                            });
                          }
                        },
                  icon: running
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.auto_awesome_rounded),
                  label: Text(running ? 'Analyzing...' : 'Run AI Analysis'),
                ),
                if (err != null) ...[
                  const SizedBox(height: 10),
                  Text(err!, style: const TextStyle(color: AppColors.error, fontSize: 12)),
                ],
                if (analysisOutput != null) ...[
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Theme.of(ctx).colorScheme.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppColors.accent.withValues(alpha: 0.3)),
                    ),
                    child: SelectableText(analysisOutput!),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    return RefreshIndicator(
      onRefresh: app.refreshFiles,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const NeonHeroBanner(
            imageAsset: 'assets/images/file_analysis.jpg',
            badge: 'Scoped Processing',
            title: 'Private File & Image Analysis',
            subtitle: 'Only the exact file you pick is processed. Admin sees zero filenames or contents.',
            height: 148,
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Document & Image Analysis', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                    Text('PDF, DOCX, PPTX, TXT, CSV, XLSX & Images', style: TextStyle(fontSize: 12)),
                  ],
                ),
              ),
              ElevatedButton.icon(
                onPressed: _uploading ? null : _pickAndUpload,
                icon: _uploading
                    ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.upload_file_rounded, size: 18),
                label: const Text('Upload'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.info.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
            ),
            child: const Row(
              children: [
                Icon(Icons.lock_outline_rounded, size: 16, color: AppColors.cyan),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Files are private to your account with 7-day default temporary retention and instant delete.',
                    style: TextStyle(fontSize: 12),
                  ),
                ),
              ],
            ),
          ),
          if (_statusError != null) ...[
            const SizedBox(height: 10),
            Text(_statusError!, style: const TextStyle(color: AppColors.error)),
          ],
          const SizedBox(height: 16),
          if (app.files.isEmpty)
            const NeonEmptyState(
              title: 'No files uploaded yet',
              message: 'Tap Upload to pick a single PDF, Office doc, or image securely.',
            )
          else
            ...app.files.map(
              (f) => Card(
                child: ListTile(
                  leading: Icon(
                    f.hasImagePreview ? Icons.image_outlined : Icons.description_outlined,
                    color: AppColors.accent,
                  ),
                  title: Text(f.filename, maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text('${f.fileExt.toUpperCase()} • ${(f.sizeBytes / 1024).toStringAsFixed(1)} KB • ${f.extractedCharCount} chars'),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        tooltip: 'Analyze with AI',
                        onPressed: () => _showAnalyzeDialog(f),
                        icon: const Icon(Icons.auto_awesome_rounded, color: AppColors.cyan),
                      ),
                      IconButton(
                        tooltip: 'Delete',
                        onPressed: () => app.deleteFile(f.id),
                        icon: const Icon(Icons.delete_outline_rounded, color: AppColors.error),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
