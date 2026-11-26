'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  History,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  reviewCompanyAction,
  toggleCompanySuspensionAction,
  toggleSuspensionWarningAction,
} from '@/app/admin/empresas/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Modal,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { formatCnpj } from '@/lib/validation/cnpj';
import {
  CHAIN_EVENT_LABELS,
  COMPANY_ROLES,
  COMPANY_ROLE_LABELS,
  COMPANY_STATUS_LABELS,
} from '@/lib/validation/governance';
import type {
  CompanyRole,
  CompanyStatus,
  Database,
  Json,
} from '@/types/database.types';

export type AdminCompanyRow = Database['public']['Tables']['companies']['Row'];
export type ChainEventRow = Database['public']['Tables']['chain_events']['Row'];

export interface AdminCompaniesConsoleProps {
  companies: AdminCompanyRow[];
  events: ChainEventRow[];
}

type FilterTab = 'all' | CompanyStatus;

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatSaoPauloDateTime(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return DATE_TIME_FORMATTER.format(parsed);
}

function summarizeEventMetadata(metadata: Json): string {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return 'Registro de governança';
  }

  const record = metadata as Record<string, Json | undefined>;
  const details: string[] = [];

  if (typeof record.assigned_role === 'string' && record.assigned_role in COMPANY_ROLE_LABELS) {
    details.push(`Papel oficial: ${COMPANY_ROLE_LABELS[record.assigned_role as CompanyRole]}`);
  } else if (typeof record.desired_role === 'string' && record.desired_role in COMPANY_ROLE_LABELS) {
    details.push(`Papel pretendido: ${COMPANY_ROLE_LABELS[record.desired_role as CompanyRole]}`);
  } else if (typeof record.role === 'string' && record.role in COMPANY_ROLE_LABELS) {
    details.push(`Papel: ${COMPANY_ROLE_LABELS[record.role as CompanyRole]}`);
  }

  if (typeof record.reason === 'string' && record.reason.trim().length > 0) {
    details.push(`Justificativa: ${record.reason}`);
  }

  if (typeof record.note === 'string' && record.note.trim().length > 0) {
    details.push(`Aviso público: ${record.note}`);
  }

  return details.length > 0 ? details.join(' • ') : 'Registro de governança';
}

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: 'pending', label: 'Pendentes' },
  { key: 'approved', label: 'Aprovadas' },
  { key: 'suspended', label: 'Suspensas' },
  { key: 'rejected', label: 'Recusadas' },
  { key: 'all', label: 'Todas' },
];

export function AdminCompaniesConsole({
  companies,
  events,
}: AdminCompaniesConsoleProps) {
  const router = useRouter();
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [selectedRoles, setSelectedRoles] = useState<Record<string, CompanyRole>>({});
  const [busyCompanyId, setBusyCompanyId] = useState<string | null>(null);

  const [rejectModalCompany, setRejectModalCompany] = useState<AdminCompanyRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [suspendModalCompany, setSuspendModalCompany] = useState<AdminCompanyRow | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendError, setSuspendError] = useState<string | null>(null);

  const [warningModalCompany, setWarningModalCompany] = useState<AdminCompanyRow | null>(null);
  const [warningNote, setWarningNote] = useState('');
  const [warningError, setWarningError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const summary = {
      all: companies.length,
      pending: 0,
      approved: 0,
      suspended: 0,
      rejected: 0,
    };

    for (const company of companies) {
      summary[company.status] += 1;
    }

    return summary;
  }, [companies]);

  const filteredCompanies = useMemo(() => {
    if (activeFilter === 'all') {
      return companies;
    }
    return companies.filter((company) => company.status === activeFilter);
  }, [companies, activeFilter]);

  const companyNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const company of companies) {
      map.set(company.id, company.trade_name);
    }
    return map;
  }, [companies]);

  async function handleApprove(company: AdminCompanyRow) {
    const assignedRole = selectedRoles[company.id] ?? company.desired_role;
    setBusyCompanyId(company.id);

    try {
      const result = await reviewCompanyAction({
        companyId: company.id,
        decision: 'approve',
        assignedRole,
      });

      if (!result.ok) {
        toast.error(result.error ?? 'Não foi possível aprovar a empresa.');
        return;
      }

      toast.success(result.message ?? 'Empresa aprovada.');
      router.refresh();
    } finally {
      setBusyCompanyId(null);
    }
  }

  function openRejectModal(company: AdminCompanyRow) {
    setRejectModalCompany(company);
    setRejectReason('');
    setRejectError(null);
  }

  async function handleRejectSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectModalCompany) {
      return;
    }

    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      setRejectError(
        'Informe uma justificativa com pelo menos 5 caracteres para rejeitar a solicitação.',
      );
      return;
    }

    setRejectError(null);
    setBusyCompanyId(rejectModalCompany.id);

    try {
      const result = await reviewCompanyAction({
        companyId: rejectModalCompany.id,
        decision: 'reject',
        reason: trimmed,
      });

      if (!result.ok) {
        const message = result.error ?? 'Não foi possível recusar a solicitação.';
        setRejectError(message);
        toast.error(message);
        return;
      }

      toast.success(result.message ?? 'Solicitação recusada.');
      setRejectModalCompany(null);
      setRejectReason('');
      router.refresh();
    } finally {
      setBusyCompanyId(null);
    }
  }

  function openSuspendModal(company: AdminCompanyRow) {
    setSuspendModalCompany(company);
    setSuspendReason('');
    setSuspendError(null);
  }

  async function handleSuspendSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!suspendModalCompany) {
      return;
    }

    const trimmed = suspendReason.trim();
    if (trimmed.length < 5) {
      setSuspendError(
        'Informe uma justificativa com pelo menos 5 caracteres para suspender a empresa.',
      );
      return;
    }

    setSuspendError(null);
    setBusyCompanyId(suspendModalCompany.id);

    try {
      const result = await toggleCompanySuspensionAction({
        companyId: suspendModalCompany.id,
        action: 'suspend',
        reason: trimmed,
      });

      if (!result.ok) {
        const message = result.error ?? 'Não foi possível suspender a empresa.';
        setSuspendError(message);
        toast.error(message);
        return;
      }

      toast.success(result.message ?? 'Empresa suspensa.');
      setSuspendModalCompany(null);
      setSuspendReason('');
      router.refresh();
    } finally {
      setBusyCompanyId(null);
    }
  }

  async function handleReactivate(company: AdminCompanyRow) {
    setBusyCompanyId(company.id);

    try {
      const result = await toggleCompanySuspensionAction({
        companyId: company.id,
        action: 'reactivate',
      });

      if (!result.ok) {
        toast.error(result.error ?? 'Não foi possível reativar a empresa.');
        return;
      }

      toast.success(result.message ?? 'Empresa reativada.');
      router.refresh();
    } finally {
      setBusyCompanyId(null);
    }
  }

  function openWarningModal(company: AdminCompanyRow) {
    setWarningModalCompany(company);
    setWarningNote('');
    setWarningError(null);
  }

  async function handleEnableWarningSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!warningModalCompany) {
      return;
    }

    const trimmed = warningNote.trim();
    if (trimmed.length < 5) {
      setWarningError('Informe um aviso público com pelo menos 5 caracteres.');
      return;
    }

    setWarningError(null);
    setBusyCompanyId(warningModalCompany.id);

    try {
      const result = await toggleSuspensionWarningAction({
        companyId: warningModalCompany.id,
        enabled: true,
        note: trimmed,
      });

      if (!result.ok) {
        const message = result.error ?? 'Não foi possível ativar o alerta público.';
        setWarningError(message);
        toast.error(message);
        return;
      }

      toast.success(result.message ?? 'Alerta público ativado.');
      setWarningModalCompany(null);
      setWarningNote('');
      router.refresh();
    } finally {
      setBusyCompanyId(null);
    }
  }

  async function handleDisableWarning(company: AdminCompanyRow) {
    setBusyCompanyId(company.id);

    try {
      const result = await toggleSuspensionWarningAction({
        companyId: company.id,
        enabled: false,
      });

      if (!result.ok) {
        toast.error(result.error ?? 'Não foi possível desativar o alerta público.');
        return;
      }

      toast.success(result.message ?? 'Alerta público desativado.');
      router.refresh();
    } finally {
      setBusyCompanyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section aria-label="Resumo de credenciamento" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                Pendentes
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--status-amber)]">
                {counts.pending}
              </p>
            </div>
            <Clock className="h-6 w-6 text-[var(--status-amber)]" aria-hidden="true" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                Aprovadas
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--stone-emerald)]">
                {counts.approved}
              </p>
            </div>
            <CheckCircle2 className="h-6 w-6 text-[var(--stone-emerald)]" aria-hidden="true" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                Suspensas
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--status-red)]">
                {counts.suspended}
              </p>
            </div>
            <Ban className="h-6 w-6 text-[var(--status-red)]" aria-hidden="true" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                Recusadas
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--foreground)]">
                {counts.rejected}
              </p>
            </div>
            <XCircle className="h-6 w-6 text-[var(--status-red)]" aria-hidden="true" />
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Empresas da Cadeia</CardTitle>
              <CardDescription>
                Aprove solicitações atribuindo um papel oficial imutável, ou recuse/suspenda com
                justificativa obrigatória.
              </CardDescription>
            </div>

            <div
              role="tablist"
              aria-label="Filtrar empresas por status"
              className="flex flex-wrap gap-2"
            >
              {FILTER_TABS.map((tab) => {
                const isSelected = activeFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveFilter(tab.key)}
                    className={
                      isSelected
                        ? 'inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--stone-emerald)] px-3.5 py-2 text-sm font-bold text-white cursor-pointer'
                        : 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--stone-elevated)] cursor-pointer'
                    }
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs">
                      {counts[tab.key]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {filteredCompanies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-6 text-center text-sm text-[var(--stone-muted)]">
              Nenhuma empresa encontrada neste filtro.
            </div>
          ) : (
            <ul className="space-y-4">
              {filteredCompanies.map((company) => {
                const isBusy = busyCompanyId === company.id;
                const assignedRoleValue = selectedRoles[company.id] ?? company.desired_role;

                return (
                  <li
                    key={company.id}
                    data-testid={`company-card-${company.id}`}
                    className="rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-5 shadow-xs"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-lg font-extrabold text-[var(--foreground)]">
                            {company.trade_name}
                          </h3>
                          <Badge variant={company.status}>
                            {COMPANY_STATUS_LABELS[company.status]}
                          </Badge>
                        </div>

                        <p className="text-sm font-medium text-[var(--stone-muted)]">
                          {company.legal_name}
                        </p>

                        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-[var(--stone-muted)]">
                          <span>
                            <strong>CNPJ:</strong>{' '}
                            <span className="font-mono text-[var(--foreground)]">
                              {formatCnpj(company.cnpj)}
                            </span>
                          </span>
                          <span>
                            <strong>Local:</strong> {company.municipality} / {company.state_uf}
                          </span>
                          <span>
                            <strong>Papel solicitado:</strong>{' '}
                            {COMPANY_ROLE_LABELS[company.desired_role]}
                          </span>
                          <span>
                            <strong>Papel oficial:</strong>{' '}
                            <span className="font-bold text-[var(--stone-emerald-strong)]">
                              {COMPANY_ROLE_LABELS[company.role]}
                            </span>
                          </span>
                          {company.quarry_registry ? (
                            <span>
                              <strong>Registro ANM:</strong> {company.quarry_registry}
                            </span>
                          ) : null}
                          <span>
                            <strong>Solicitado em:</strong>{' '}
                            {formatSaoPauloDateTime(company.created_at)}
                          </span>
                        </div>

                        {company.status === 'rejected' && company.rejection_reason ? (
                          <div className="mt-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950">
                            <strong>Motivo da recusa:</strong> {company.rejection_reason}
                          </div>
                        ) : null}

                        {company.status === 'suspended' && company.suspension_reason ? (
                          <div className="mt-2 rounded-xl border border-red-400 bg-red-100 p-3 text-xs text-red-950">
                            <strong>Motivo da suspensão:</strong> {company.suspension_reason}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-col gap-3 lg:min-w-80">
                        {company.status === 'pending' ? (
                          <>
                            <Field
                              label="Papel oficial a atribuir"
                              htmlFor={`role-select-${company.id}`}
                              hint="Papel imutável após aprovação (bloqueado por trigger no PostgreSQL)."
                            >
                              <Select
                                id={`role-select-${company.id}`}
                                aria-label={`Papel oficial de ${company.trade_name}`}
                                value={assignedRoleValue}
                                disabled={isBusy}
                                onChange={(event) =>
                                  setSelectedRoles((prev) => ({
                                    ...prev,
                                    [company.id]: event.target.value as CompanyRole,
                                  }))
                                }
                              >
                                {COMPANY_ROLES.map((role) => (
                                  <option key={role} value={role}>
                                    {COMPANY_ROLE_LABELS[role]}
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                disabled={isBusy}
                                onClick={() => void handleApprove(company)}
                                className="flex-1"
                              >
                                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                                Aprovar empresa
                              </Button>

                              <Button
                                type="button"
                                variant="danger"
                                disabled={isBusy}
                                onClick={() => openRejectModal(company)}
                                className="flex-1"
                              >
                                <XCircle className="h-4 w-4" aria-hidden="true" />
                                Recusar cadastro
                              </Button>
                            </div>
                          </>
                        ) : null}

                        {company.status === 'approved' ? (
                          <div className="flex flex-col gap-2">
                            <p className="text-xs font-medium text-[var(--stone-muted)]">
                              Aprovada em {formatSaoPauloDateTime(company.approved_at)}
                            </p>
                            <Button
                              type="button"
                              variant="danger"
                              disabled={isBusy}
                              onClick={() => openSuspendModal(company)}
                            >
                              <Ban className="h-4 w-4" aria-hidden="true" />
                              Suspender empresa
                            </Button>
                          </div>
                        ) : null}

                        {company.status === 'suspended' ? (
                          <div className="flex flex-col gap-2">
                            <p className="text-xs font-medium text-red-900">
                              Suspensa em {formatSaoPauloDateTime(company.suspended_at)}
                            </p>

                            {company.public_suspension_warning ? (
                              <div className="rounded-xl border border-red-400 bg-red-50 p-3 text-xs text-red-950 space-y-1.5">
                                <p className="inline-flex items-center gap-1.5 font-extrabold">
                                  <ShieldAlert className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                                  Alerta público ativo em lotes não entregues
                                </p>
                                {company.public_suspension_warning_note ? (
                                  <p className="font-medium">
                                    {company.public_suspension_warning_note}
                                  </p>
                                ) : null}
                                {company.public_suspension_warning_updated_at ? (
                                  <p className="text-[11px] text-red-800">
                                    Atualizado em{' '}
                                    {formatSaoPauloDateTime(
                                      company.public_suspension_warning_updated_at,
                                    )}
                                  </p>
                                ) : null}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => void handleDisableWarning(company)}
                                >
                                  Desativar alerta público
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => openWarningModal(company)}
                              >
                                <ShieldAlert className="h-4 w-4 text-red-700" aria-hidden="true" />
                                Ativar alerta público
                              </Button>
                            )}

                            <Button
                              type="button"
                              variant="primary"
                              disabled={isBusy}
                              onClick={() => void handleReactivate(company)}
                            >
                              <RotateCcw className="h-4 w-4" aria-hidden="true" />
                              Reativar empresa
                            </Button>
                          </div>
                        ) : null}

                        {company.status === 'rejected' ? (
                          <p className="text-xs font-medium text-[var(--stone-muted)]">
                            Analisada em {formatSaoPauloDateTime(company.reviewed_at)}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[var(--stone-emerald)]" aria-hidden="true" />
            <CardTitle>chain_events — Registro Auditável de Governança</CardTitle>
          </div>
          <CardDescription>
            Log append-only imutável no PostgreSQL (horário oficial America/Sao_Paulo).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-sm text-[var(--stone-muted)]">
              Nenhum evento de governança registrado até o momento.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {events.map((event) => {
                const companyName = event.target_company_id
                  ? companyNameById.get(event.target_company_id) ?? event.target_company_id
                  : 'Empresa não identificada';

                return (
                  <li
                    key={event.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/45 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-[var(--foreground)]">
                        {CHAIN_EVENT_LABELS[event.event_type] ?? event.event_type} —{' '}
                        <span className="text-[var(--stone-emerald-strong)]">{companyName}</span>
                      </p>
                      <p className="text-xs text-[var(--stone-muted)]">
                        {summarizeEventMetadata(event.metadata)}
                      </p>
                    </div>
                    <time
                      dateTime={event.created_at}
                      className="shrink-0 font-mono text-xs font-semibold text-[var(--stone-muted)]"
                    >
                      {formatSaoPauloDateTime(event.created_at)}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(rejectModalCompany)}
        onClose={() => {
          if (!busyCompanyId) {
            setRejectModalCompany(null);
            setRejectError(null);
          }
        }}
        title={
          rejectModalCompany
            ? `Recusar cadastro — ${rejectModalCompany.trade_name}`
            : 'Recusar cadastro'
        }
        description="A justificativa ficará gravada em companies.rejection_reason e exibida no painel da empresa."
      >
        <form onSubmit={handleRejectSubmit} className="space-y-4">
          <Field
            label="Justificativa obrigatória da recusa"
            htmlFor="reject-reason-textarea"
            required
            hint="Mínimo de 5 caracteres."
            error={rejectError ?? undefined}
          >
            <Textarea
              id="reject-reason-textarea"
              value={rejectReason}
              onChange={(event) => {
                setRejectReason(event.target.value);
                if (rejectError) {
                  setRejectError(null);
                }
              }}
              placeholder="Ex.: CNPJ incompatível com o registro ANM informado."
              hasError={Boolean(rejectError)}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busyCompanyId)}
              onClick={() => {
                setRejectModalCompany(null);
                setRejectError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={Boolean(busyCompanyId)}>
              Confirmar recusa
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(suspendModalCompany)}
        onClose={() => {
          if (!busyCompanyId) {
            setSuspendModalCompany(null);
            setSuspendError(null);
          }
        }}
        title={
          suspendModalCompany
            ? `Suspender empresa — ${suspendModalCompany.trade_name}`
            : 'Suspender empresa'
        }
        description="Ação imediata com bloqueio em PostgreSQL e registro no histórico imutável."
      >
        <form onSubmit={handleSuspendSubmit} className="space-y-4">
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-medium text-red-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-red)]" aria-hidden="true" />
            <p>
              Ao suspender, novas emissões de blocos, desdobramentos e transferências de saída serão
              bloqueados imediatamente no banco de dados.
            </p>
          </div>

          <Field
            label="Justificativa obrigatória da suspensão"
            htmlFor="suspend-reason-textarea"
            required
            hint="Mínimo de 5 caracteres."
            error={suspendError ?? undefined}
          >
            <Textarea
              id="suspend-reason-textarea"
              value={suspendReason}
              onChange={(event) => {
                setSuspendReason(event.target.value);
                if (suspendError) {
                  setSuspendError(null);
                }
              }}
              placeholder="Ex.: Divergência de saldo identificada na auditoria."
              hasError={Boolean(suspendError)}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busyCompanyId)}
              onClick={() => {
                setSuspendModalCompany(null);
                setSuspendError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={Boolean(busyCompanyId)}>
              Confirmar suspensão
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(warningModalCompany)}
        onClose={() => {
          if (!busyCompanyId) {
            setWarningModalCompany(null);
            setWarningError(null);
          }
        }}
        title={
          warningModalCompany
            ? `Ativar alerta público — ${warningModalCompany.trade_name}`
            : 'Ativar alerta público'
        }
        description="O aviso será exibido em /verificar para todos os lotes não entregues vinculados a esta empresa sem alterar eventos históricos."
      >
        <form onSubmit={handleEnableWarningSubmit} className="space-y-4">
          <Field
            label="Aviso público exibido na verificação"
            htmlFor="warning-note-textarea"
            required
            hint="Mínimo de 5 caracteres."
            error={warningError ?? undefined}
          >
            <Textarea
              id="warning-note-textarea"
              value={warningNote}
              onChange={(event) => {
                setWarningNote(event.target.value);
                if (warningError) {
                  setWarningError(null);
                }
              }}
              placeholder="Ex.: Lotes emitidos no período passam por revisão documental."
              hasError={Boolean(warningError)}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busyCompanyId)}
              onClick={() => {
                setWarningModalCompany(null);
                setWarningError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={Boolean(busyCompanyId)}>
              Confirmar alerta público
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
