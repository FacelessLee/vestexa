// Real-time synchronization engine connecting browser localStorage with Supabase cloud database
// Guarantees cross-browser, cross-session consistency for balances, restrictions, and user accounts.

import {
  isSupabaseConfigured,
  fetchUsersFromSupabase,
  fetchAdminsFromSupabase,
  fetchTransactionsFromSupabase,
  fetchNotificationsFromSupabase,
  fetchInvestmentPlansFromSupabase,
  fetchUserInvestmentsFromSupabase,
  fetchWithdrawalsFromSupabase,
  fetchLoansFromSupabase,
  fetchBeneficiariesFromSupabase,
  fetchAppSettingsFromSupabase,
  fetchAdminAssignmentsFromSupabase,
  upsertUserInSupabase,
  createAdminInSupabase,
  deleteAdminInSupabase,
  upsertAdminAssignmentsInSupabase,
  createTransactionInSupabase,
  updateTransactionInSupabase,
  deleteTransactionInSupabase,
  upsertNotificationInSupabase,
  deleteNotificationInSupabase,
  upsertInvestmentPlanInSupabase,
  deleteInvestmentPlanInSupabase,
  upsertUserInvestmentInSupabase,
  upsertWithdrawalInSupabase,
  upsertLoanInSupabase,
  upsertBeneficiaryInSupabase,
  deleteBeneficiaryInSupabase,
  upsertAppSettingsInSupabase,
  updateUserBalanceInSupabase,
  updateTransferRestrictionInSupabase,
  restrictUsersInSupabase,
  liftUserRestrictionInSupabase,
  updateUserProfileInSupabase,
  initSupabaseRealtime,
} from './supabase';
import type {
  TransferRestriction,
  User,
  InvestmentPlan,
  UserInvestment,
  WithdrawalRequest,
  LoanApplication,
  Beneficiary,
  AppSettings,
} from './storage';

const API_BASE = '';

let eventSource: EventSource | null = null;
let isSyncing = false;
let hasInitialized = false;
let pendingWriteCount = 0;
let lastMutationAt = 0;
const pendingUserWriteUntil = new Map<string, number>();

const WRITE_LOCK_GRACE_MS = 2500;

function beginWrite(userIds?: string[]): void {
  pendingWriteCount++;
  lastMutationAt = Date.now();
  if (userIds) {
    const until = Date.now() + WRITE_LOCK_GRACE_MS;
    for (const id of userIds) {
      pendingUserWriteUntil.set(id, until);
    }
  }
}

function endWrite(userIds?: string[]): void {
  pendingWriteCount = Math.max(0, pendingWriteCount - 1);
  lastMutationAt = Date.now();
  if (userIds) {
    const until = Date.now() + 1500;
    for (const id of userIds) {
      pendingUserWriteUntil.set(id, until);
    }
  }
}

function isUserWritePending(userId: string): boolean {
  const until = pendingUserWriteUntil.get(userId);
  if (!until) return false;
  if (Date.now() > until) {
    pendingUserWriteUntil.delete(userId);
    return false;
  }
  return true;
}

function shouldSkipPollApply(): boolean {
  return pendingWriteCount > 0 || (Date.now() - lastMutationAt < WRITE_LOCK_GRACE_MS);
}

function isAdminTransaction(transaction: any): boolean {
  return transaction?.source === 'admin' ||
    (typeof transaction?.id === 'string' && transaction.id.startsWith('admin-'));
}

function getDeletedNotificationIds(): string[] {
  try {
    const raw = localStorage.getItem('vestexa_deleted_notifications');
    const ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.filter((id: unknown): id is string => typeof id === 'string') : [];
  } catch (error) {
    console.warn('[syncEngine] Failed to read notification deletion history:', error);
    return [];
  }
}

function rememberNotificationDeletion(notificationId: string): void {
  const ids = getDeletedNotificationIds();
  if (!ids.includes(notificationId)) {
    localStorage.setItem('vestexa_deleted_notifications', JSON.stringify([...ids, notificationId]));
  }
}

function getDeletedTransactionIds(): string[] {
  try {
    const raw = localStorage.getItem('vestexa_deleted_transactions');
    const ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.filter((id: unknown): id is string => typeof id === 'string') : [];
  } catch (error) {
    console.warn('[syncEngine] Failed to read transaction deletion history:', error);
    return [];
  }
}

function rememberTransactionDeletion(transactionId: string): void {
  try {
    const ids = getDeletedTransactionIds();
    if (!ids.includes(transactionId)) {
      localStorage.setItem('vestexa_deleted_transactions', JSON.stringify([...ids, transactionId]));
    }
  } catch (error) {
    console.warn('[syncEngine] Failed to retain transaction deletion:', error);
  }
}

// Preserve local-only User fields not present in Supabase users schema
const LOCAL_ONLY_USER_FIELDS: (keyof User)[] = [
  'lastName',
  'middleName',
  'secondaryCurrency',
  'referredBy',
  'referralLink',
  'isBanned',
  'banMessage',
  'bannedAt',
  'banExpiresAt',
  'minTransferAmount',
  'maxTransferAmount',
  'transferCodes',
  'notificationPreferences',
  'twoFactorCode',
  'twoFactorExpiresAt',
];

function mergeRemoteUserWithLocal(remoteUser: User, localUser?: User): User {
  if (!localUser) return remoteUser;
  const merged: any = { ...remoteUser };
  for (const field of LOCAL_ONLY_USER_FIELDS) {
    if (merged[field] === undefined && localUser[field] !== undefined) {
      merged[field] = localUser[field];
    }
  }
  return merged as User;
}

// ─── Direct API Calls ───

export async function fetchServerStorage(): Promise<any | null> {
  // 1. Supabase Cloud Database is authoritative when configured
  if (isSupabaseConfigured) {
    try {
      const [
        supabaseUsers,
        supabaseAdmins,
        adminAssignments,
        supabaseTransactions,
        supabaseNotifications,
        supabasePlans,
        supabaseUserInvestments,
        supabaseWithdrawals,
        supabaseLoans,
        supabaseBeneficiaries,
        supabaseAppSettings,
      ] = await Promise.all([
        fetchUsersFromSupabase(),
        fetchAdminsFromSupabase(),
        fetchAdminAssignmentsFromSupabase(),
        fetchTransactionsFromSupabase(),
        fetchNotificationsFromSupabase(),
        fetchInvestmentPlansFromSupabase(),
        fetchUserInvestmentsFromSupabase(),
        fetchWithdrawalsFromSupabase(),
        fetchLoansFromSupabase(),
        fetchBeneficiariesFromSupabase(),
        fetchAppSettingsFromSupabase(),
      ]);

      const result: Record<string, any> = {};

      if (supabaseUsers !== null) {
        result.users = supabaseUsers;
      }

      if (supabaseAdmins !== null) {
        result.admins = supabaseAdmins.map((a) => ({
          ...a,
          assignedUserIds:
            adminAssignments && Array.isArray(adminAssignments[a.id])
              ? adminAssignments[a.id]
              : a.assignedUserIds || [],
        }));
      }

      if (supabaseTransactions !== null) {
        const deletedTxnIds = new Set(getDeletedTransactionIds());
        result.transactions = supabaseTransactions
          .filter(isAdminTransaction)
          .filter((t) => !deletedTxnIds.has(t.id));
      }

      if (supabaseNotifications !== null) {
        const deletedNotifIds = new Set(getDeletedNotificationIds());
        result.notifications = supabaseNotifications.filter((n) => !deletedNotifIds.has(n.id));
      }

      if (supabasePlans !== null && supabasePlans.length > 0) {
        result.investmentPlans = supabasePlans;
      }

      if (supabaseUserInvestments !== null) {
        result.userInvestments = supabaseUserInvestments;
      }

      if (supabaseWithdrawals !== null) {
        result.withdrawals = supabaseWithdrawals;
      }

      if (supabaseLoans !== null) {
        result.loans = supabaseLoans;
      }

      if (supabaseBeneficiaries !== null) {
        result.beneficiaries = supabaseBeneficiaries;
      }

      if (supabaseAppSettings !== null) {
        result.appSettings = supabaseAppSettings;
      }

      return Object.keys(result).length > 0 ? result : null;
    } catch (err) {
      console.warn('[syncEngine] Supabase fetchServerStorage error:', err);
      return null;
    }
  }

  // 2. Fallback to local server API only when Supabase is not configured
  try {
    const res = await fetch(`${API_BASE}/api/storage`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    });
    if (!res.ok) return null;
    const serverData = await res.json();
    return {
      ...serverData,
      transactions: Array.isArray(serverData.transactions)
        ? serverData.transactions.filter(isAdminTransaction)
        : [],
    };
  } catch {
    return null;
  }
}

export async function pushUpsertUser(user: User): Promise<boolean> {
  beginWrite([user.id]);
  try {
    if (isSupabaseConfigured) {
      return await upsertUserInSupabase(user);
    }
    const res = await fetch(`${API_BASE}/api/storage/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ users: JSON.parse(localStorage.getItem('vestexa_users') || '[]') }),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    endWrite([user.id]);
  }
}

export async function pushBalanceUpdate(userId: string, balance: number): Promise<boolean> {
  beginWrite([userId]);
  try {
    if (isSupabaseConfigured) {
      return await updateUserBalanceInSupabase(userId, balance);
    }
    const res = await fetch(`${API_BASE}/api/users/update-balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, balance }),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    endWrite([userId]);
  }
}

export async function pushRestriction(
  userIds: string[],
  header: string,
  reason: string,
  restrictedBy?: string
): Promise<boolean> {
  beginWrite(userIds);
  try {
    if (isSupabaseConfigured) {
      return await restrictUsersInSupabase(userIds, header, reason, restrictedBy);
    }
    const res = await fetch(`${API_BASE}/api/users/restrict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds, header, reason, restrictedBy }),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    endWrite(userIds);
  }
}

export async function pushLiftRestriction(userIds: string[] | string): Promise<boolean> {
  const list = Array.isArray(userIds) ? userIds : [userIds];
  beginWrite(list);
  try {
    if (isSupabaseConfigured) {
      return await liftUserRestrictionInSupabase(list);
    }
    const res = await fetch(`${API_BASE}/api/users/lift-restriction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: list }),
    });
    return res.ok;
  } catch (error) {
    console.warn('[syncEngine] Lift restriction error:', error);
    return false;
  } finally {
    endWrite(list);
  }
}

export async function pushTransferRestriction(
  userIds: string[],
  restriction: TransferRestriction | null
): Promise<boolean> {
  beginWrite(userIds);
  try {
    if (isSupabaseConfigured) {
      return await updateTransferRestrictionInSupabase(userIds, restriction);
    }
    const response = await fetch(`${API_BASE}/api/users/transfer-restriction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds, restriction }),
    });
    return response.ok;
  } catch (error) {
    console.warn('[syncEngine] Transfer restriction sync failed:', error);
    return false;
  } finally {
    endWrite(userIds);
  }
}

export async function pushUserProfile(
  userId: string,
  profileData: any,
  fallbackFullUser?: User
): Promise<boolean> {
  beginWrite([userId]);
  try {
    if (isSupabaseConfigured) {
      return await updateUserProfileInSupabase(userId, profileData, fallbackFullUser);
    }
    const res = await fetch(`${API_BASE}/api/users/update-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, profileData }),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    endWrite([userId]);
  }
}

export async function pushFullSync(data: Record<string, any>): Promise<boolean> {
  if (isSupabaseConfigured) {
    return true;
  }
  try {
    const res = await fetch(`${API_BASE}/api/storage/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushAdmin(admin: any): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await createAdminInSupabase(admin);
    }
    const raw = localStorage.getItem('vestexa_admins');
    const admins = raw ? JSON.parse(raw) : [admin];
    return await pushFullSync({ admins });
  } finally {
    endWrite();
  }
}

export async function pushDeleteAdmin(adminId: string): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await deleteAdminInSupabase(adminId);
    }
    const raw = localStorage.getItem('vestexa_admins');
    const admins = raw ? JSON.parse(raw).filter((a: any) => a.id !== adminId) : [];
    return await pushFullSync({ admins });
  } finally {
    endWrite();
  }
}

export async function pushAdminAssignments(admins: any[]): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      const assignments: Record<string, string[]> = {};
      for (const a of admins) {
        if (a?.id && Array.isArray(a.assignedUserIds)) {
          assignments[a.id] = a.assignedUserIds;
        }
      }
      return await upsertAdminAssignmentsInSupabase(assignments);
    }
    return await pushFullSync({ admins });
  } finally {
    endWrite();
  }
}

export async function pushInvestmentPlan(plan: InvestmentPlan): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertInvestmentPlanInSupabase(plan);
    }
    const plans = JSON.parse(localStorage.getItem('vestexa_investment_plans') || '[]');
    return await pushFullSync({ investmentPlans: plans });
  } finally {
    endWrite();
  }
}

export async function pushDeleteInvestmentPlan(planId: string): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await deleteInvestmentPlanInSupabase(planId);
    }
    const plans = JSON.parse(localStorage.getItem('vestexa_investment_plans') || '[]');
    return await pushFullSync({ investmentPlans: plans });
  } finally {
    endWrite();
  }
}

export async function pushUserInvestment(inv: UserInvestment): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertUserInvestmentInSupabase(inv);
    }
    const list = JSON.parse(localStorage.getItem('vestexa_user_investments') || '[]');
    return await pushFullSync({ userInvestments: list });
  } finally {
    endWrite();
  }
}

export async function pushWithdrawal(w: WithdrawalRequest): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertWithdrawalInSupabase(w);
    }
    const list = JSON.parse(localStorage.getItem('vestexa_withdrawals') || '[]');
    return await pushFullSync({ withdrawals: list });
  } finally {
    endWrite();
  }
}

export async function pushLoan(loan: LoanApplication): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertLoanInSupabase(loan);
    }
    const list = JSON.parse(localStorage.getItem('vestexa_loans') || '[]');
    return await pushFullSync({ loans: list });
  } finally {
    endWrite();
  }
}

export async function pushBeneficiary(b: Beneficiary): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertBeneficiaryInSupabase(b);
    }
    const list = JSON.parse(localStorage.getItem('vestexa_beneficiaries') || '[]');
    return await pushFullSync({ beneficiaries: list });
  } finally {
    endWrite();
  }
}

export async function pushDeleteBeneficiary(beneficiaryId: string): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await deleteBeneficiaryInSupabase(beneficiaryId);
    }
    const list = JSON.parse(localStorage.getItem('vestexa_beneficiaries') || '[]');
    return await pushFullSync({ beneficiaries: list });
  } finally {
    endWrite();
  }
}

export async function pushAppSettings(settings: AppSettings): Promise<boolean> {
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertAppSettingsInSupabase(settings);
    }
    return await pushFullSync({ appSettings: settings });
  } finally {
    endWrite();
  }
}

export async function pushTransaction(txn: any): Promise<boolean> {
  if (!isAdminTransaction(txn)) return true;
  if (getDeletedTransactionIds().includes(txn.id)) return false;
  beginWrite();
  try {
    return isSupabaseConfigured
      ? await createTransactionInSupabase(txn)
      : await pushTransactionToServer(txn);
  } finally {
    endWrite();
  }
}

export async function pushUpdateTransaction(txn: any): Promise<boolean> {
  if (!isAdminTransaction(txn)) return true;
  if (getDeletedTransactionIds().includes(txn.id)) return false;
  beginWrite();
  try {
    return isSupabaseConfigured
      ? await updateTransactionInSupabase(txn)
      : await pushTransactionToServer(txn);
  } finally {
    endWrite();
  }
}

export async function pushDeleteTransaction(txnId: string): Promise<boolean> {
  beginWrite();
  try {
    const synced = isSupabaseConfigured
      ? await deleteTransactionInSupabase(txnId)
      : await pushTransactionDeletionToServer(txnId);
    if (synced) rememberTransactionDeletion(txnId);
    return synced;
  } finally {
    endWrite();
  }
}

async function pushTransactionToServer(transaction: any): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/api/transactions/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transaction }),
    });
    if (!response.ok) console.warn('[syncEngine] Server transaction sync failed:', response.status);
    return response.ok;
  } catch (error) {
    console.warn('[syncEngine] Server transaction sync error:', error);
    return false;
  }
}

async function pushTransactionDeletionToServer(transactionId: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/api/transactions/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionId }),
    });
    if (!response.ok) console.warn('[syncEngine] Server transaction deletion failed:', response.status);
    return response.ok;
  } catch (error) {
    console.warn('[syncEngine] Server transaction deletion error:', error);
    return false;
  }
}

export async function pushNotification(notification: any): Promise<boolean> {
  if (getDeletedNotificationIds().includes(notification.id)) return false;
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await upsertNotificationInSupabase(notification);
    }
    const res = await fetch(`${API_BASE}/api/notifications/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notification }),
    });
    return res.ok;
  } catch (error) {
    console.warn('[syncEngine] Notification sync error:', error);
    return false;
  } finally {
    endWrite();
  }
}

export async function pushDeleteNotification(notificationId: string): Promise<boolean> {
  rememberNotificationDeletion(notificationId);
  beginWrite();
  try {
    if (isSupabaseConfigured) {
      return await deleteNotificationInSupabase(notificationId);
    }
    const res = await fetch(`${API_BASE}/api/notifications/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notificationId }),
    });
    return res.ok;
  } catch (error) {
    console.warn('[syncEngine] Notification deletion error:', error);
    return false;
  } finally {
    endWrite();
  }
}

// ─── Local Storage Reconciliation ───

export function applyServerStorageToLocal(serverData: any): void {
  if (!serverData || typeof serverData !== 'object') return;

  try {
    if (Array.isArray(serverData.users)) {
      let localUsers: User[] = [];
      try {
        const rawLocal = localStorage.getItem('vestexa_users');
        if (rawLocal) localUsers = JSON.parse(rawLocal);
      } catch {
        localUsers = [];
      }
      const localUserMap = new Map<string, User>(localUsers.map((u) => [u.id, u]));

      const mergedUsers = serverData.users.map((remoteUser: User) => {
        const localUser = localUserMap.get(remoteUser.id);
        if (isUserWritePending(remoteUser.id) && localUser) {
          return localUser;
        }
        return mergeRemoteUserWithLocal(remoteUser, localUser);
      });

      // Keep any locally created user whose write is still in flight
      const remoteIds = new Set(serverData.users.map((u: User) => u.id));
      for (const localUser of localUsers) {
        if (!remoteIds.has(localUser.id) && isUserWritePending(localUser.id)) {
          mergedUsers.push(localUser);
        }
      }

      localStorage.setItem('vestexa_users', JSON.stringify(mergedUsers));

      // Synchronize active current user session if present
      const rawCurrent = localStorage.getItem('vestexa_current_user');
      if (rawCurrent) {
        const current = JSON.parse(rawCurrent);
        if (current && current.id) {
          const fresh = mergedUsers.find((u: User) => u.id === current.id);
          if (fresh) {
            localStorage.setItem(
              'vestexa_current_user',
              JSON.stringify({
                ...fresh,
                pinstatus: current.pinstatus !== undefined ? current.pinstatus : fresh.pinstatus,
              })
            );
          }
        }
      }
    }

    if (Array.isArray(serverData.admins) && serverData.admins.length > 0) {
      const rawCurrentAdmins = localStorage.getItem('vestexa_admins');
      let localAdmins: any[] = [];
      try {
        if (rawCurrentAdmins) localAdmins = JSON.parse(rawCurrentAdmins);
      } catch {
        localAdmins = [];
      }

      const localByEmail = new Map<string, any>();
      for (const la of localAdmins) {
        if (la && la.email) {
          localByEmail.set(la.email.toLowerCase().trim(), la);
        }
      }

      const mergedAdmins = serverData.admins.map((sa: any) => {
        const key = (sa.email || '').toLowerCase().trim();
        const la = localByEmail.get(key);
        if (
          la &&
          Array.isArray(la.assignedUserIds) &&
          la.assignedUserIds.length > 0 &&
          (!sa.assignedUserIds || sa.assignedUserIds.length === 0)
        ) {
          return { ...sa, assignedUserIds: la.assignedUserIds };
        }
        return sa;
      });

      localStorage.setItem('vestexa_admins', JSON.stringify(mergedAdmins));
      window.dispatchEvent(new CustomEvent('vestexa_admins_updated', { detail: { admins: mergedAdmins } }));
    }

    if (Array.isArray(serverData.transactions)) {
      const merged = serverData.transactions.filter(isAdminTransaction).sort((a: any, b: any) => {
        const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
        const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
        if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) return timeB - timeA;
        const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return createdB - createdA;
      });
      localStorage.setItem('vestexa_transactions', JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('vestexa_transactions_updated', { detail: { transactions: merged } }));
    }

    if (Array.isArray(serverData.investmentPlans)) {
      localStorage.setItem('vestexa_investment_plans', JSON.stringify(serverData.investmentPlans));
    }
    if (Array.isArray(serverData.userInvestments)) {
      localStorage.setItem('vestexa_user_investments', JSON.stringify(serverData.userInvestments));
    }
    if (Array.isArray(serverData.withdrawals)) {
      localStorage.setItem('vestexa_withdrawals', JSON.stringify(serverData.withdrawals));
    }

    if (Array.isArray(serverData.notifications)) {
      const deletedNotificationIds = new Set(getDeletedNotificationIds());
      const filtered = serverData.notifications.filter(
        (n: any) => n?.id && !deletedNotificationIds.has(n.id)
      );
      localStorage.setItem('vestexa_notifications', JSON.stringify(filtered));
      window.dispatchEvent(new CustomEvent('vestexa_notifications_updated', { detail: { notifications: filtered } }));
    }

    if (Array.isArray(serverData.loans)) {
      localStorage.setItem('vestexa_loans', JSON.stringify(serverData.loans));
    }
    if (Array.isArray(serverData.beneficiaries)) {
      localStorage.setItem('vestexa_beneficiaries', JSON.stringify(serverData.beneficiaries));
    }
    if (serverData.appSettings) {
      localStorage.setItem('vestexa_app_settings', JSON.stringify(serverData.appSettings));
    }

    localStorage.setItem('vestexa_seeded_v3', 'true');

    window.dispatchEvent(new CustomEvent('vestexa_user_updated', { detail: { source: 'server_sync' } }));
    window.dispatchEvent(new CustomEvent('storage'));
  } catch (e) {
    console.error('[syncEngine] Error applying server storage to local:', e);
  }
}

// ─── Real-Time Push Stream (Supabase WebSockets + Local Server SSE Fallback) ───

export function initRealtimeSync(): void {
  if (typeof window === 'undefined') return;

  // 1. Pull initial master state from Supabase or server immediately
  fetchServerStorage().then((data) => {
    if (data && !shouldSkipPollApply()) {
      applyServerStorageToLocal(data);
    }
  });

  if (hasInitialized) return;
  hasInitialized = true;

  // 2. Subscribe to Supabase Native WebSockets for instant cross-device live sync
  if (isSupabaseConfigured) {
    try {
      initSupabaseRealtime(
        (updatedUser) => {
          if (isUserWritePending(updatedUser.id)) return;
          const rawUsers = localStorage.getItem('vestexa_users');
          const users: User[] = rawUsers ? JSON.parse(rawUsers) : [];
          const idx = users.findIndex((u) => u.id === updatedUser.id);
          const mergedUser = idx !== -1
            ? mergeRemoteUserWithLocal(updatedUser, users[idx])
            : updatedUser;

          if (idx !== -1) {
            users[idx] = mergedUser;
          } else {
            users.push(mergedUser);
          }
          localStorage.setItem('vestexa_users', JSON.stringify(users));

          const rawCurrent = localStorage.getItem('vestexa_current_user');
          if (rawCurrent) {
            const current = JSON.parse(rawCurrent);
            if (current.id === mergedUser.id) {
              localStorage.setItem(
                'vestexa_current_user',
                JSON.stringify({
                  ...mergedUser,
                  pinstatus: current.pinstatus !== undefined ? current.pinstatus : mergedUser.pinstatus,
                })
              );
            }
          }
          window.dispatchEvent(
            new CustomEvent('vestexa_user_updated', { detail: { userId: mergedUser.id, user: mergedUser } })
          );
          window.dispatchEvent(new CustomEvent('storage'));
        },
        (updatedAdmin, eventType) => {
          const rawAdmins = localStorage.getItem('vestexa_admins');
          let admins = rawAdmins ? JSON.parse(rawAdmins) : [];
          if (eventType === 'DELETE') {
            admins = admins.filter(
              (a: any) => a.id !== updatedAdmin.id && a.email.toLowerCase().trim() !== updatedAdmin.email.toLowerCase().trim()
            );
          } else {
            const idx = admins.findIndex(
              (a: any) => a.id === updatedAdmin.id || a.email.toLowerCase().trim() === updatedAdmin.email.toLowerCase().trim()
            );
            if (idx !== -1) {
              admins[idx] = { ...admins[idx], ...updatedAdmin };
            } else {
              admins.push(updatedAdmin);
            }
          }
          localStorage.setItem('vestexa_admins', JSON.stringify(admins));
          window.dispatchEvent(new CustomEvent('vestexa_admins_updated', { detail: { admin: updatedAdmin } }));
          window.dispatchEvent(new CustomEvent('storage'));
        },
        (updatedTxn, eventType) => {
          const rawTxns = localStorage.getItem('vestexa_transactions');
          let txns = rawTxns ? JSON.parse(rawTxns) : [];
          if (eventType === 'DELETE') {
            rememberTransactionDeletion(updatedTxn.id);
            txns = txns.filter((t: any) => t.id !== updatedTxn.id);
          } else if (!isAdminTransaction(updatedTxn)) {
            txns = txns.filter((t: any) => t.id !== updatedTxn.id);
          } else {
            if (getDeletedTransactionIds().includes(updatedTxn.id)) return;
            const idx = txns.findIndex((t: any) => t.id === updatedTxn.id);
            if (idx !== -1) {
              const localDate = new Date(txns[idx].updatedAt || txns[idx].createdAt).getTime();
              const remoteDate = new Date(updatedTxn.updatedAt || updatedTxn.createdAt).getTime();
              if (!Number.isFinite(localDate) || !Number.isFinite(remoteDate) || remoteDate >= localDate) {
                txns[idx] = { ...txns[idx], ...updatedTxn };
              }
            } else {
              txns.unshift(updatedTxn);
            }
          }
          txns.sort((a: any, b: any) => {
            const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
            const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
            if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
              return timeB - timeA;
            }
            const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return createdB - createdA;
          });
          localStorage.setItem('vestexa_transactions', JSON.stringify(txns));
          window.dispatchEvent(new CustomEvent('vestexa_transactions_updated', { detail: { transaction: updatedTxn, transactions: txns, eventType } }));
          window.dispatchEvent(new CustomEvent('storage'));
        },
        (updatedNotification, eventType) => {
          const rawNotifications = localStorage.getItem('vestexa_notifications');
          const notifications = rawNotifications ? JSON.parse(rawNotifications) : [];
          let updatedNotifications;
          if (eventType === 'DELETE') {
            rememberNotificationDeletion(updatedNotification.id);
            updatedNotifications = notifications.filter((notification: any) => notification.id !== updatedNotification.id);
          } else {
            if (getDeletedNotificationIds().includes(updatedNotification.id)) return;
            const index = notifications.findIndex((notification: any) => notification.id === updatedNotification.id);
            if (index === -1) {
              updatedNotifications = [updatedNotification, ...notifications];
            } else {
              const localDate = new Date(notifications[index].updatedAt || notifications[index].createdAt).getTime();
              const remoteDate = new Date(updatedNotification.updatedAt || updatedNotification.createdAt).getTime();
              updatedNotifications = [...notifications];
              if (!Number.isFinite(localDate) || !Number.isFinite(remoteDate) || remoteDate >= localDate) {
                updatedNotifications[index] = updatedNotification;
              }
            }
          }
          localStorage.setItem('vestexa_notifications', JSON.stringify(updatedNotifications));
          window.dispatchEvent(new CustomEvent('vestexa_notifications_updated', {
            detail: { notification: updatedNotification, deletedId: eventType === 'DELETE' ? updatedNotification.id : undefined, notifications: updatedNotifications },
          }));
          window.dispatchEvent(new CustomEvent('storage'));
        }
      );
    } catch (e) {
      console.warn('[syncEngine] Error setting up Supabase Realtime:', e);
    }
  } else {
    // 3. Fallback EventSource for local Vite dev server SSE ONLY when Supabase is not configured
    const connectSSE = () => {
      if (typeof EventSource === 'undefined') return;
      try {
        if (eventSource) {
          eventSource.close();
        }
        eventSource = new EventSource('/api/storage/events');
        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'connected') return;
            if (data.type === 'user_updated' || data.type === 'storage_synced' || data.type === 'notification_updated' || data.type === 'transaction_updated' || data.type === 'balance_updated' || data.type === 'restriction_updated' || data.type === 'transfer_restriction_updated') {
              fetchServerStorage().then((latest) => {
                if (latest && !shouldSkipPollApply()) applyServerStorageToLocal(latest);
              });
            }
          } catch {
            // ignore
          }
        };
        eventSource.onerror = () => {
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          setTimeout(connectSSE, 4000);
        };
      } catch {
        // ignore
      }
    };
    connectSSE();
  }

  // 4. Background polling fallback (every 5s), skipping while writes are in flight
  setInterval(() => {
    if (document.visibilityState === 'visible' && !isSyncing && !shouldSkipPollApply()) {
      isSyncing = true;
      fetchServerStorage()
        .then((latest) => {
          isSyncing = false;
          if (latest && !shouldSkipPollApply()) {
            applyServerStorageToLocal(latest);
          }
        })
        .catch(() => {
          isSyncing = false;
        });
    }
  }, 5000);
}
