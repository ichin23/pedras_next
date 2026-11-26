import { z } from 'zod';
import { cnpjSchema } from '@/lib/validation/cnpj';
import type { CompanyRole, CompanyStatus } from '@/types/database.types';

export const COMPANY_ROLES = [
  'mineradora',
  'beneficiamento',
  'importadora',
  'distribuidora',
  'loja',
] as const satisfies readonly CompanyRole[];

export const COMPANY_ROLE_LABELS: Record<CompanyRole, string> = {
  mineradora: 'Mineradora',
  beneficiamento: 'Beneficiamento',
  importadora: 'Importadora',
  distribuidora: 'Distribuidora',
  loja: 'Loja',
};

export const COMPANY_STATUS_LABELS: Record<CompanyStatus, string> = {
  pending: 'Aguardando aprovação',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  suspended: 'Suspensa',
};

export const CHAIN_EVENT_LABELS: Record<string, string> = {
  company_onboarding_submitted: 'Solicitação de cadastro enviada',
  company_approved: 'Empresa aprovada',
  company_rejected: 'Solicitação rejeitada',
  company_suspended: 'Empresa suspensa',
  company_reactivated: 'Empresa reativada',
  company_suspension_warning_enabled: 'Alerta público retroativo ativado',
  company_suspension_warning_disabled: 'Alerta público retroativo desativado',
};

export const BRAZILIAN_UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;

export type BrazilianUf = (typeof BRAZILIAN_UFS)[number];

const trimmedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Informe um e-mail válido.'));

export const signInSchema = z.object({
  email: trimmedEmailSchema,
  password: z.string().min(1, 'Informe sua senha.'),
});

export type SignInInput = z.infer<typeof signInSchema>;

export const companyOnboardingSchema = z
  .object({
    legalName: z
      .string()
      .trim()
      .min(2, 'A razão social deve ter pelo menos 2 caracteres.')
      .max(200, 'A razão social deve ter no máximo 200 caracteres.'),
    tradeName: z
      .string()
      .trim()
      .min(2, 'O nome fantasia deve ter pelo menos 2 caracteres.')
      .max(200, 'O nome fantasia deve ter no máximo 200 caracteres.'),
    cnpj: cnpjSchema,
    stateUf: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .refine(
        (value): value is BrazilianUf =>
          (BRAZILIAN_UFS as readonly string[]).includes(value),
        { message: 'Selecione uma UF brasileira válida.' },
      ),
    municipality: z
      .string()
      .trim()
      .min(2, 'O município deve ter pelo menos 2 caracteres.')
      .max(120, 'O município deve ter no máximo 120 caracteres.'),
    desiredRole: z.enum(COMPANY_ROLES, {
      error: 'Selecione um papel válido na cadeia produtiva.',
    }),
    quarryRegistry: z
      .string()
      .trim()
      .max(120, 'O registro da jazida deve ter no máximo 120 caracteres.')
      .optional()
      .nullable()
      .transform((value) => {
        if (!value) {
          return undefined;
        }
        return value.length > 0 ? value : undefined;
      }),
    email: trimmedEmailSchema,
    password: z
      .string()
      .min(8, 'A senha deve ter pelo menos 8 caracteres.')
      .max(128, 'A senha deve ter no máximo 128 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme a senha.'),
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'As senhas informadas não conferem.',
      });
    }
  });

export type CompanyOnboardingInput = z.infer<typeof companyOnboardingSchema>;

export const adminReviewCompanySchema = z
  .object({
    companyId: z.uuid('Identificador de empresa inválido.'),
    decision: z.enum(['approve', 'reject'], {
      error: 'Decisão de análise inválida.',
    }),
    assignedRole: z
      .enum(COMPANY_ROLES, {
        error: 'Selecione um papel oficial válido.',
      })
      .optional()
      .nullable(),
    reason: z
      .string()
      .trim()
      .max(500, 'A justificativa deve ter no máximo 500 caracteres.')
      .optional()
      .nullable()
      .transform((value) => (value && value.length > 0 ? value : null)),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'approve' && !data.assignedRole) {
      ctx.addIssue({
        code: 'custom',
        path: ['assignedRole'],
        message: 'Selecione o papel oficial da empresa para aprovação.',
      });
    }

    if (data.decision === 'reject' && (!data.reason || data.reason.length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message:
          'Informe uma justificativa com pelo menos 5 caracteres para rejeitar a solicitação.',
      });
    }
  });

export type AdminReviewCompanyInput = z.infer<typeof adminReviewCompanySchema>;

export const adminCompanySuspensionSchema = z
  .object({
    companyId: z.uuid('Identificador de empresa inválido.'),
    action: z.enum(['suspend', 'reactivate'], {
      error: 'Ação de suspensão inválida.',
    }),
    reason: z
      .string()
      .trim()
      .max(500, 'A justificativa deve ter no máximo 500 caracteres.')
      .optional()
      .nullable()
      .transform((value) => (value && value.length > 0 ? value : null)),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'suspend' && (!data.reason || data.reason.length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message:
          'Informe uma justificativa com pelo menos 5 caracteres para suspender a empresa.',
      });
    }
  });

export type AdminCompanySuspensionInput = z.infer<typeof adminCompanySuspensionSchema>;

export const adminSuspensionWarningSchema = z
  .object({
    companyId: z.uuid('Identificador de empresa inválido.'),
    enabled: z.boolean({
      error: 'Informe se o alerta público retroativo deve ser ativado ou desativado.',
    }),
    note: z
      .string()
      .trim()
      .max(500, 'O aviso público deve ter no máximo 500 caracteres.')
      .optional()
      .nullable()
      .transform((value) => (value && value.length > 0 ? value : null)),
  })
  .superRefine((data, ctx) => {
    if (data.enabled && (!data.note || data.note.length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Informe um aviso público com pelo menos 5 caracteres.',
      });
    }
  });

export type AdminSuspensionWarningInput = z.infer<typeof adminSuspensionWarningSchema>;
