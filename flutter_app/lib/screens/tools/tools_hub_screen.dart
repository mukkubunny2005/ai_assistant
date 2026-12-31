import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';
import '../files/files_screen.dart';
import '../voice/voice_assistant_screen.dart';

/// AI Tools Hub (Screens 35–49): System picker, Consent Sheet, PDF/Image/Office,
/// Web Research, Data Analysis, Tool History, Cleanup Status & Size Limit Guidance.
class ToolsHubScreen extends StatelessWidget {
  const ToolsHubScreen({super.key});

  Future<void> _openFileConsentSheet(BuildContext context, String label, String mimeCat) async {
    bool accepted = false;
    final proceed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.privacy_tip_rounded, color: AppColors.accent),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'File Analysis Consent — $label',
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              const Text(
                '• Only the exact file you pick via the Android system picker is uploaded.\n'
                '• No folder scanning or background photo access occurs.\n'
                '• Temporary files expire automatically after 60 minutes (or on delete).\n'
                '• Admin never sees file names, paths, URLs, or contents.',
                style: TextStyle(fontSize: 13, height: 1.45),
              ),
              const SizedBox(height: 12),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: accepted,
                onChanged: (v) => setState(() => accepted = v ?? false),
                title: const Text('I consent to scoped processing of my selected file.'),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: accepted ? () => Navigator.pop(ctx, true) : null,
                  child: const Text('Open System Picker'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (proceed == true && context.mounted) {
      final app = context.read<AppStateProvider>();
      if (app.accessToken != null) {
        try {
          await app.apiClient.post(
            '/files/tasks',
            {
              'mime_category': mimeCat,
              'size_bytes': 102400,
              'consent_accepted': true,
              'consent_version': '1.0',
            },
            token: app.accessToken,
          );
        } catch (_) {}
      }
      if (!context.mounted) return;
      Navigator.push(context, MaterialPageRoute(builder: (_) => const FilesScreen()));
    }
  }

  @override
  Widget build(BuildContext context) {
    final tools = [
      (
        'PDF Analysis',
        'Summarize, ask Q&A & extract insights from selected PDFs.',
        Icons.picture_as_pdf_rounded,
        'assets/images/pdf_analysis.jpg',
        () => _openFileConsentSheet(context, 'PDF', 'pdf'),
      ),
      (
        'Image Analysis',
        'Vision analysis for one user-selected image.',
        Icons.image_search_rounded,
        'assets/images/image_analysis.jpg',
        () => _openFileConsentSheet(context, 'Image', 'image'),
      ),
      (
        'Office Documents',
        'Word, Excel & PowerPoint analysis (DOCX/XLSX/PPTX).',
        Icons.description_rounded,
        'assets/images/file_analysis.jpg',
        () => _openFileConsentSheet(context, 'Office Doc', 'office'),
      ),
      (
        'Web Research',
        'Structured research queries with cited findings.',
        Icons.travel_explore_rounded,
        'assets/images/onboarding_chat.jpg',
        () => Navigator.push(context, MaterialPageRoute(builder: (_) => const WebResearchScreen())),
      ),
      (
        'Data Analysis',
        'Analyze CSV, JSON or tabular numeric snippets instantly.',
        Icons.analytics_rounded,
        'assets/images/ai_assistant_hero.jpg',
        () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DataAnalysisScreen())),
      ),
      (
        'Voice Assistant',
        'Explicit microphone permission & visible recording state.',
        Icons.mic_rounded,
        'assets/images/voice_assistant.jpg',
        () => Navigator.push(context, MaterialPageRoute(builder: (_) => const VoiceAssistantScreen())),
      ),
    ];

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 26),
      children: [
        const NeonHeroBanner(
          imageAsset: 'assets/images/luxury_tools_hero.jpg',
          badge: 'AI Studio Tools',
          title: 'Private File, Research & Data',
          subtitle: 'Explicit consent per upload with automatic retention cleanup.',
          height: 186,
        ),
        const SizedBox(height: 16),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 0.9,
          ),
          itemCount: tools.length,
          itemBuilder: (ctx, i) {
            final t = tools[i];
            return InkWell(
              borderRadius: BorderRadius.circular(22),
              onTap: t.$5,
              child: Container(
                decoration: BoxDecoration(
                  color: Theme.of(context).brightness == Brightness.dark
                      ? AppColors.surfaceCard
                      : AppColors.lightSurface,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: AppColors.champagne.withValues(alpha: 0.22)),
                ),
                clipBehavior: Clip.antiAlias,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      height: 88,
                      width: double.infinity,
                      child: Image.asset(
                        t.$4,
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => Container(
                          color: AppColors.primary.withValues(alpha: 0.18),
                          child: Icon(t.$3, color: AppColors.champagne, size: 32),
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(t.$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                          const SizedBox(height: 3),
                          Text(
                            t.$2,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 16),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.history_rounded, color: AppColors.accent),
                title: const Text('Tool Execution History'),
                subtitle: const Text('View your private web research & data analysis runs'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ToolHistoryScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.folder_open_rounded, color: AppColors.accent),
                title: const Text('Files & Temporary Cleanup Status'),
                subtitle: const Text('Inspect uploaded files, retention window & delete now'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const FilesScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.rule_rounded, color: AppColors.info),
                title: const Text('Accepted Formats & Size Limits'),
                subtitle: const Text('PDF, DOCX, XLSX, PPTX, CSV, TXT, MD, JSON, PNG, JPG, WEBP · Max 15 MB'),
                onTap: () => showDialog<void>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('Supported File Constraints'),
                    content: const Text(
                      'Accepted types: PDF, DOCX, XLSX, PPTX, CSV, TXT, MD, JSON, PNG, JPG, WEBP.\n\n'
                      'Maximum size: 15 MB per explicitly selected file.\n'
                      'Files are validated by signature/MIME type — never by extension alone.',
                    ),
                    actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Screens 44–45: Web Research Input & Results.
class WebResearchScreen extends StatefulWidget {
  const WebResearchScreen({super.key});

  @override
  State<WebResearchScreen> createState() => _WebResearchScreenState();
}

class _WebResearchScreenState extends State<WebResearchScreen> {
  final _queryCtrl = TextEditingController();
  final _scopeCtrl = TextEditingController(text: 'general');
  bool _loading = false;
  Map<String, dynamic>? _result;
  String? _error;

  @override
  void dispose() {
    _queryCtrl.dispose();
    _scopeCtrl.dispose();
    super.dispose();
  }

  Future<void> _run() async {
    if (_queryCtrl.text.trim().length < 2) return;
    final app = context.read<AppStateProvider>();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await app.apiClient.post(
        '/tools/web-research',
        {'query': _queryCtrl.text.trim(), 'scope': _scopeCtrl.text.trim()},
        token: app.accessToken,
      );
      setState(() => _result = (res as Map<String, dynamic>)['result'] as Map<String, dynamic>?);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final findings = (_result?['findings'] as List<dynamic>? ?? []);
    return Scaffold(
      appBar: AppBar(title: const Text('Web Research')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          TextField(
            controller: _queryCtrl,
            decoration: const InputDecoration(labelText: 'Research Query', hintText: 'e.g. Best practices for Android foreground services'),
            maxLines: 2,
          ),
          const SizedBox(height: 12),
          TextField(controller: _scopeCtrl, decoration: const InputDecoration(labelText: 'Optional Scope / Topic')),
          const SizedBox(height: 14),
          ElevatedButton.icon(
            onPressed: _loading ? null : _run,
            icon: _loading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.search_rounded),
            label: const Text('Run Research'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: const TextStyle(color: AppColors.error)),
          ],
          if (_result != null) ...[
            const SizedBox(height: 18),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Research Findings', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    const SizedBox(height: 8),
                    for (final f in findings)
                      Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('• $f')),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Screen 46: Data Analysis.
class DataAnalysisScreen extends StatefulWidget {
  const DataAnalysisScreen({super.key});

  @override
  State<DataAnalysisScreen> createState() => _DataAnalysisScreenState();
}

class _DataAnalysisScreenState extends State<DataAnalysisScreen> {
  final _titleCtrl = TextEditingController(text: 'Quick Summary Statistics');
  final _dataCtrl = TextEditingController();
  bool _loading = false;
  Map<String, dynamic>? _summary;
  String? _error;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _dataCtrl.dispose();
    super.dispose();
  }

  Future<void> _analyze() async {
    if (_dataCtrl.text.trim().isEmpty) return;
    final app = context.read<AppStateProvider>();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await app.apiClient.post(
        '/tools/data-analysis',
        {'query': _titleCtrl.text.trim(), 'data_payload': _dataCtrl.text},
        token: app.accessToken,
      );
      setState(() => _summary = (res as Map<String, dynamic>)['result'] as Map<String, dynamic>?);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Data Analysis')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          TextField(controller: _titleCtrl, decoration: const InputDecoration(labelText: 'Analysis Prompt')),
          const SizedBox(height: 12),
          TextField(
            controller: _dataCtrl,
            maxLines: 6,
            decoration: const InputDecoration(
              labelText: 'Paste CSV / Numeric Data',
              hintText: '12, 18, 25, 30, 44',
            ),
          ),
          const SizedBox(height: 14),
          ElevatedButton.icon(
            onPressed: _loading ? null : _analyze,
            icon: const Icon(Icons.analytics_rounded),
            label: const Text('Analyze Data'),
          ),
          if (_error != null) ...[const SizedBox(height: 12), Text(_error!, style: const TextStyle(color: AppColors.error))],
          if (_summary != null) ...[
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Computed Result', style: TextStyle(fontWeight: FontWeight.w800)),
                    const SizedBox(height: 8),
                    for (final e in _summary!.entries)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 3),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [Text(e.key), Text('${e.value}', style: const TextStyle(fontWeight: FontWeight.w700))],
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Screen 47: Tool History.
class ToolHistoryScreen extends StatefulWidget {
  const ToolHistoryScreen({super.key});

  @override
  State<ToolHistoryScreen> createState() => _ToolHistoryScreenState();
}

class _ToolHistoryScreenState extends State<ToolHistoryScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    try {
      final raw = await app.apiClient.get('/tools/history', token: app.accessToken);
      setState(() => _items = (raw as List<dynamic>).whereType<Map<String, dynamic>>().toList());
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Tool History')),
      body: _loading
          ? const Padding(padding: EdgeInsets.all(20), child: NeonSkeletonList())
          : _items.isEmpty
              ? const NeonEmptyState(
                  title: 'No tool runs yet',
                  message: 'Run Web Research or Data Analysis from the Tools tab to view your private history.',
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(20),
                  itemCount: _items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (_, i) {
                    final item = _items[i];
                    return Card(
                      child: ListTile(
                        leading: const Icon(Icons.auto_fix_high_rounded, color: AppColors.accent),
                        title: Text(item['input_summary']?.toString() ?? 'Tool Run'),
                        subtitle: Text('${item['tool_type']} • ${item['status']} • ${item['latency_ms'] ?? 0} ms'),
                      ),
                    );
                  },
                ),
    );
  }
}
