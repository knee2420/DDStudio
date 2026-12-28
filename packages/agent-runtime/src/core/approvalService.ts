import type { Agreement, AgreementKind, FailureCode } from '../contract/run';

/**
 * 영속 대기 토큰(`Agreement`) 발급 · 조회 · 결정 서비스 (`agent-core/runtime/approval.py` 대응).
 */

export interface AgreementRepository {
  create(agreement: Agreement): Agreement;
  get(agreementId: string): Agreement | null;
  decide(agreementId: string, approved: boolean): Agreement | null;
  listPending(): readonly Agreement[];
  listAll(): readonly Agreement[];
}

export function createMemoryAgreementRepository(): AgreementRepository {
  const map = new Map<string, Agreement>();
  return {
    create(agreement) {
      map.set(agreement.agreementId, agreement);
      return agreement;
    },
    get(agreementId) {
      return map.get(agreementId) ?? null;
    },
    decide(agreementId, approved) {
      const existing = map.get(agreementId);
      if (!existing) return null;
      const updated: Agreement = {
        ...existing,
        status: approved ? 'approved' : 'rejected',
        decidedAt: new Date().toISOString(),
      };
      map.set(agreementId, updated);
      return updated;
    },
    listPending() {
      return [...map.values()].filter((a) => a.status === 'pending');
    },
    listAll() {
      return [...map.values()];
    },
  };
}

const KIND_BY_FAILURE: Readonly<Record<string, AgreementKind>> = {
  QUOTA_EXHAUSTED: 'configure_api',
  AUTH_EXPIRED: 'configure_api',
  FALLBACK_NOT_CONFIGURED: 'configure_api',
};

export interface ApprovalService {
  request(kind: AgreementKind, opts?: { readonly runId?: string | null; readonly docId?: string | null; readonly reason?: string }): Agreement;
  requestForFailure(
    failureCode: FailureCode | string | null | undefined,
    opts?: { readonly runId?: string | null; readonly docId?: string | null; readonly reason?: string },
  ): Agreement | null;
  get(agreementId: string): Agreement | null;
  decide(agreementId: string, approved: boolean): Agreement | null;
  listPending(): readonly Agreement[];
  listAll(): readonly Agreement[];
}

export function createApprovalService(repository: AgreementRepository = createMemoryAgreementRepository()): ApprovalService {
  let seq = 0;

  const request: ApprovalService['request'] = (kind, opts) => {
    seq += 1;
    const agreement: Agreement = {
      agreementId: `agr-${Date.now().toString(36)}-${seq}`,
      kind,
      status: 'pending',
      runId: opts?.runId ?? null,
      docId: opts?.docId ?? null,
      reason: opts?.reason ?? '',
      createdAt: new Date().toISOString(),
      decidedAt: null,
    };
    return repository.create(agreement);
  };

  return {
    request,

    requestForFailure(failureCode, opts) {
      if (!failureCode) return null;
      const kind = KIND_BY_FAILURE[failureCode];
      if (!kind) return null;
      return request(kind, opts);
    },

    get: (id) => repository.get(id),
    decide: (id, approved) => repository.decide(id, approved),
    listPending: () => repository.listPending(),
    listAll: () => repository.listAll(),
  };
}
