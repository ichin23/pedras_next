import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRefresh,
  mockToastSuccess,
  mockToastError,
  mockReviewCompanyAction,
  mockToggleCompanySuspensionAction,
  mockToggleSuspensionWarningAction,
} = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
  mockReviewCompanyAction: vi.fn(),
  mockToggleCompanySuspensionAction: vi.fn(),
  mockToggleSuspensionWarningAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
  usePathname: () => '/admin/empresas',
}));

vi.mock('sonner', () => ({
  toast: {
    success: mockToastSuccess,
    error: mockToastError,
  },
}));

vi.mock('@/app/admin/empresas/actions', () => ({
  reviewCompanyAction: mockReviewCompanyAction,
  toggleCompanySuspensionAction: mockToggleCompanySuspensionAction,
  toggleSuspensionWarningAction: mockToggleSuspensionWarningAction,
}));

import {
  AdminCompaniesConsole,
  type AdminCompanyRow,
  type ChainEventRow,
} from './AdminCompaniesConsole';

const SAMPLE_COMPANIES: AdminCompanyRow[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    cnpj: '11222333000181',
    legal_name: 'Mineradora Serra Branca Ltda',
    trade_name: 'Serra Branca Pendente',
    desired_role: 'mineradora',
    role: 'mineradora',
    status: 'pending',
    state_uf: 'MG',
    municipality: 'São Thomé das Letras',
    quarry_registry: 'ANM-MG-830.114/2021',
    rejection_reason: null,
    suspension_reason: null,
    reviewed_at: null,
    reviewed_by: null,
    approved_at: null,
    approved_by: null,
    suspended_at: null,
    suspended_by: null,
    public_suspension_warning: false,
    public_suspension_warning_note: null,
    public_suspension_warning_updated_at: null,
    public_suspension_warning_updated_by: null,
    created_at: '2026-11-25T15:00:00Z',
    updated_at: '2026-11-25T15:00:00Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    cnpj: '12345678000195',
    legal_name: 'Serraria Quartzito Sul Ltda',
    trade_name: 'Quartzito Sul Aprovada',
    desired_role: 'beneficiamento',
    role: 'beneficiamento',
    status: 'approved',
    state_uf: 'MG',
    municipality: 'Luminárias',
    quarry_registry: null,
    rejection_reason: null,
    suspension_reason: null,
    reviewed_at: '2026-11-25T16:00:00Z',
    reviewed_by: '00000000-0000-4000-8000-000000000001',
    approved_at: '2026-11-25T16:00:00Z',
    approved_by: '00000000-0000-4000-8000-000000000001',
    suspended_at: null,
    suspended_by: null,
    public_suspension_warning: false,
    public_suspension_warning_note: null,
    public_suspension_warning_updated_at: null,
    public_suspension_warning_updated_by: null,
    created_at: '2026-11-25T14:00:00Z',
    updated_at: '2026-11-25T16:00:00Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    cnpj: '45997418000153',
    legal_name: 'Distribuidora Pedra Real Ltda',
    trade_name: 'Pedra Real Suspensa',
    desired_role: 'distribuidora',
    role: 'distribuidora',
    status: 'suspended',
    state_uf: 'SP',
    municipality: 'Campinas',
    quarry_registry: null,
    rejection_reason: null,
    suspension_reason: 'Divergência de documentação fiscal.',
    reviewed_at: '2026-11-25T13:00:00Z',
    reviewed_by: '00000000-0000-4000-8000-000000000001',
    approved_at: '2026-11-25T13:00:00Z',
    approved_by: '00000000-0000-4000-8000-000000000001',
    suspended_at: '2026-11-25T17:00:00Z',
    suspended_by: '00000000-0000-4000-8000-000000000001',
    public_suspension_warning: false,
    public_suspension_warning_note: null,
    public_suspension_warning_updated_at: null,
    public_suspension_warning_updated_by: null,
    created_at: '2026-11-25T12:00:00Z',
    updated_at: '2026-11-25T17:00:00Z',
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    cnpj: '33000167000101',
    legal_name: 'Comércio Rocha Fria Ltda',
    trade_name: 'Rocha Fria Recusada',
    desired_role: 'loja',
    role: 'loja',
    status: 'rejected',
    state_uf: 'RJ',
    municipality: 'Niterói',
    quarry_registry: null,
    rejection_reason: 'Alvará municipal vencido.',
    suspension_reason: null,
    reviewed_at: '2026-11-25T18:00:00Z',
    reviewed_by: '00000000-0000-4000-8000-000000000001',
    approved_at: null,
    approved_by: null,
    suspended_at: null,
    suspended_by: null,
    public_suspension_warning: false,
    public_suspension_warning_note: null,
    public_suspension_warning_updated_at: null,
    public_suspension_warning_updated_by: null,
    created_at: '2026-11-25T11:00:00Z',
    updated_at: '2026-11-25T18:00:00Z',
  },
];

const SAMPLE_EVENTS: ChainEventRow[] = [
  {
    id: 1,
    event_scope: 'company',
    target_company_id: '10000000-0000-4000-8000-000000000002',
    certificate_id: null,
    root_id: null,
    event_type: 'company_approved',
    actor_user_id: '00000000-0000-4000-8000-000000000001',
    actor_company_id: null,
    from_stage: null,
    to_stage: null,
    related_transfer_id: null,
    metadata: { assigned_role: 'beneficiamento' },
    created_at: '2026-11-25T16:00:00Z',
  },
  {
    id: 2,
    event_scope: 'company',
    target_company_id: '10000000-0000-4000-8000-000000000003',
    certificate_id: null,
    root_id: null,
    event_type: 'company_suspended',
    actor_user_id: '00000000-0000-4000-8000-000000000001',
    actor_company_id: null,
    from_stage: null,
    to_stage: null,
    related_transfer_id: null,
    metadata: { reason: 'Divergência de documentação fiscal.', role: 'distribuidora' },
    created_at: '2026-11-25T17:00:00Z',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mockReviewCompanyAction.mockResolvedValue({ ok: true, message: 'Ação registrada.' });
  mockToggleCompanySuspensionAction.mockResolvedValue({
    ok: true,
    message: 'Status atualizado.',
  });
  mockToggleSuspensionWarningAction.mockResolvedValue({
    ok: true,
    message: 'Alerta público atualizado.',
  });
});

afterEach(() => {
  cleanup();
});

describe('AdminCompaniesConsole', () => {
  it('filters companies across Pendentes, Aprovadas, Suspensas, Recusadas, and Todas tabs', () => {
    render(<AdminCompaniesConsole companies={SAMPLE_COMPANIES} events={SAMPLE_EVENTS} />);

    const pendingId = 'company-card-10000000-0000-4000-8000-000000000001';
    const approvedId = 'company-card-10000000-0000-4000-8000-000000000002';
    const suspendedId = 'company-card-10000000-0000-4000-8000-000000000003';
    const rejectedId = 'company-card-10000000-0000-4000-8000-000000000004';

    expect(screen.getByTestId(pendingId)).toBeInTheDocument();
    expect(screen.getByTestId(approvedId)).toBeInTheDocument();
    expect(screen.getByTestId(suspendedId)).toBeInTheDocument();
    expect(screen.getByTestId(rejectedId)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Pendentes/i }));
    expect(screen.getByTestId(pendingId)).toBeInTheDocument();
    expect(screen.queryByTestId(approvedId)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Aprovadas/i }));
    expect(screen.getByTestId(approvedId)).toBeInTheDocument();
    expect(screen.queryByTestId(pendingId)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Suspensas/i }));
    expect(screen.getByTestId(suspendedId)).toBeInTheDocument();
    expect(screen.queryByTestId(approvedId)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Recusadas/i }));
    expect(screen.getByTestId(rejectedId)).toBeInTheDocument();
    expect(screen.queryByTestId(suspendedId)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Todas/i }));
    expect(screen.getByTestId(pendingId)).toBeInTheDocument();
    expect(screen.getByTestId(approvedId)).toBeInTheDocument();
  });

  it('approves a pending company with selected immutable assignedRole', async () => {
    render(<AdminCompaniesConsole companies={SAMPLE_COMPANIES} events={SAMPLE_EVENTS} />);

    const pendingCard = screen.getByTestId('company-card-10000000-0000-4000-8000-000000000001');
    const roleSelect = within(pendingCard).getByLabelText(
      /Papel oficial de Serra Branca Pendente/i,
    ) as HTMLSelectElement;

    fireEvent.change(roleSelect, { target: { value: 'beneficiamento' } });
    fireEvent.click(within(pendingCard).getByRole('button', { name: /Aprovar empresa/i }));

    await waitFor(() => {
      expect(mockReviewCompanyAction).toHaveBeenCalledWith({
        companyId: '10000000-0000-4000-8000-000000000001',
        decision: 'approve',
        assignedRole: 'beneficiamento',
      });
    });
    expect(mockToastSuccess).toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('blocks empty/whitespace reject reason in modal and submits valid justification', async () => {
    render(<AdminCompaniesConsole companies={SAMPLE_COMPANIES} events={SAMPLE_EVENTS} />);

    const pendingCard = screen.getByTestId('company-card-10000000-0000-4000-8000-000000000001');
    fireEvent.click(within(pendingCard).getByRole('button', { name: /Recusar cadastro/i }));

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/Justificativa obrigatória da recusa/i);

    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar recusa/i }));

    expect(mockReviewCompanyAction).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/pelo menos 5 caracteres/i);

    fireEvent.change(textarea, { target: { value: 'Documentação ANM inconsistente.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar recusa/i }));

    await waitFor(() => {
      expect(mockReviewCompanyAction).toHaveBeenCalledWith({
        companyId: '10000000-0000-4000-8000-000000000001',
        decision: 'reject',
        reason: 'Documentação ANM inconsistente.',
      });
    });
    expect(mockToastSuccess).toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('blocks empty/whitespace suspend reason in modal and submits valid justification', async () => {
    render(<AdminCompaniesConsole companies={SAMPLE_COMPANIES} events={SAMPLE_EVENTS} />);

    const approvedCard = screen.getByTestId('company-card-10000000-0000-4000-8000-000000000002');
    fireEvent.click(within(approvedCard).getByRole('button', { name: /Suspender empresa/i }));

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/Justificativa obrigatória da suspensão/i);

    fireEvent.change(textarea, { target: { value: '  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar suspensão/i }));

    expect(mockToggleCompanySuspensionAction).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/pelo menos 5 caracteres/i);

    fireEvent.change(textarea, { target: { value: 'Pendência grave em vistoria.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar suspensão/i }));

    await waitFor(() => {
      expect(mockToggleCompanySuspensionAction).toHaveBeenCalledWith({
        companyId: '10000000-0000-4000-8000-000000000002',
        action: 'suspend',
        reason: 'Pendência grave em vistoria.',
      });
    });
    expect(mockToastSuccess).toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('triggers reactivate action on suspended companies and renders immutable chain_events log', async () => {
    render(<AdminCompaniesConsole companies={SAMPLE_COMPANIES} events={SAMPLE_EVENTS} />);

    const suspendedCard = screen.getByTestId('company-card-10000000-0000-4000-8000-000000000003');
    fireEvent.click(within(suspendedCard).getByRole('button', { name: /Reativar empresa/i }));

    await waitFor(() => {
      expect(mockToggleCompanySuspensionAction).toHaveBeenCalledWith({
        companyId: '10000000-0000-4000-8000-000000000003',
        action: 'reactivate',
      });
    });

    expect(screen.getByText(/chain_events — Registro Auditável de Governança/i)).toBeInTheDocument();
    expect(screen.getByText(/Empresa aprovada —/i)).toBeInTheDocument();
    expect(screen.getByText(/Empresa suspensa —/i)).toBeInTheDocument();
    expect(screen.getByText('25/11/2026, 13:00')).toBeInTheDocument();
    expect(screen.getByText('25/11/2026, 14:00')).toBeInTheDocument();
  });

  it('keeps client modules strictly free of Node built-ins and server-only/admin imports while pinning America/Sao_Paulo timezone', () => {
    const consoleSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/admin/AdminCompaniesConsole.tsx'),
      'utf8',
    );
    const primitivesSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/primitives.tsx'),
      'utf8',
    );
    const painelSource = fs.readFileSync(
      path.join(process.cwd(), 'src/app/painel/page.tsx'),
      'utf8',
    );

    for (const source of [consoleSource, primitivesSource]) {
      expect(source).not.toMatch(/from\s+['"]node:/);
      expect(source).not.toMatch(/['"]server-only['"]/);
      expect(source).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    }

    expect(consoleSource).toContain("timeZone: 'America/Sao_Paulo'");
    expect(painelSource).toContain("timeZone: 'America/Sao_Paulo'");
  });

  it('activates GOV-05 retroactive public warning via modal with >=5-char validation and deactivates in 1 click', async () => {
    render(<AdminCompaniesConsole companies={SAMPLE_COMPANIES} events={SAMPLE_EVENTS} />);

    const suspendedCard = screen.getByTestId('company-card-10000000-0000-4000-8000-000000000003');
    fireEvent.click(within(suspendedCard).getByRole('button', { name: /Ativar alerta público/i }));

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/Aviso público exibido na verificação/i);
    fireEvent.change(textarea, { target: { value: 'abc' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar alerta público/i }));

    expect(mockToggleSuspensionWarningAction).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/pelo menos 5 caracteres/i);

    fireEvent.change(textarea, {
      target: { value: 'Lotes emitidos em novembro passam por revisão documental.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar alerta público/i }));

    await waitFor(() => {
      expect(mockToggleSuspensionWarningAction).toHaveBeenCalledWith({
        companyId: '10000000-0000-4000-8000-000000000003',
        enabled: true,
        note: 'Lotes emitidos em novembro passam por revisão documental.',
      });
    });
    expect(mockToastSuccess).toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalled();

    cleanup();

    const activeWarningCompanies = SAMPLE_COMPANIES.map((company) =>
      company.id === '10000000-0000-4000-8000-000000000003'
        ? {
            ...company,
            public_suspension_warning: true,
            public_suspension_warning_note:
              'Lotes emitidos em novembro passam por revisão documental.',
            public_suspension_warning_updated_at: '2026-11-25T19:00:00Z',
          }
        : company,
    );
    const warningEvents: ChainEventRow[] = [
      ...SAMPLE_EVENTS,
      {
        id: 3,
        event_scope: 'company',
        target_company_id: '10000000-0000-4000-8000-000000000003',
        certificate_id: null,
        root_id: null,
        event_type: 'company_suspension_warning_enabled',
        actor_user_id: '00000000-0000-4000-8000-000000000001',
        actor_company_id: null,
        from_stage: null,
        to_stage: null,
        related_transfer_id: null,
        metadata: {
          role: 'distribuidora',
          note: 'Lotes emitidos em novembro passam por revisão documental.',
        },
        created_at: '2026-11-25T19:00:00Z',
      },
    ];

    render(
      <AdminCompaniesConsole companies={activeWarningCompanies} events={warningEvents} />,
    );

    const updatedSuspendedCard = screen.getByTestId(
      'company-card-10000000-0000-4000-8000-000000000003',
    );
    expect(updatedSuspendedCard).toHaveTextContent(/Alerta público ativo em lotes não entregues/i);
    expect(updatedSuspendedCard).toHaveTextContent(
      'Lotes emitidos em novembro passam por revisão documental.',
    );
    expect(screen.getByText(/Alerta público retroativo ativado/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Aviso público: Lotes emitidos em novembro passam por revisão documental\./i),
    ).toBeInTheDocument();

    fireEvent.click(
      within(updatedSuspendedCard).getByRole('button', { name: /Desativar alerta público/i }),
    );
    await waitFor(() => {
      expect(mockToggleSuspensionWarningAction).toHaveBeenCalledWith({
        companyId: '10000000-0000-4000-8000-000000000003',
        enabled: false,
      });
    });
  });
});
