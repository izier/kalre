import { createHash, randomUUID } from 'node:crypto';
import type { KalreRepository } from '../db/repository.js';
import type { ActivityLog, FoodLog } from '../types/domain.js';

export type QuickLogKind = 'food' | 'activity';
export type QuickLogDraft = { kind: 'food'; logs: Omit<FoodLog, 'id'>[] } |
  { kind: 'activity'; log: Omit<ActivityLog, 'id'> };
export type QuickLogReceipt = { kind: 'food'; logs: FoodLog[] } | { kind: 'activity'; log: ActivityLog };
export type QuickLogRecord = { fingerprint: string } & (
  { state: 'waiting' } |
  { state: 'processing'; attempt: string; until: number } |
  { state: 'ready'; draft: QuickLogDraft } |
  { state: 'saved'; kind: QuickLogKind; ids: string[] } |
  { state: 'removed' }
);

export type QuickLogStatus = { state: 'missing' | 'processing' | 'retry' | 'removed' } |
  { state: 'saved'; receipt: QuickLogReceipt };
export interface QuickLogChange<T> {
  value: T;
  record?: QuickLogRecord;
  create?: QuickLogReceipt;
  remove?: true;
}

type QuickLogProblem = 'conflict' | 'processing' | 'removed';
export class QuickLogError extends Error {
  constructor(readonly problem: QuickLogProblem) { super(problem); }
}

// The operation prefix makes the same client UUID independent across meal and workout saves.
export const quickLogKey = (kind: QuickLogKind, id: string) => `${kind}-${id}`;
export const quickLogFingerprint = (payload: unknown[]) =>
  createHash('sha256').update(JSON.stringify(payload)).digest('hex');
const leaseMs = 2 * 60_000;

function makeReceipt(key: string, draft: QuickLogDraft): QuickLogReceipt {
  // Use a fixed length key so appending an item index cannot collide with another request.
  const id = 'ql-' + createHash('sha256').update(key).digest('hex');
  return draft.kind === 'food'
    ? { kind: draft.kind, logs: draft.logs.map((log, index) => ({ ...log, id: `${id}-${index}` })) }
    : { kind: draft.kind, log: { ...draft.log, id } };
}

export async function quickLogStatus(repo: KalreRepository, owner: string, key: string): Promise<QuickLogStatus> {
  return await repo.transactQuickLog<QuickLogStatus>(owner, key, (record, receipt) => {
    if (!record) return { value: { state: 'missing' } };
    if (receipt) return { value: { state: 'saved', receipt } };
    if (record.state === 'removed' || record.state === 'saved') return { value: { state: 'removed' } };
    return { value: { state: record.state === 'processing' && record.until > Date.now() ? 'processing' : 'retry' } };
  }) ?? { state: 'missing' };
}

export async function saveQuickLog(repo: KalreRepository, owner: string, key: string, fingerprint: string,
  analyze: () => Promise<QuickLogDraft>): Promise<{ receipt: QuickLogReceipt; created: boolean }> {
  const attempt = randomUUID();
  const started = await repo.transactQuickLog(owner, key, (record, receipt): QuickLogChange<'analyze' | 'commit'> => {
    if (record && record.fingerprint !== fingerprint) throw new QuickLogError('conflict');
    if (record?.state === 'removed' || (record?.state === 'saved' && !receipt)) throw new QuickLogError('removed');
    if (record?.state === 'processing' && record.until > Date.now()) throw new QuickLogError('processing');
    if (record?.state === 'ready' || receipt) return { value: 'commit' };
    return { value: 'analyze', record: { fingerprint, state: 'processing', attempt, until: Date.now() + leaseMs } };
  });
  if (!started) throw new QuickLogError('removed');
  if (started === 'analyze') {
    try {
      // Providers are only called after a claim and outside the transaction.
      const draft = await analyze();
      if (draft.kind === 'food' && (draft.logs.length < 1 || draft.logs.length > 4)) {
        throw new Error('Invalid number of meals in a quick log');
      }
      const staged = await repo.transactQuickLog(owner, key, (record) => {
        if (record?.state !== 'processing' || record.attempt !== attempt) throw new QuickLogError('processing');
        return { value: true, record: { fingerprint, state: 'ready', draft } };
      });
      if (!staged) throw new QuickLogError('removed');
    } catch (error) {
      await repo.transactQuickLog(owner, key, (record) =>
        record?.state === 'processing' && record.attempt === attempt
          ? { value: true, record: { fingerprint, state: 'waiting' } } : { value: false }
      ).catch(() => {});
      throw error;
    }
  }
  const committed = await repo.transactQuickLog(owner, key, (record, existing) => {
    if (existing) return { value: { receipt: existing, created: false } };
    if (!record || record.state === 'removed' || record.state === 'saved') throw new QuickLogError('removed');
    if (record.state !== 'ready') throw new QuickLogError('processing');
    const receipt = makeReceipt(key, record.draft);
    const ids = receipt.kind === 'food' ? receipt.logs.map(({ id }) => id) : [receipt.log.id];
    return { value: { receipt, created: true }, create: receipt,
      record: { fingerprint, state: 'saved', kind: receipt.kind, ids } };
  });
  if (!committed) throw new QuickLogError('removed');
  return committed;
}

export async function undoQuickFood(repo: KalreRepository, owner: string, key: string, expected: { id: string; revision: number }[]) {
  return repo.transactQuickLog(owner, key, (record, receipt) => {
    if (record?.state === 'removed') return { value: true };
    if (record?.state !== 'saved' || receipt?.kind !== 'food' || receipt.logs.length < 2) throw new QuickLogError('removed');
    if (receipt.logs.length !== expected.length || receipt.logs.some((log, index) =>
      expected[index].id !== log.id || expected[index].revision !== (log.revision ?? 0)
    )) throw new QuickLogError('conflict');
    return { value: true, remove: true, record: { fingerprint: record.fingerprint, state: 'removed' } };
  });
}
