'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, X } from 'lucide-react';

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
    'border border-transparent bg-[var(--stone-emerald)] text-white shadow-[0_1px_2px_rgba(31,27,22,0.08)] hover:bg-[var(--stone-emerald-strong)]',
  secondary:
    'border border-[var(--stone-border)] bg-[var(--stone-elevated)] text-[var(--foreground)] hover:bg-[#e5dfd3]',
  danger:
    'border border-transparent bg-[var(--status-red)] text-white shadow-[0_1px_2px_rgba(31,27,22,0.08)] hover:bg-[#911c13]',
  outline:
    'border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] text-[var(--foreground)] hover:bg-[var(--stone-elevated)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--stone-secondary)] hover:bg-[var(--stone-elevated)] hover:text-[var(--foreground)]',
};

const BUTTON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-4 py-2 text-sm rounded-[8px]',
  md: 'min-h-11 px-4 py-2.5 text-sm rounded-[10px]',
  lg: 'min-h-12 px-5 py-3 text-base rounded-[10px]',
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
        'inline-flex items-center justify-center gap-2 font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:opacity-55',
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
        'rounded-[16px] border border-[var(--stone-border)] bg-[var(--stone-surface)] shadow-[0_1px_2px_rgba(31,27,22,0.05)]',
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
        'border-b border-[var(--stone-border)] px-5 py-4 sm:px-6',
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
        'text-lg font-medium tracking-tight text-[var(--foreground)]',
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
      className={cx('mt-1 text-sm leading-relaxed text-[var(--stone-secondary)]', className)}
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
    'border-[var(--stone-border)] bg-[var(--stone-elevated)] text-[var(--stone-secondary)]',
  pending: 'border-amber-700/20 bg-amber-50/80 text-amber-900',
  approved: 'border-[#14533c]/20 bg-[var(--stone-emerald-tint)] text-[var(--stone-emerald-strong)]',
  rejected: 'border-red-700/20 bg-red-50/80 text-red-900',
  suspended: 'border-red-700/30 bg-red-100/80 text-red-950',
};

export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium',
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
        className="text-sm font-medium text-[var(--foreground)]"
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
        <p role="alert" className="text-xs font-medium text-[var(--status-red)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const BASE_CONTROL_CLASSES =
  'w-full rounded-[10px] border bg-[var(--stone-surface)] px-3.5 text-base text-[var(--foreground)] placeholder:text-[var(--stone-muted)]/75 transition-[border-color,background-color] duration-150 disabled:cursor-not-allowed disabled:bg-[var(--stone-elevated)] disabled:opacity-75';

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
          : 'border-[var(--stone-border-strong)] focus:border-[var(--stone-emerald)]',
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
          : 'border-[var(--stone-border-strong)] focus:border-[var(--stone-emerald)]',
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
          : 'border-[var(--stone-border-strong)] focus:border-[var(--stone-emerald)]',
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f1b16]/50 p-4 backdrop-blur-[2px]"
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
          'w-full rounded-[16px] border border-[var(--stone-border)] bg-[var(--stone-surface)] shadow-[0_8px_24px_rgba(31,27,22,0.12)]',
          maxWidthClassName,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--stone-border)] px-5 py-4 sm:px-6">
          <div>
            <h2
              id={titleId}
              className="text-lg font-medium tracking-tight text-[var(--foreground)]"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-1 text-sm leading-relaxed text-[var(--stone-secondary)]"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[var(--stone-border)] bg-[var(--stone-surface)] text-[var(--stone-secondary)] transition-colors hover:bg-[var(--stone-elevated)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}

function QuartziteStrataMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[var(--stone-emerald)]"
    >
      <rect x="2" y="3" width="16" height="3.5" rx="1" fill="currentColor" opacity="0.35" />
      <rect x="2" y="8.25" width="16" height="3.5" rx="1" fill="currentColor" />
      <rect x="2" y="13.5" width="16" height="3.5" rx="1" fill="currentColor" opacity="0.65" />
    </svg>
  );
}

const NAV_LINKS = [
  { href: '/cadastro-empresa', label: 'Credenciar' },
  { href: '/painel', label: 'Painel' },
  { href: '/admin/empresas', label: 'Admin' },
] as const;

export function SiteHeader() {
  const pathname = usePathname() ?? '';

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--stone-border)] bg-[var(--background)]/92 backdrop-blur-sm">
      <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-2 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-10 items-center gap-2.5 rounded-[8px] py-1 text-[var(--foreground)] transition-colors hover:text-[var(--stone-emerald)]"
        >
          <QuartziteStrataMark />
          <span className="text-base font-medium tracking-tight">
            Pedras de São Thomé
          </span>
        </Link>

        <nav aria-label="Navegação principal" className="flex flex-wrap items-center gap-1 sm:gap-2">
          {NAV_LINKS.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cx(
                  'inline-flex min-h-9 items-center justify-center rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-[var(--stone-elevated)] text-[var(--foreground)]'
                    : 'text-[var(--stone-secondary)] hover:bg-[var(--stone-elevated)]/65 hover:text-[var(--foreground)]',
                )}
              >
                {item.label}
              </Link>
            );
          })}

          <Link
            href="/entrar"
            aria-current={pathname === '/entrar' ? 'page' : undefined}
            className="inline-flex min-h-9 items-center justify-center rounded-[8px] px-3 py-1.5 text-sm font-medium text-[var(--stone-secondary)] transition-colors hover:text-[var(--foreground)]"
          >
            Entrar
          </Link>

          <Link
            href="/verificar"
            aria-current={pathname.startsWith('/verificar') ? 'page' : undefined}
            className="ml-1 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--stone-emerald)] px-3.5 py-1.5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[var(--stone-emerald-strong)] active:scale-[0.98]"
          >
            <Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Verificar pedra</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
