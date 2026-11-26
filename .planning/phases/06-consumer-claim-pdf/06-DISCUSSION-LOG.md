# Phase 6: Consumer Delivery Claim, Anti-Cloning Alerts & Origin Certificate PDF - Discussion Log

**Date:** 2026-11-26
**Mode:** `/gsd-autonomous` Smart Discuss

## Questions & Decisions

### 1. [Arquitetura — difícil de reverter] Ciclo de vida do PIN de reivindicação (`CLAIM-01`)
- **Decision:** PIN numérico de 6 dígitos com reemissão e cancelamento antes do claim (beneficiamento, distribuidora ou loja em lote filho `depth >= 1`; bloqueio permanente após o claim).

### 2. [Arquitetura — difícil de reverter] Estratégia de geração de PDF (`CLAIM-04`)
- **Decision:** Geração server-side via `pdf-lib` em `GET /api/public/certificate-pdf/[code]` retornando `application/pdf` com `Cache-Control: no-store`.

### 3. [Produto/UX] Fluxo de liberação para entrega pelos vendedores B2B
- **Decision:** Rota dedicada `/painel/entregas` + atalho no card do lote em `/painel/transferir`, ativando o card da Loja no `/painel`.

### 4. [Produto/UX] Dados solicitados ao consumidor final na reivindicação
- **Decision:** Apenas PIN de Entrega + verificação Turnstile (zero dados pessoais em `consumer_claims`).
