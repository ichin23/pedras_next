'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldCheck, X } from 'lucide-react';

function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'border border-transparent bg-[var(--stone-emerald)] text-white shadow-xs hover:bg-[var(--stone-emerald-strong)]',
  secondary:
    'border border-[var(--stone-border)] bg-[var(--stone-elevated)] text-[var(--foreground)] hover:bg-[#e5e2da]',
  danger:
    'border border-transparent bg-[var(--status-red)] text-white shadow-xs hover:bg-[#991b1b]',
  outline:
    'border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] text-[var(--foreground)] hover:bg-[var(--stone-elevated)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--stone-elevated)]',
};

const BUTTON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3.5 py-2 text-sm rounded-xl',
  md: 'min-h-11 px-4 py-2.5 text-sm rounded-xl',
  lg: 'min-h-12 px-5 py-3 text-base rounded-xl',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55',
        BUTTON_VARIANT_STYLES[variant],
        BUTTON_SIZE_STYLES[size],
        className,
      )}
      {...props}
    />
  );
});

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx(
        'rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] shadow-sm',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx(
        'border-b border-[var(--stone-border)]/75 px-5 py-4 sm:px-6',
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cx(
        'text-lg font-bold tracking-tight text-[var(--foreground)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cx('mt-1 text-sm leading-relaxed text-[var(--stone-muted)]', className)}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('px-5 py-5 sm:px-6', className)} {...props} />;
}

export type BadgeVariant = 'neutral' | 'pending' | 'approved' | 'rejected' | 'suspended';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_VARIANT_STYLES: Record<BadgeVariant, string> = {
  neutral:
    'border-[var(--stone-border)] bg-[var(--stone-elevated)] text-[var(--foreground)]',
  pending: 'border-amber-400 bg-amber-50 text-amber-950',
  approved: 'border-emerald-700/35 bg-emerald-50 text-[#064e3b]',
  rejected: 'border-red-300 bg-red-50 text-red-900',
  suspended: 'border-red-500 bg-red-100 text-red-950',
};

export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tracking-wide',
        BADGE_VARIANT_STYLES[variant],
        className,
      )}
      {...props}
    />
  );
}

export interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="text-sm font-semibold text-[var(--foreground)]"
      >
        {label}
        {required ? (
          <span className="ml-1 text-[var(--status-red)]" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint ? (
        <p className="text-xs leading-relaxed text-[var(--stone-muted)]">{hint}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-semibold text-[var(--status-red)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const BASE_CONTROL_CLASSES =
  'w-full rounded-xl border-2 bg-[var(--stone-surface)] px-3.5 text-base text-[var(--foreground)] placeholder:text-slate-400 transition-colors disabled:cursor-not-allowed disabled:bg-[var(--stone-elevated)] disabled:opacity-75';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, hasError = false, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cx(
        BASE_CONTROL_CLASSES,
        'min-h-12 py-2.5',
        hasError
          ? 'border-[var(--status-red)] focus:border-[var(--status-red)]'
          : 'border-[var(--stone-border)] focus:border-[var(--stone-emerald)]',
        className,
      )}
      {...props}
    />
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, hasError = false, children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cx(
        BASE_CONTROL_CLASSES,
        'min-h-12 py-2.5',
        hasError
          ? 'border-[var(--status-red)] focus:border-[var(--status-red)]'
          : 'border-[var(--stone-border)] focus:border-[var(--stone-emerald)]',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, hasError = false, rows = 4, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={hasError || undefined}
      className={cx(
        BASE_CONTROL_CLASSES,
        'min-h-28 py-2.5 leading-relaxed',
        hasError
          ? 'border-[var(--status-red)] focus:border-[var(--status-red)]'
          : 'border-[var(--stone-border)] focus:border-[var(--stone-emerald)]',
        className,
      )}
      {...props}
    />
  );
});

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClassName?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClassName = 'max-w-lg',
}: ModalProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();

  React.useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={cx(
          'w-full rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] shadow-xl',
          maxWidthClassName,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--stone-border)] px-5 py-4 sm:px-6">
          <div>
            <h2
              id={titleId}
              className="text-lg font-bold tracking-tight text-[var(--foreground)]"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-1 text-sm leading-relaxed text-[var(--stone-muted)]"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}

const NAV_LINKS = [
  { href: '/', label: 'Início' },
  { href: '/cadastro-empresa', label: 'Credenciar Empresa' },
  { href: '/painel', label: 'Painel' },
  { href: '/admin/empresas', label: 'Admin' },
  { href: '/entrar', label: 'Entrar' },
] as const;

export function SiteHeader() {
  const pathname = usePathname() ?? '';

  return (
    <header className="sticky top-0 z-40 border-b-2 border-[var(--stone-border)] bg-[var(--stone-surface)]/95 backdrop-blur-xs">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-xl px-1.5 py-1 text-[var(--foreground)] transition-colors hover:text-[var(--stone-emerald)]"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--stone-emerald)] text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-extrabold tracking-tight sm:text-base">
              Selo Pedras de São Thomé
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--stone-muted)]">
              Certificação de Origem e Custódia
            </span>
          </span>
        </Link>

        <nav aria-label="Navegação principal" className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {NAV_LINKS.map((item) => {
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const isLogin = item.href === '/entrar';

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cx(
                  'inline-flex min-h-11 items-center justify-center rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors',
                  isLogin && !isActive
                    ? 'border border-[var(--stone-emerald)] bg-[var(--stone-emerald)] text-white hover:bg-[var(--stone-emerald-strong)]'
                    : isActive
                      ? 'border border-[var(--stone-emerald)]/30 bg-emerald-50 text-[var(--stone-emerald-strong)]'
                      : 'border border-transparent text-[var(--foreground)] hover:bg-[var(--stone-elevated)]',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
