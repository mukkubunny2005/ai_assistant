import { LifeBuoy, MessageSquare, RefreshCw, Send } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorBanner, LoadingState, Select, Textarea } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface TicketSummary { id: string; ticket_number: string; category: string; subject: string; status: string; priority: string; updated_at: string; }
interface TicketDetail extends TicketSummary {
  description: string;
  messages: { id: string; sender_role: string; body: string; created_at: string }[];
  internal_notes: { id: string; note: string; created_at: string }[];
}

export function AdminSupportPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [selected, setSelected] = useState<TicketDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status_filter=${encodeURIComponent(statusFilter)}` : '';
      setTickets(await apiClient.get<TicketSummary[]>(`/admin/support/tickets${qs}`, accessToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const openTicket = async (id: string) => {
    if (!accessToken) return;
    setSelected(await apiClient.get<TicketDetail>(`/admin/support/tickets/${id}`, accessToken));
  };

  const sendReply = async () => {
    if (!accessToken || !selected || !reply.trim()) return;
    await apiClient.post(`/admin/support/tickets/${selected.id}/reply`, { body: reply }, accessToken);
    setReply('');
    addToast({ title: 'Reply sent to user', type: 'success' });
    openTicket(selected.id);
    load();
  };

  const saveNote = async () => {
    if (!accessToken || !selected || !note.trim()) return;
    await apiClient.post(`/admin/support/tickets/${selected.id}/internal-note`, { body: note }, accessToken);
    setNote('');
    addToast({ title: 'Internal note saved', type: 'info' });
    openTicket(selected.id);
  };

  const updateStatus = async (newStatus: string) => {
    if (!accessToken || !selected) return;
    await apiClient.patch(`/admin/support/tickets/${selected.id}`, { status: newStatus }, accessToken);
    addToast({ title: `Ticket marked ${newStatus}`, type: 'success' });
    openTicket(selected.id);
    load();
  };

  if (loading) return <LoadingState label="Loading support queue..." />;
  if (error) return <ErrorBanner title="Support Queue Error" message={error} />;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><LifeBuoy className="h-4 w-4" />Support Management</div>
          <h2 className="text-xl font-bold">Deliberately Submitted User Tickets</h2>
          <p className="text-xs text-[var(--text-secondary)]">Only tickets and explicit attachments submitted by users appear here.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select id="tkt-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_user">Waiting User</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </Select>
          <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader title="Ticket Queue" subtitle={`${tickets.length} ticket(s)`} />
          <CardBody className="space-y-2">
            {tickets.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">No support tickets match the selected filter.</p>
            ) : (
              tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openTicket(t.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${selected?.id === t.id ? 'border-[var(--border-strong)] bg-[var(--accent-soft)]' : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[var(--accent-neon)]">{t.ticket_number}</span>
                    <Badge variant={t.status === 'resolved' ? 'success' : 'warning'}>{t.status}</Badge>
                  </div>
                  <p className="mt-1 text-sm font-semibold">{t.subject}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{t.category} · {new Date(t.updated_at).toLocaleString()}</p>
                </button>
              ))
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader title={selected ? `${selected.ticket_number} — ${selected.subject}` : 'Select a Ticket'} subtitle={selected ? `Category: ${selected.category}` : 'Choose a ticket from the queue to inspect and reply'} />
          <CardBody className="space-y-4">
            {!selected ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-[var(--text-muted)]">
                <MessageSquare className="mb-2 h-8 w-8 text-[var(--accent-neon)] opacity-60" />
                No ticket selected.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="violet">{selected.status}</Badge>
                  <Badge variant="default">{selected.priority}</Badge>
                  <div className="ml-auto flex gap-1.5">
                    {['in_progress', 'resolved', 'closed'].map((st) => (
                      <Button key={st} size="sm" variant="secondary" onClick={() => updateStatus(st)}>Mark {st.replace('_', ' ')}</Button>
                    ))}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-3 text-sm">{selected.description}</div>
                <div className="space-y-2">
                  {selected.messages.map((m) => (
                    <div key={m.id} className={`rounded-xl p-3 text-xs ${m.sender_role === 'admin' ? 'bg-[var(--accent-soft)] border border-[var(--border-strong)]' : 'surface-elevated'}`}>
                      <p className="font-semibold uppercase tracking-wide text-[var(--accent-neon)]">{m.sender_role}</p>
                      <p className="mt-1 text-[var(--text-primary)]">{m.body}</p>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <Textarea id="admin-reply" label="Reply to User" rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type your helpful response..." />
                  <Button size="sm" icon={<Send className="h-3.5 w-3.5" />} onClick={sendReply}>Send Reply</Button>
                </div>
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">Internal Admin Notes ({selected.internal_notes.length})</p>
                  {selected.internal_notes.map((n) => (
                    <div key={n.id} className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{n.note}</div>
                  ))}
                  <Textarea id="internal-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Private operational note (hidden from user)..." />
                  <Button size="sm" variant="secondary" onClick={saveNote}>Add Internal Note</Button>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
