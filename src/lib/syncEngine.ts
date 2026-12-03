// Real-time synchronization engine connecting browser localStorage with Supabase cloud database
// Guarantees cross-browser, cross-session consistency for balances, restrictions, and user accounts.

import {
  isSupabaseConfigured,
  fetchUsersFromSupabase,
  fetchAdminsFromSupabase,
  fetchTransactionsFromSupabase,
  fetchNotificationsFromSupabase,
  createAdminInSupabase,
  deleteAdminInSupabase,
  createTransactionInSupabase,
  updateTransactionInSupabase,
  deleteTransactionInSupabase,
  upsertNotificationInSupabase,
  deleteNotificationInSupabase,
  updateUserBalanceInSupabase,
  updateTransferRestrictionInSupabase,
  restrictUsersInSupabase,
  liftUserRestrictionInSupabase,
  updateUserProfileInSupabase,
  initSupabaseRealtime,
} from './supabase';
import type { TransferRestriction } from './storage';

const API_BASE = '';

let eventSource: EventSource | null = null;
let isSyncing = false;
let hasInitialized = false;
const notificationDeletionSyncAt = new Map<string, number>();
const transactionDeletionSyncAt = new Map<string, number>();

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
  const ids = getDeletedTransactionIds();
  if (!ids.includes(transactionId)) {
    localStorage.setItem('vestexa_deleted_transactions', JSON.stringify([...ids, transactionId]));
  }
}

// ─── Direct API Calls ───

export async function fetchServerStorage(): Promise<any | null> {
  // 1. Prioritize Supabase Cloud Database
  if (isSupabaseConfigured) {
    try {
      const [supabaseUsers, supabaseAdmins, supabaseTransactions, supabaseNotifications, serverStorage] = await Promise.all([
        fetchUsersFromSupabase(),
        fetchAdminsFromSupabase(),
        fetchTransactionsFromSupabase(),
        fetchNotificationsFromSupabase(),
        fetch(`${API_BASE}/api/storage`, { headers: { Accept: 'application/json' } })
          .then(async response => response.ok ? response.json() : null)
          .catch(() => null),
      ]);
      const result: Record<string, any> = {};
      if (supabaseUsers && supabaseUsers.length > 0) {
        result.users = supabaseUsers;
      }
      if (supabaseAdmins && supabaseAdmins.length > 0) {
        result.admins = supabaseAdmins;
      }
      const deletedTransactionIds = Array.isArray(serverStorage?.deletedTransactionIds)
        ? serverStorage.deletedTransactionIds
        : [];
      result.deletedTransactionIds = deletedTransactionIds;
      const deletedTransactionSet = new Set(deletedTransactionIds);
      const serverTransactions = Array.isArray(serverStorage?.transactions) ? serverStorage.transactions : [];
      const serverTransactionMap = new Map<string, any>(
        serverTransactions.map((transaction: any) => [transaction.id, transaction])
      );
      const remoteTransactionMap = new Map<string, any>();
      const transactionTimestamp = (transaction: any) => {
        const time = new Date(transaction.updatedAt || transaction.createdAt || 0).getTime();
        return Number.isNaN(time) ? 0 : time;
      };
      for (const transaction of [...(supabaseTransactions || []), ...serverTransactions]) {
        if (!transaction?.id || deletedTransactionSet.has(transaction.id)) continue;
        const current = remoteTransactionMap.get(transaction.id);
        if (!current || transactionTimestamp(transaction) >= transactionTimestamp(current)) {
          remoteTransactionMap.set(transaction.id, transaction);
        }
      }
      if (remoteTransactionMap.size > 0) {
        result.transactions = Array.from(remoteTransactionMap.values());
        const cloudTransactionMap = new Map<string, any>(
          (supabaseTransactions || []).map(transaction => [transaction.id, transaction])
        );
        for (const transaction of remoteTransactionMap.values()) {
          const cloudTransaction = cloudTransactionMap.get(transaction.id);
          if (!cloudTransaction || transactionTimestamp(transaction) > transactionTimestamp(cloudTransaction)) {
            createTransactionInSupabase(transaction).catch(error => {
              console.warn('[syncEngine] Failed to migrate retained transaction to Supabase:', error);
            });
          }
          const serverTransaction = serverTransactionMap.get(transaction.id);
          if (serverStorage && (!serverTransaction || transactionTimestamp(transaction) > transactionTimestamp(serverTransaction))) {
            pushTransactionToServer(transaction).catch(error => {
              console.warn('[syncEngine] Failed to migrate retained transaction to server storage:', error);
            });
          }
        }
      } else {
        const rawLocal = localStorage.getItem('vestexa_transactions');
        let localTxns: any[] = [];
        try {
          if (rawLocal) localTxns = JSON.parse(rawLocal);
        } catch {
          console.warn('[syncEngine] Local transaction data is not valid JSON.');
        }
        const retainedLocalTransactions = localTxns.filter(transaction => !deletedTransactionSet.has(transaction.id));
        if (retainedLocalTransactions.length > 0) {
          retainedLocalTransactions.forEach(transaction => {
            pushTransaction(transaction).catch(error => {
              console.warn('[syncEngine] Failed to migrate local transaction:', error);
            });
          });
          result.transactions = retainedLocalTransactions;
        }
      }
      const rawNotifications = localStorage.getItem('vestexa_notifications');
      let localNotifications: any[] = [];
      try {
        if (rawNotifications) localNotifications = JSON.parse(rawNotifications);
      } catch {
        console.warn('[syncEngine] Local notification data is not valid JSON.');
      }
      const deletedNotificationIds = new Set(getDeletedNotificationIds());
      const serverDeletedNotificationIds = Array.isArray(serverStorage?.deletedNotificationIds)
        ? serverStorage.deletedNotificationIds
        : [];
      serverDeletedNotificationIds.forEach((id: string) => {
        rememberNotificationDeletion(id);
        deletedNotificationIds.add(id);
      });
      result.deletedNotificationIds = Array.from(deletedNotificationIds);
      const remoteNotifications = [
        ...(supabaseNotifications || []),
        ...(Array.isArray(serverStorage?.notifications) ? serverStorage.notifications : []),
      ].filter(notification => !deletedNotificationIds.has(notification.id));
      localNotifications = localNotifications.filter(notification => !deletedNotificationIds.has(notification.id));
      const cloudNotificationMap = new Map<string, any>(
        (supabaseNotifications || []).map(notification => [notification.id, notification])
      );
      const serverNotificationMap = new Map<string, any>(
        (Array.isArray(serverStorage?.notifications) ? serverStorage.notifications : [])
          .map((notification: any) => [notification.id, notification])
      );
      const remoteNotificationMap = new Map<string, any>();
      const notificationTimestamp = (notification: any) => {
        const time = new Date(notification.updatedAt || notification.createdAt || 0).getTime();
        return Number.isNaN(time) ? 0 : time;
      };
      for (const notification of remoteNotifications) {
        if (!notification?.id) continue;
        const current = remoteNotificationMap.get(notification.id);
        if (!current || notificationTimestamp(notification) >= notificationTimestamp(current)) {
          remoteNotificationMap.set(notification.id, notification);
        }
      }
      if (remoteNotificationMap.size > 0) {
        result.notifications = Array.from(remoteNotificationMap.values());
      } else {
        result.notifications = localNotifications;
      }
      for (const notification of remoteNotificationMap.values()) {
        const cloudNotification = cloudNotificationMap.get(notification.id);
        const serverNotification = serverNotificationMap.get(notification.id);
        if (!cloudNotification || notificationTimestamp(notification) > notificationTimestamp(cloudNotification)) {
          upsertNotificationInSupabase(notification).catch(error => {
            console.warn('[syncEngine] Failed to migrate retained notification to Supabase:', error);
          });
        }
        if (serverStorage && (!serverNotification || notificationTimestamp(notification) > notificationTimestamp(serverNotification))) {
          pushNotification(notification).catch(error => {
            console.warn('[syncEngine] Failed to migrate retained notification to server storage:', error);
          });
        }
      }
      const now = Date.now();
      for (const notificationId of deletedNotificationIds) {
        const lastSynced = notificationDeletionSyncAt.get(notificationId) || 0;
        if (now - lastSynced >= 30000) {
          notificationDeletionSyncAt.set(notificationId, now);
          pushDeleteNotification(notificationId).catch(error => {
            notificationDeletionSyncAt.delete(notificationId);
            console.warn('[syncEngine] Failed to synchronize retained notification deletion:', error);
          });
        }
      }
      if (Object.keys(result).length > 0) {
        return result;
      }
    } catch {
      // fallback
    }
  }

  // 2. Fallback to local server API
  try {
    const res = await fetch(`${API_BASE}/api/storage`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function pushBalanceUpdate(userId: string, balance: number): Promise<boolean> {
  // Push to Supabase Cloud Database
  if (isSupabaseConfigured) {
    updateUserBalanceInSupabase(userId, balance).catch((err) => {
      console.warn('[syncEngine] Supabase balance update error:', err);
    });
  }

  // Also push to local server API
  try {
    const res = await fetch(`${API_BASE}/api/users/update-balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, balance }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushRestriction(
  userIds: string[],
  header: string,
  reason: string,
  restrictedBy?: string
): Promise<boolean> {
  // Push to Supabase Cloud Database
  if (isSupabaseConfigured) {
    restrictUsersInSupabase(userIds, header, reason, restrictedBy).catch((err) => {
      console.warn('[syncEngine] Supabase restriction error:', err);
    });
  }

  // Also push to local server API
  try {
    const res = await fetch(`${API_BASE}/api/users/restrict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds, header, reason, restrictedBy }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushLiftRestriction(userIds: string[] | string): Promise<boolean> {
  const list = Array.isArray(userIds) ? userIds : [userIds];
  const supabaseSynced = isSupabaseConfigured
    ? await liftUserRestrictionInSupabase(list)
    : false;
  let serverSynced = false;
  try {
    const res = await fetch(`${API_BASE}/api/users/lift-restriction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: list }),
    });
    serverSynced = res.ok;
    if (!res.ok) {
      console.warn('[syncEngine] Server lift restriction failed:', res.status);
    }
  } catch (error) {
    console.warn('[syncEngine] Server lift restriction error:', error);
  }
  if (!supabaseSynced && !serverSynced) {
    console.warn('[syncEngine] Restriction lift was not synchronized to Supabase or server storage.');
  }
  return supabaseSynced || serverSynced;
}

export async function pushTransferRestriction(
  userIds: string[],
  restriction: TransferRestriction | null
): Promise<boolean> {
  const supabaseSynced = isSupabaseConfigured
    ? await updateTransferRestrictionInSupabase(userIds, restriction)
    : false;
  let serverSynced = false;
  try {
    const response = await fetch(`${API_BASE}/api/users/transfer-restriction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds, restriction }),
    });
    serverSynced = response.ok;
    if (!response.ok) {
      console.warn('[syncEngine] Transfer restriction server sync failed:', response.status);
    }
  } catch (error) {
    console.warn('[syncEngine] Transfer restriction server sync failed:', error);
  }
  if (!supabaseSynced && !serverSynced) {
    console.warn('[syncEngine] Transfer restriction was not synchronized to Supabase or server storage.');
  }
  return supabaseSynced || serverSynced;
}

export async function pushUserProfile(userId: string, profileData: any): Promise<boolean> {
  // Push to Supabase Cloud Database
  if (isSupabaseConfigured) {
    updateUserProfileInSupabase(userId, profileData).catch((err) => {
      console.warn('[syncEngine] Supabase profile update error:', err);
    });
  }

  // Also push to local server API
  try {
    const res = await fetch(`${API_BASE}/api/users/update-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, profileData }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushFullSync(data: Record<string, any>): Promise<boolean> {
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
  if (isSupabaseConfigured) {
    createAdminInSupabase(admin).catch((err) => {
      console.warn('[syncEngine] Supabase create admin error:', err);
    });
  }

  const raw = localStorage.getItem('vestexa_admins');
  const admins = raw ? JSON.parse(raw) : [admin];
  return pushFullSync({ admins });
}

export async function pushDeleteAdmin(adminId: string): Promise<boolean> {
  if (isSupabaseConfigured) {
    deleteAdminInSupabase(adminId).catch((err) => {
      console.warn('[syncEngine] Supabase delete admin error:', err);
    });
  }

  const raw = localStorage.getItem('vestexa_admins');
  const admins = raw ? JSON.parse(raw).filter((a: any) => a.id !== adminId) : [];
  return pushFullSync({ admins });
}

export async function pushTransaction(txn: any): Promise<boolean> {
  if (getDeletedTransactionIds().includes(txn.id)) return false;
  const syncs: Promise<boolean>[] = [];
  if (isSupabaseConfigured) {
    syncs.push(createTransactionInSupabase(txn));
  }
  syncs.push(pushTransactionToServer(txn));
  const results = await Promise.all(syncs);
  return results.every(Boolean);
}

export async function pushUpdateTransaction(txn: any): Promise<boolean> {
  if (getDeletedTransactionIds().includes(txn.id)) return false;
  const syncs: Promise<boolean>[] = [];
  if (isSupabaseConfigured) {
    syncs.push(updateTransactionInSupabase(txn));
  }
  syncs.push(pushTransactionToServer(txn));
  const results = await Promise.all(syncs);
  return results.every(Boolean);
}

export async function pushDeleteTransaction(txnId: string): Promise<boolean> {
  rememberTransactionDeletion(txnId);
  const syncs: Promise<boolean>[] = [];
  if (isSupabaseConfigured) {
    syncs.push(deleteTransactionInSupabase(txnId));
  }
  syncs.push(pushTransactionDeletionToServer(txnId));
  const results = await Promise.all(syncs);
  return results.every(Boolean);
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
  const syncs: Promise<boolean>[] = [];
  if (isSupabaseConfigured) {
    syncs.push(upsertNotificationInSupabase(notification));
  }
  syncs.push((async () => {
    try {
      const res = await fetch(`${API_BASE}/api/notifications/upsert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notification }),
      });
      if (!res.ok) {
        console.warn('[syncEngine] Server notification sync failed:', res.status);
      }
      return res.ok;
    } catch (error) {
      console.warn('[syncEngine] Server notification sync error:', error);
      return false;
    }
  })());
  const results = await Promise.all(syncs);
  return results.every(Boolean);
}

export async function pushDeleteNotification(notificationId: string): Promise<boolean> {
  rememberNotificationDeletion(notificationId);
  const syncs: Promise<boolean>[] = [];
  if (isSupabaseConfigured) {
    syncs.push(deleteNotificationInSupabase(notificationId));
  }
  syncs.push((async () => {
    try {
      const res = await fetch(`${API_BASE}/api/notifications/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId }),
      });
      if (!res.ok) {
        console.warn('[syncEngine] Server notification deletion failed:', res.status);
      }
      return res.ok;
    } catch (error) {
      console.warn('[syncEngine] Server notification deletion error:', error);
      return false;
    }
  })());
  const results = await Promise.all(syncs);
  return results.every(Boolean);
}

// ─── Local Storage Reconciliation ───

export function applyServerStorageToLocal(serverData: any): void {
  if (!serverData || typeof serverData !== 'object') return;

  try {
    if (Array.isArray(serverData.users)) {
      localStorage.setItem('vestexa_users', JSON.stringify(serverData.users));

      // Synchronize active current user session if present
      const rawCurrent = localStorage.getItem('vestexa_current_user');
      if (rawCurrent) {
        const current = JSON.parse(rawCurrent);
        if (current && current.id) {
          const fresh = serverData.users.find(
            (u: any) => u.id === current.id
          );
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

      const adminMap = new Map<string, any>();
      // Place server admins
      for (const sa of serverData.admins) {
        if (sa && sa.email) {
          adminMap.set(sa.email.toLowerCase().trim(), sa);
        }
      }
      // Preserve any local admins and their assignedUserIds
      for (const la of localAdmins) {
        if (la && la.email) {
          const key = la.email.toLowerCase().trim();
          const existing = adminMap.get(key);
          if (!existing) {
            adminMap.set(key, la);
          } else {
            if (Array.isArray(la.assignedUserIds) && la.assignedUserIds.length > 0 && (!existing.assignedUserIds || existing.assignedUserIds.length === 0)) {
              existing.assignedUserIds = la.assignedUserIds;
            }
          }
        }
      }

      const merged = Array.from(adminMap.values());
      localStorage.setItem('vestexa_admins', JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('vestexa_admins_updated', { detail: { admins: merged } }));
    }
    if (Array.isArray(serverData.transactions)) {
      const rawCurrent = localStorage.getItem('vestexa_transactions');
      let localTxns: any[] = [];
      try {
        if (rawCurrent) localTxns = JSON.parse(rawCurrent);
      } catch {
        localTxns = [];
      }
      if (Array.isArray(serverData.deletedTransactionIds)) {
        serverData.deletedTransactionIds.forEach((id: string) => rememberTransactionDeletion(id));
      }
      const deletedTransactionIds = new Set(getDeletedTransactionIds());
      const txnMap = new Map<string, any>();
      // Place server transactions first (canonical ground truth)
      for (const st of serverData.transactions) {
        if (st && st.id && !deletedTransactionIds.has(st.id)) txnMap.set(st.id, st);
      }
      const transactionTimestamp = (transaction: any) => {
        const time = new Date(transaction.updatedAt || transaction.createdAt || 0).getTime();
        return Number.isNaN(time) ? 0 : time;
      };
      // Preserve local transactions that have not reached the server or contain newer edits.
      for (const lt of localTxns) {
        if (!lt?.id || deletedTransactionIds.has(lt.id)) continue;
        const serverTransaction = txnMap.get(lt.id);
        if (!serverTransaction || transactionTimestamp(lt) > transactionTimestamp(serverTransaction)) {
          txnMap.set(lt.id, lt);
          pushTransaction(lt).catch(error => {
            console.warn('[syncEngine] Failed to synchronize retained transaction:', error);
          });
        }
      }
      const merged = Array.from(txnMap.values()).sort((a, b) => {
        const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
        const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
        if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
          return timeB - timeA;
        }
        const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return createdB - createdA;
      });
      localStorage.setItem('vestexa_transactions', JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('vestexa_transactions_updated', { detail: { transactions: merged } }));
      const now = Date.now();
      for (const transactionId of deletedTransactionIds) {
        const lastSynced = transactionDeletionSyncAt.get(transactionId) || 0;
        if (now - lastSynced >= 30000) {
          transactionDeletionSyncAt.set(transactionId, now);
          pushDeleteTransaction(transactionId).catch(error => {
            transactionDeletionSyncAt.delete(transactionId);
            console.warn('[syncEngine] Failed to synchronize retained transaction deletion:', error);
          });
        }
      }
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
      if (Array.isArray(serverData.deletedNotificationIds)) {
        serverData.deletedNotificationIds.forEach((id: string) => rememberNotificationDeletion(id));
      }
      const rawLocalNotifications = localStorage.getItem('vestexa_notifications');
      let localNotifications: any[] = [];
      try {
        if (rawLocalNotifications) localNotifications = JSON.parse(rawLocalNotifications);
      } catch {
        console.warn('[syncEngine] Local notification data is not valid JSON.');
      }

      const deletedNotificationIds = new Set(getDeletedNotificationIds());
      const serverNotificationMap = new Map<string, any>();
      for (const notification of serverData.notifications) {
        if (notification?.id && !deletedNotificationIds.has(notification.id)) {
          serverNotificationMap.set(notification.id, notification);
        }
      }
      const mergedNotificationMap = new Map(serverNotificationMap);
      const timestamp = (notification: any) => {
        const value = new Date(notification.updatedAt || notification.createdAt || 0).getTime();
        return Number.isNaN(value) ? 0 : value;
      };
      for (const notification of localNotifications) {
        if (!notification?.id || deletedNotificationIds.has(notification.id)) continue;
        const remote = serverNotificationMap.get(notification.id);
        if (!remote || timestamp(notification) > timestamp(remote)) {
          mergedNotificationMap.set(notification.id, notification);
          pushNotification(notification).catch(error => {
            console.warn('[syncEngine] Failed to synchronize retained notification:', error);
          });
        }
      }
      const mergedNotifications = Array.from(mergedNotificationMap.values())
        .sort((a, b) => timestamp(b) - timestamp(a));
      localStorage.setItem('vestexa_notifications', JSON.stringify(mergedNotifications));
      window.dispatchEvent(new CustomEvent('vestexa_notifications_updated', { detail: { notifications: mergedNotifications } }));
      const now = Date.now();
      for (const notificationId of deletedNotificationIds) {
        const lastSynced = notificationDeletionSyncAt.get(notificationId) || 0;
        if (now - lastSynced >= 30000) {
          notificationDeletionSyncAt.set(notificationId, now);
          pushDeleteNotification(notificationId).catch(error => {
            notificationDeletionSyncAt.delete(notificationId);
            console.warn('[syncEngine] Failed to synchronize retained notification deletion:', error);
          });
        }
      }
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

    // Mark seeded so client doesn't overwrite with default seed
    localStorage.setItem('vestexa_seeded_v3', 'true');

    // Notify all client components
    window.dispatchEvent(new CustomEvent('vestexa_user_updated', { detail: { source: 'server_sync' } }));
    window.dispatchEvent(new CustomEvent('storage'));
  } catch (e) {
    console.error('[syncEngine] Error applying server storage to local:', e);
  }
}

// ─── Real-Time Push Stream (Supabase WebSockets + Server SSE) ───

export function initRealtimeSync(): void {
  if (typeof window === 'undefined') return;

  // 1. Pull initial master state from Supabase or server immediately
  fetchServerStorage().then((data) => {
    if (data) {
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
          const rawUsers = localStorage.getItem('vestexa_users');
          if (rawUsers) {
            const users = JSON.parse(rawUsers);
            const idx = users.findIndex(
              (u: any) => u.id === updatedUser.id
            );
            if (idx !== -1) {
              users[idx] = { ...users[idx], ...updatedUser };
            } else {
              users.push(updatedUser);
            }
            localStorage.setItem('vestexa_users', JSON.stringify(users));

            // Synchronize active session if current user
            const rawCurrent = localStorage.getItem('vestexa_current_user');
            if (rawCurrent) {
              const current = JSON.parse(rawCurrent);
              if (current.id === updatedUser.id) {
                localStorage.setItem(
                  'vestexa_current_user',
                  JSON.stringify({
                    ...updatedUser,
                    pinstatus: current.pinstatus !== undefined ? current.pinstatus : updatedUser.pinstatus,
                  })
                );
              }
            }
          }
          window.dispatchEvent(
            new CustomEvent('vestexa_user_updated', { detail: { userId: updatedUser.id, user: updatedUser } })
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
          // Sort chronologically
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
  }

  // 3. Fallback EventSource for local Vite dev server SSE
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

          if (data.type === 'balance_updated') {
            const rawUsers = localStorage.getItem('vestexa_users');
            if (rawUsers) {
              const users = JSON.parse(rawUsers);
              const idx = users.findIndex(
                (u: any) => u.id === data.userId
              );
              if (idx !== -1) {
                users[idx].balance = data.balance;
                localStorage.setItem('vestexa_users', JSON.stringify(users));

                const rawCurrent = localStorage.getItem('vestexa_current_user');
                if (rawCurrent) {
                  const current = JSON.parse(rawCurrent);
                  if (current.id === users[idx].id) {
                    current.balance = data.balance;
                    localStorage.setItem('vestexa_current_user', JSON.stringify(current));
                  }
                }
              }
            }
            window.dispatchEvent(new CustomEvent('vestexa_user_updated', { detail: { userId: data.userId } }));
            window.dispatchEvent(new CustomEvent('storage'));
          } else if (data.type === 'restriction_updated') {
            const rawUsers = localStorage.getItem('vestexa_users');
            if (rawUsers) {
              const users = JSON.parse(rawUsers);
              const idSet = new Set(data.userIds);
              const updatedUsers = users.map((u: any) => {
                const isTarget = idSet.has(u.id);
                if (isTarget) {
                  if (data.isRestricted) {
                    return {
                      ...u,
                      isRestricted: true,
                      restrictionHeader: data.header || u.restrictionHeader,
                      restrictionReason: data.reason || u.restrictionReason,
                      restrictedAt: data.restrictedAt || new Date().toISOString(),
                      restrictedBy: data.restrictedBy || 'Compliance Admin',
                      restrictionRef: u.restrictionRef || `VX-RST-${Math.floor(10000 + Math.random() * 90000)}`,
                    };
                  } else {
                    return {
                      ...u,
                      isRestricted: false,
                      restrictionHeader: undefined,
                      restrictionReason: undefined,
                      restrictedAt: undefined,
                      restrictedBy: undefined,
                      restrictionRef: undefined,
                      transferRestriction: undefined,
                    };
                  }
                }
                return u;
              });
              localStorage.setItem('vestexa_users', JSON.stringify(updatedUsers));

              const rawCurrent = localStorage.getItem('vestexa_current_user');
              if (rawCurrent) {
                const current = JSON.parse(rawCurrent);
                const matching = updatedUsers.find(
                  (u: any) => u.id === current.id
                );
                if (matching) {
                  localStorage.setItem(
                    'vestexa_current_user',
                    JSON.stringify({
                      ...matching,
                      pinstatus: current.pinstatus !== undefined ? current.pinstatus : matching.pinstatus,
                    })
                  );
                }
              }
            }
            window.dispatchEvent(new CustomEvent('vestexa_user_updated', { detail: { userIds: data.userIds } }));
            window.dispatchEvent(new CustomEvent('storage'));
          } else if (data.type === 'transfer_restriction_updated') {
            const rawUsers = localStorage.getItem('vestexa_users');
            if (rawUsers) {
              const idSet = new Set(data.userIds);
              const users = JSON.parse(rawUsers).map((storedUser: any) =>
                idSet.has(storedUser.id)
                  ? { ...storedUser, transferRestriction: data.restriction || undefined }
                  : storedUser
              );
              localStorage.setItem('vestexa_users', JSON.stringify(users));

              const rawCurrent = localStorage.getItem('vestexa_current_user');
              if (rawCurrent) {
                const current = JSON.parse(rawCurrent);
                const updatedCurrent = users.find((storedUser: any) => storedUser.id === current.id);
                if (updatedCurrent) {
                  localStorage.setItem('vestexa_current_user', JSON.stringify({
                    ...current,
                    transferRestriction: updatedCurrent.transferRestriction,
                  }));
                }
              }
            }
            window.dispatchEvent(new CustomEvent('vestexa_user_updated', { detail: { userIds: data.userIds } }));
            window.dispatchEvent(new CustomEvent('storage'));
          } else if (data.type === 'user_updated' || data.type === 'storage_synced' || data.type === 'notification_updated' || data.type === 'transaction_updated') {
            fetchServerStorage().then((latest) => {
              if (latest) applyServerStorageToLocal(latest);
            });
          } else if (data.type === 'transaction_deleted') {
            rememberTransactionDeletion(data.transactionId);
            const rawTransactions = localStorage.getItem('vestexa_transactions');
            const transactions = rawTransactions ? JSON.parse(rawTransactions) : [];
            const updatedTransactions = transactions.filter((transaction: any) => transaction.id !== data.transactionId);
            localStorage.setItem('vestexa_transactions', JSON.stringify(updatedTransactions));
            window.dispatchEvent(new CustomEvent('vestexa_transactions_updated', {
              detail: { deletedId: data.transactionId, transactions: updatedTransactions },
            }));
          } else if (data.type === 'notification_deleted') {
            rememberNotificationDeletion(data.notificationId);
            const rawNotifications = localStorage.getItem('vestexa_notifications');
            const notifications = rawNotifications ? JSON.parse(rawNotifications) : [];
            const updatedNotifications = notifications.filter((notification: any) => notification.id !== data.notificationId);
            localStorage.setItem('vestexa_notifications', JSON.stringify(updatedNotifications));
            window.dispatchEvent(new CustomEvent('vestexa_notifications_updated', {
              detail: { deletedId: data.notificationId, notifications: updatedNotifications },
            }));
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
      // EventSource fallback
    }
  };

  connectSSE();

  // 4. Background polling fallback (every 5s)
  setInterval(() => {
    if (document.visibilityState === 'visible' && !isSyncing) {
      isSyncing = true;
      fetchServerStorage()
        .then((latest) => {
          isSyncing = false;
          if (latest) applyServerStorageToLocal(latest);
        })
        .catch(() => {
          isSyncing = false;
        });
    }
  }, 5000);
}
