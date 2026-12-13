import { createClient } from '@supabase/supabase-js';
import type {
  User,
  Transaction,
  TransactionSource,
  InvestmentPlan,
  UserInvestment,
  WithdrawalRequest,
  LoanApplication,
  Beneficiary,
  AppSettings,
  Admin,
  AppNotification,
  TransferRestriction,
} from './storage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://qcdfolwdhwmsifxpyfdu.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFjZGZvbHdkaHdtc2lmeHB5ZmR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk2NDgxNjUsImV4cCI6MjEwNTIyNDE2NX0.d2UGBH9aix7MeiZK8NP1plE7sVXzjVZYfqLf2zvPJvo';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

// ─── Data Mappers ───

export function mapDbUserToUser(row: any): User {
  return {
    id: row.id,
    email: row.email,
    password: row.password,
    fullName: row.full_name || '',
    username: row.username,
    accountNumber: row.account_number,
    balance: typeof row.balance === 'number' ? row.balance : parseFloat(row.balance || '0'),
    investedAmount: typeof row.invested_amount === 'number' ? row.invested_amount : parseFloat(row.invested_amount || '0'),
    amountSpent: typeof row.amount_spent === 'number' ? row.amount_spent : parseFloat(row.amount_spent || '0'),
    roi: typeof row.roi === 'number' ? row.roi : parseFloat(row.roi || '0'),
    bonus: typeof row.bonus === 'number' ? row.bonus : parseFloat(row.bonus || '0'),
    refBonus: typeof row.ref_bonus === 'number' ? row.ref_bonus : parseFloat(row.ref_bonus || '0'),
    signupBonusReceived: Boolean(row.signup_bonus_received),
    pin: row.pin || '1234',
    pinstatus: row.pinstatus !== undefined ? row.pinstatus : 0,
    status: row.status || 'active',
    kycStatus: row.kyc_status || 'unverified',
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    isRestricted: Boolean(row.is_restricted),
    restrictionHeader: row.restriction_header || undefined,
    restrictionReason: row.restriction_reason || undefined,
    restrictedAt: row.restricted_at || undefined,
    restrictedBy: row.restricted_by || undefined,
    restrictionRef: row.restriction_ref || undefined,
    transferRestriction: row.transfer_restriction || undefined,
    cardNumber: row.card_number,
    cardHolderName: row.card_holder_name,
    cardLast4: row.card_last4 || '4092',
    cardExp: row.card_exp || '12/27',
    address: row.address,
    phoneNumber: row.phone_number,
    country: row.country || 'United States',
    currency: row.currency || 'USD',
    accountType: row.account_type || 'Private Wealth Tier 1',
    btcAddress: row.btc_address,
    ethAddress: row.eth_address,
    usdtAddress: row.usdt_address,
    ssn: row.ssn,
    idType: row.id_type || 'drivers_license',
    avatarUrl: row.avatar_url,
    idDocumentUrl: row.id_document_url,
    idDocumentBackUrl: row.id_document_back_url,
    quickTransferContacts: row.quick_transfer_contacts || [],
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapUserToDbUser(user: Partial<User>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (user.id !== undefined) mapped.id = user.id;
  if (user.email !== undefined) mapped.email = user.email;
  if (user.password !== undefined) mapped.password = user.password;
  if (user.fullName !== undefined) mapped.full_name = user.fullName;
  if (user.username !== undefined) mapped.username = user.username;
  if (user.accountNumber !== undefined) mapped.account_number = user.accountNumber;
  if (user.balance !== undefined) mapped.balance = user.balance;
  if (user.investedAmount !== undefined) mapped.invested_amount = user.investedAmount;
  if (user.amountSpent !== undefined) mapped.amount_spent = user.amountSpent;
  if (user.roi !== undefined) mapped.roi = user.roi;
  if (user.bonus !== undefined) mapped.bonus = user.bonus;
  if (user.refBonus !== undefined) mapped.ref_bonus = user.refBonus;
  if (user.signupBonusReceived !== undefined) mapped.signup_bonus_received = user.signupBonusReceived;
  if (user.pin !== undefined) mapped.pin = user.pin;
  if (user.pinstatus !== undefined) mapped.pinstatus = user.pinstatus;
  if (user.status !== undefined) mapped.status = user.status;
  if (user.kycStatus !== undefined) mapped.kyc_status = user.kycStatus;
  if (user.twoFactorEnabled !== undefined) mapped.two_factor_enabled = user.twoFactorEnabled;
  if (user.isRestricted !== undefined) mapped.is_restricted = user.isRestricted;
  if (user.restrictionHeader !== undefined) mapped.restriction_header = user.restrictionHeader;
  if (user.restrictionReason !== undefined) mapped.restriction_reason = user.restrictionReason;
  if (user.restrictedAt !== undefined) mapped.restricted_at = user.restrictedAt;
  if (user.restrictedBy !== undefined) mapped.restricted_by = user.restrictedBy;
  if (user.restrictionRef !== undefined) mapped.restriction_ref = user.restrictionRef;
  if (user.transferRestriction !== undefined) mapped.transfer_restriction = user.transferRestriction;
  if (user.cardNumber !== undefined) mapped.card_number = user.cardNumber;
  if (user.cardHolderName !== undefined) mapped.card_holder_name = user.cardHolderName;
  if (user.cardLast4 !== undefined) mapped.card_last4 = user.cardLast4;
  if (user.cardExp !== undefined) mapped.card_exp = user.cardExp;
  if (user.address !== undefined) mapped.address = user.address;
  if (user.phoneNumber !== undefined) mapped.phone_number = user.phoneNumber;
  if (user.country !== undefined) mapped.country = user.country;
  if (user.currency !== undefined) mapped.currency = user.currency;
  if (user.accountType !== undefined) mapped.account_type = user.accountType;
  if (user.btcAddress !== undefined) mapped.btc_address = user.btcAddress;
  if (user.ethAddress !== undefined) mapped.eth_address = user.ethAddress;
  if (user.usdtAddress !== undefined) mapped.usdt_address = user.usdtAddress;
  if (user.ssn !== undefined) mapped.ssn = user.ssn;
  if (user.idType !== undefined) mapped.id_type = user.idType;
  if (user.avatarUrl !== undefined) mapped.avatar_url = user.avatarUrl;
  if (user.idDocumentUrl !== undefined) mapped.id_document_url = user.idDocumentUrl;
  if (user.idDocumentBackUrl !== undefined) mapped.id_document_back_url = user.idDocumentBackUrl;
  if (user.quickTransferContacts !== undefined) mapped.quick_transfer_contacts = user.quickTransferContacts;
  return mapped;
}

export function mapDbAdminToAdmin(row: any): Admin {
  const isSuper = Boolean(
    row.is_super_admin ||
    row.role === 'super_admin' ||
    (row.email && row.email.toLowerCase().trim() === 'admin@vestexa.org')
  );

  return {
    id: row.id,
    email: (row.email || '').toLowerCase().trim(),
    password: row.password,
    fullName: row.full_name || '',
    role: isSuper ? 'super_admin' : 'admin',
    isSuperAdmin: isSuper,
    assignedUserIds: Array.isArray(row.assigned_user_ids) ? row.assigned_user_ids : [],
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapAdminToDbAdmin(admin: Partial<Admin>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (admin.id !== undefined) mapped.id = admin.id;
  if (admin.email !== undefined) mapped.email = admin.email.toLowerCase().trim();
  if (admin.password !== undefined) mapped.password = admin.password;
  if (admin.fullName !== undefined) mapped.full_name = admin.fullName;
  if (admin.role !== undefined) mapped.role = admin.role;
  if (admin.isSuperAdmin !== undefined) mapped.is_super_admin = admin.isSuperAdmin;
  return mapped;
}

export function mapDbTransactionToTransaction(row: any): Transaction {
  const idSource = row.id?.split('-')[0];
  const source: TransactionSource =
    row.source ||
    (idSource === 'admin' || idSource === 'automated' || idSource === 'user' || idSource === 'demo'
      ? idSource
      : row.id?.startsWith('seed-') ? 'demo' : 'user');
  return {
    id: row.id,
    userId: row.user_id,
    source,
    type: row.type === 'debit' ? 'debit' : 'credit',
    amount: typeof row.amount === 'number' ? row.amount : parseFloat(row.amount || '0'),
    narration: row.narration || '',
    senderInfo: row.sender_info || '',
    date: row.date || new Date().toISOString().split('T')[0],
    time: row.time || new Date().toTimeString().slice(0, 5),
    category: row.category || 'General',
    status: (row.status || 'completed') as Transaction['status'],
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

export function mapTransactionToDbTransaction(txn: Partial<Transaction>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (txn.id !== undefined) mapped.id = txn.id;
  if (txn.userId !== undefined) mapped.user_id = txn.userId;
  if (txn.source !== undefined) mapped.source = txn.source;
  if (txn.type !== undefined) mapped.type = txn.type;
  if (txn.amount !== undefined) mapped.amount = txn.amount;
  if (txn.narration !== undefined) mapped.narration = txn.narration;
  if (txn.senderInfo !== undefined) mapped.sender_info = txn.senderInfo;
  if (txn.date !== undefined) mapped.date = txn.date;
  if (txn.time !== undefined) mapped.time = txn.time;
  if (txn.category !== undefined) mapped.category = txn.category;
  if (txn.status !== undefined) mapped.status = txn.status;
  if (txn.createdAt !== undefined) mapped.created_at = txn.createdAt;
  if (txn.updatedAt !== undefined) mapped.updated_at = txn.updatedAt;
  return mapped;
}

export function mapDbNotificationToNotification(row: any): AppNotification {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title || '',
    message: row.message || '',
    type: row.type || 'info',
    isRead: Boolean(row.is_read),
    link: row.link || undefined,
    transactionId: row.transaction_id || undefined,
    eventType: row.event_type || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

export function mapNotificationToDbNotification(notification: Partial<AppNotification>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (notification.id !== undefined) mapped.id = notification.id;
  if (notification.userId !== undefined) mapped.user_id = notification.userId;
  if (notification.title !== undefined) mapped.title = notification.title;
  if (notification.message !== undefined) mapped.message = notification.message;
  if (notification.type !== undefined) mapped.type = notification.type;
  if (notification.isRead !== undefined) mapped.is_read = notification.isRead;
  if (notification.link !== undefined) mapped.link = notification.link;
  if (notification.transactionId !== undefined) mapped.transaction_id = notification.transactionId;
  if (notification.eventType !== undefined) mapped.event_type = notification.eventType;
  if (notification.createdAt !== undefined) mapped.created_at = notification.createdAt;
  if (notification.updatedAt !== undefined) mapped.updated_at = notification.updatedAt;
  return mapped;
}

// ─── Database Operations ───

export async function fetchUsersFromSupabase(): Promise<User[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.from('users').select('*');
    if (error || !data) {
      return null;
    }
    return data.map(mapDbUserToUser);
  } catch (err) {
    console.warn('[supabase] Error querying users:', err);
    return null;
  }
}

export async function fetchUserByEmailFromSupabase(identifier: string): Promise<User | null> {
  if (!isSupabaseConfigured || !identifier) return null;
  try {
    const clean = identifier.trim().toLowerCase();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .or(`email.ilike.${clean},username.ilike.${clean},account_number.ilike.${clean}`)
      .limit(1);
    if (error || !data || data.length === 0) {
      return null;
    }
    return mapDbUserToUser(data[0]);
  } catch (err) {
    console.warn('[supabase] Error querying user by identifier:', err);
    return null;
  }
}

export async function upsertUserInSupabase(user: User): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const mapped = mapUserToDbUser(user);
    const { error } = await supabase
      .from('users')
      .upsert(mapped, { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert user in Supabase:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertUserInSupabase:', err);
    return false;
  }
}

export async function fetchAdminsFromSupabase(): Promise<Admin[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.from('admins').select('*');
    if (error || !data) {
      return null;
    }
    return data.map(mapDbAdminToAdmin);
  } catch (err) {
    console.warn('[supabase] Error querying admins:', err);
    return null;
  }
}

export async function fetchAdminByEmailFromSupabase(email: string): Promise<Admin | null> {
  if (!isSupabaseConfigured || !email) return null;
  try {
    const normalizedEmail = email.toLowerCase().trim();
    const { data, error } = await supabase
      .from('admins')
      .select('*')
      .ilike('email', normalizedEmail)
      .limit(1);

    if (error || !data || data.length === 0) {
      return null;
    }
    return mapDbAdminToAdmin(data[0]);
  } catch (err) {
    console.warn('[supabase] Error querying admin by email:', err);
    return null;
  }
}

export async function createAdminInSupabase(admin: Admin): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const mapped = mapAdminToDbAdmin(admin);
    const { error } = await supabase
      .from('admins')
      .upsert(mapped, { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to create/update admin in Supabase:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in createAdminInSupabase:', err);
    return false;
  }
}

export async function deleteAdminInSupabase(adminId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('admins')
      .delete()
      .eq('id', adminId);
    if (error) {
      console.warn('[supabase] Failed to delete admin in Supabase:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in deleteAdminInSupabase:', err);
    return false;
  }
}

export async function updateUserBalanceInSupabase(userId: string, balance: number): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('users')
      .update({ balance: Math.max(0, balance) })
      .eq('id', userId);
    if (error) {
      console.warn('[supabase] Failed to update balance:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in updateUserBalanceInSupabase:', err);
    return false;
  }
}

export async function restrictUsersInSupabase(
  userIds: string[],
  header: string,
  reason: string,
  restrictedBy?: string
): Promise<boolean> {
  if (!isSupabaseConfigured || userIds.length === 0) return false;
  try {
    const now = new Date().toISOString();
    const refNumber = `VX-RST-${Math.floor(10000 + Math.random() * 90000)}`;

    for (const rawId of userIds) {
      await supabase
        .from('users')
        .update({
          is_restricted: true,
          restriction_header: header.trim(),
          restriction_reason: reason.trim(),
          restricted_at: now,
          restricted_by: restrictedBy || 'Compliance Admin',
          restriction_ref: refNumber,
        })
        .eq('id', rawId);
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in restrictUsersInSupabase:', err);
    return false;
  }
}

export async function liftUserRestrictionInSupabase(userIds: string[] | string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const list = Array.isArray(userIds) ? userIds : [userIds];
    for (const rawId of list) {
      const { error } = await supabase
        .from('users')
        .update({
          is_restricted: false,
          restriction_header: null,
          restriction_reason: null,
          restricted_at: null,
          restricted_by: null,
          restriction_ref: null,
        })
        .eq('id', rawId);
      if (error) {
        console.warn('[supabase] Failed to lift user restriction:', error.message);
        return false;
      }
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in liftUserRestrictionInSupabase:', err);
    return false;
  }
}

export async function updateTransferRestrictionInSupabase(
  userIds: string[],
  restriction: TransferRestriction | null
): Promise<boolean> {
  if (!isSupabaseConfigured || userIds.length === 0) return false;
  try {
    const { error } = await supabase
      .from('users')
      .update({ transfer_restriction: restriction })
      .in('id', userIds);
    if (error) {
      console.warn('[supabase] Failed to update transfer restriction:', error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('[supabase] Exception in updateTransferRestrictionInSupabase:', error);
    return false;
  }
}

export async function updateUserProfileInSupabase(
  userId: string,
  profileData: Partial<User>,
  fallbackFullUser?: User
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const mapped = mapUserToDbUser(profileData);
    delete mapped.id;
    if (Object.keys(mapped).length === 0) {
      return true;
    }
    const { data, error } = await supabase
      .from('users')
      .update(mapped)
      .eq('id', userId)
      .select('id');
    if (error) {
      console.warn('[supabase] Failed to update user profile:', error.message);
      return false;
    }
    if (!data || data.length === 0) {
      if (fallbackFullUser) {
        return upsertUserInSupabase(fallbackFullUser);
      }
      console.warn('[supabase] User profile update matched no row:', userId);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in updateUserProfileInSupabase:', err);
    return false;
  }
}

// ─── Transaction Database Operations ───

export async function fetchTransactionsFromSupabase(): Promise<Transaction[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) {
      console.warn('[supabase] Error querying transactions:', error?.message);
      return null;
    }
    return data.map(mapDbTransactionToTransaction).filter(transaction => transaction.source === 'admin');
  } catch (err) {
    console.warn('[supabase] Exception in fetchTransactionsFromSupabase:', err);
    return null;
  }
}

export async function createTransactionInSupabase(txn: Transaction): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  return persistTransactionInSupabase(txn, 'insert');
}

export async function updateTransactionInSupabase(txn: Transaction): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  return persistTransactionInSupabase(txn, 'update');
}

async function persistTransactionInSupabase(
  txn: Transaction,
  operation: 'insert' | 'update'
): Promise<boolean> {
  try {
    const mapped = mapTransactionToDbTransaction(txn);
    for (let attempt = 0; attempt <= 2; attempt++) {
      const { data, error } = operation === 'insert'
        ? await supabase
          .from('transactions')
          .insert(mapped)
          .select('id')
        : await supabase
          .from('transactions')
          .update(Object.fromEntries(Object.entries(mapped).filter(([column]) => column !== 'id')))
          .eq('id', txn.id)
          .select('id');
      if (!error) {
        const persisted = Boolean(data?.some(row => row.id === txn.id));
        if (!persisted) {
          console.warn(`[supabase] Transaction ${operation} returned no persisted row:`, txn.id);
        }
        return persisted;
      }

      const unsupportedColumn = (['source', 'updated_at'] as const).find(column =>
        error.message.includes(`'${column}' column`)
      );
      if (!unsupportedColumn || mapped[unsupportedColumn] === undefined) {
        console.warn(`[supabase] Failed to ${operation} transaction in Supabase:`, error.message);
        return false;
      }
      delete mapped[unsupportedColumn];
    }
    console.warn(`[supabase] Failed to ${operation} transaction in Supabase: schema compatibility retries exhausted`);
    return false;
  } catch (err) {
    console.warn('[supabase] Exception in transaction upsert:', err);
    return false;
  }
}

export async function deleteTransactionInSupabase(txnId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { data, error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', txnId)
      .select('id');
    if (error) {
      console.warn('[supabase] Failed to delete transaction in Supabase:', error.message);
      return false;
    }
    if (!data?.some(row => row.id === txnId)) {
      console.warn('[supabase] Transaction delete matched no Supabase row:', txnId);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in deleteTransactionInSupabase:', err);
    return false;
  }
}

// ─── Notification Database Operations ───

export async function fetchNotificationsFromSupabase(): Promise<AppNotification[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) {
      console.warn('[supabase] Error querying notifications:', error?.message);
      return null;
    }
    return data.map(mapDbNotificationToNotification);
  } catch (err) {
    console.warn('[supabase] Exception in fetchNotificationsFromSupabase:', err);
    return null;
  }
}

export async function upsertNotificationInSupabase(notification: AppNotification): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('notifications')
      .upsert(mapNotificationToDbNotification(notification), { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to synchronize notification:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception while synchronizing notification:', err);
    return false;
  }
}

export async function deleteNotificationInSupabase(notificationId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', notificationId);
    if (error) {
      console.warn('[supabase] Failed to delete notification:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception while deleting notification:', err);
    return false;
  }
}

// ─── Investment Plans Database Operations ───

export function mapDbInvestmentPlanToPlan(row: any): InvestmentPlan {
  return {
    id: row.id,
    name: row.name || '',
    minAmount: typeof row.min_amount === 'number' ? row.min_amount : parseFloat(row.min_amount || '0'),
    maxAmount: typeof row.max_amount === 'number' ? row.max_amount : parseFloat(row.max_amount || '0'),
    roiPercentage: typeof row.roi_percentage === 'number' ? row.roi_percentage : parseFloat(row.roi_percentage || '0'),
    roiInterval: (row.roi_interval || 'daily') as InvestmentPlan['roiInterval'],
    durationDays: typeof row.duration_days === 'number' ? row.duration_days : parseInt(row.duration_days || '30', 10),
    type: (row.type || 'main') as InvestmentPlan['type'],
    isActive: row.is_active !== undefined ? Boolean(row.is_active) : true,
    returnCapital: row.return_capital !== undefined ? Boolean(row.return_capital) : true,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapInvestmentPlanToDbPlan(plan: Partial<InvestmentPlan>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (plan.id !== undefined) mapped.id = plan.id;
  if (plan.name !== undefined) mapped.name = plan.name;
  if (plan.minAmount !== undefined) mapped.min_amount = plan.minAmount;
  if (plan.maxAmount !== undefined) mapped.max_amount = plan.maxAmount;
  if (plan.roiPercentage !== undefined) mapped.roi_percentage = plan.roiPercentage;
  if (plan.roiInterval !== undefined) mapped.roi_interval = plan.roiInterval;
  if (plan.durationDays !== undefined) mapped.duration_days = plan.durationDays;
  if (plan.type !== undefined) mapped.type = plan.type;
  if (plan.isActive !== undefined) mapped.is_active = plan.isActive;
  if (plan.returnCapital !== undefined) mapped.return_capital = plan.returnCapital;
  if (plan.createdAt !== undefined) mapped.created_at = plan.createdAt;
  return mapped;
}

export async function fetchInvestmentPlansFromSupabase(): Promise<InvestmentPlan[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('investment_plans')
      .select('*')
      .order('created_at', { ascending: true });
    if (error || !data) return null;
    return data.map(mapDbInvestmentPlanToPlan);
  } catch (err) {
    console.warn('[supabase] Exception in fetchInvestmentPlansFromSupabase:', err);
    return null;
  }
}

export async function upsertInvestmentPlanInSupabase(plan: InvestmentPlan): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('investment_plans')
      .upsert(mapInvestmentPlanToDbPlan(plan), { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert investment plan:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertInvestmentPlanInSupabase:', err);
    return false;
  }
}

export async function deleteInvestmentPlanInSupabase(planId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('investment_plans')
      .delete()
      .eq('id', planId);
    if (error) {
      console.warn('[supabase] Failed to delete investment plan:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in deleteInvestmentPlanInSupabase:', err);
    return false;
  }
}

// ─── User Investments Database Operations ───

export function mapDbUserInvestmentToUserInvestment(row: any): UserInvestment {
  return {
    id: row.id,
    userId: row.user_id,
    planId: row.plan_id || '',
    planName: row.plan_name || undefined,
    amount: typeof row.amount === 'number' ? row.amount : parseFloat(row.amount || '0'),
    roiPercentage: typeof row.roi_percentage === 'number' ? row.roi_percentage : parseFloat(row.roi_percentage || '0'),
    roiInterval: row.roi_interval || 'daily',
    status: (row.status || 'active') as UserInvestment['status'],
    activatedAt: row.activated_at || undefined,
    expiresAt: row.expires_at || undefined,
    lastRoiAt: row.last_roi_at || undefined,
    totalEarned: typeof row.total_earned === 'number' ? row.total_earned : parseFloat(row.total_earned || '0'),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapUserInvestmentToDbUserInvestment(inv: Partial<UserInvestment>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (inv.id !== undefined) mapped.id = inv.id;
  if (inv.userId !== undefined) mapped.user_id = inv.userId;
  if (inv.planId !== undefined) mapped.plan_id = inv.planId;
  if (inv.planName !== undefined) mapped.plan_name = inv.planName;
  if (inv.amount !== undefined) mapped.amount = inv.amount;
  if (inv.roiPercentage !== undefined) mapped.roi_percentage = inv.roiPercentage;
  if (inv.roiInterval !== undefined) mapped.roi_interval = inv.roiInterval;
  if (inv.status !== undefined) mapped.status = inv.status;
  if (inv.activatedAt !== undefined) mapped.activated_at = inv.activatedAt;
  if (inv.expiresAt !== undefined) mapped.expires_at = inv.expiresAt;
  if (inv.lastRoiAt !== undefined) mapped.last_roi_at = inv.lastRoiAt;
  if (inv.totalEarned !== undefined) mapped.total_earned = inv.totalEarned;
  if (inv.createdAt !== undefined) mapped.created_at = inv.createdAt;
  return mapped;
}

export async function fetchUserInvestmentsFromSupabase(): Promise<UserInvestment[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('user_investments')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) return null;
    return data.map(mapDbUserInvestmentToUserInvestment);
  } catch (err) {
    console.warn('[supabase] Exception in fetchUserInvestmentsFromSupabase:', err);
    return null;
  }
}

export async function upsertUserInvestmentInSupabase(inv: UserInvestment): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('user_investments')
      .upsert(mapUserInvestmentToDbUserInvestment(inv), { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert user investment:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertUserInvestmentInSupabase:', err);
    return false;
  }
}

// ─── Withdrawals Database Operations ───

export function mapDbWithdrawalToWithdrawal(row: any): WithdrawalRequest {
  return {
    id: row.id,
    userId: row.user_id,
    amount: typeof row.amount === 'number' ? row.amount : parseFloat(row.amount || '0'),
    method: row.method || '',
    status: (row.status || 'pending') as WithdrawalRequest['status'],
    details: row.details || undefined,
    txnId: row.txn_id || '',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapWithdrawalToDbWithdrawal(w: Partial<WithdrawalRequest>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (w.id !== undefined) mapped.id = w.id;
  if (w.userId !== undefined) mapped.user_id = w.userId;
  if (w.amount !== undefined) mapped.amount = w.amount;
  if (w.method !== undefined) mapped.method = w.method;
  if (w.status !== undefined) mapped.status = w.status;
  if (w.details !== undefined) mapped.details = w.details;
  if (w.txnId !== undefined) mapped.txn_id = w.txnId;
  if (w.createdAt !== undefined) mapped.created_at = w.createdAt;
  return mapped;
}

export async function fetchWithdrawalsFromSupabase(): Promise<WithdrawalRequest[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('withdrawals')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) return null;
    return data.map(mapDbWithdrawalToWithdrawal);
  } catch (err) {
    console.warn('[supabase] Exception in fetchWithdrawalsFromSupabase:', err);
    return null;
  }
}

export async function upsertWithdrawalInSupabase(w: WithdrawalRequest): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('withdrawals')
      .upsert(mapWithdrawalToDbWithdrawal(w), { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert withdrawal:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertWithdrawalInSupabase:', err);
    return false;
  }
}

// ─── Loans Database Operations ───

export function mapDbLoanToLoan(row: any): LoanApplication {
  return {
    id: row.id,
    userId: row.user_id,
    amount: typeof row.amount === 'number' ? row.amount : parseFloat(row.amount || '0'),
    purpose: row.purpose || '',
    duration: row.duration || '',
    status: (row.status || 'pending') as LoanApplication['status'],
    interestRate: row.interest_rate !== undefined && row.interest_rate !== null
      ? (typeof row.interest_rate === 'number' ? row.interest_rate : parseFloat(row.interest_rate))
      : undefined,
    approvedAt: row.approved_at || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapLoanToDbLoan(loan: Partial<LoanApplication>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (loan.id !== undefined) mapped.id = loan.id;
  if (loan.userId !== undefined) mapped.user_id = loan.userId;
  if (loan.amount !== undefined) mapped.amount = loan.amount;
  if (loan.purpose !== undefined) mapped.purpose = loan.purpose;
  if (loan.duration !== undefined) mapped.duration = loan.duration;
  if (loan.status !== undefined) mapped.status = loan.status;
  if (loan.interestRate !== undefined) mapped.interest_rate = loan.interestRate;
  if (loan.approvedAt !== undefined) mapped.approved_at = loan.approvedAt;
  if (loan.createdAt !== undefined) mapped.created_at = loan.createdAt;
  return mapped;
}

export async function fetchLoansFromSupabase(): Promise<LoanApplication[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('loans')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) return null;
    return data.map(mapDbLoanToLoan);
  } catch (err) {
    console.warn('[supabase] Exception in fetchLoansFromSupabase:', err);
    return null;
  }
}

export async function upsertLoanInSupabase(loan: LoanApplication): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('loans')
      .upsert(mapLoanToDbLoan(loan), { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert loan:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertLoanInSupabase:', err);
    return false;
  }
}

// ─── Beneficiaries Database Operations ───

export function mapDbBeneficiaryToBeneficiary(row: any): Beneficiary {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name || '',
    bankName: row.bank_name || '',
    accountNumber: row.account_number || '',
    routingNumber: row.routing_number || undefined,
    swiftCode: row.swift_code || undefined,
    isFavorite: Boolean(row.is_favorite),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapBeneficiaryToDbBeneficiary(b: Partial<Beneficiary>): Record<string, any> {
  const mapped: Record<string, any> = {};
  if (b.id !== undefined) mapped.id = b.id;
  if (b.userId !== undefined) mapped.user_id = b.userId;
  if (b.name !== undefined) mapped.name = b.name;
  if (b.bankName !== undefined) mapped.bank_name = b.bankName;
  if (b.accountNumber !== undefined) mapped.account_number = b.accountNumber;
  if (b.routingNumber !== undefined) mapped.routing_number = b.routingNumber;
  if (b.swiftCode !== undefined) mapped.swift_code = b.swiftCode;
  if (b.isFavorite !== undefined) mapped.is_favorite = b.isFavorite;
  if (b.createdAt !== undefined) mapped.created_at = b.createdAt;
  return mapped;
}

export async function fetchBeneficiariesFromSupabase(): Promise<Beneficiary[] | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('beneficiaries')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) return null;
    return data.map(mapDbBeneficiaryToBeneficiary);
  } catch (err) {
    console.warn('[supabase] Exception in fetchBeneficiariesFromSupabase:', err);
    return null;
  }
}

export async function upsertBeneficiaryInSupabase(b: Beneficiary): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('beneficiaries')
      .upsert(mapBeneficiaryToDbBeneficiary(b), { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert beneficiary:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertBeneficiaryInSupabase:', err);
    return false;
  }
}

export async function deleteBeneficiaryInSupabase(beneficiaryId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('beneficiaries')
      .delete()
      .eq('id', beneficiaryId);
    if (error) {
      console.warn('[supabase] Failed to delete beneficiary:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in deleteBeneficiaryInSupabase:', err);
    return false;
  }
}

// ─── App Settings & Admin Assignments Database Operations ───

export async function fetchAppSettingsFromSupabase(): Promise<AppSettings | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('settings')
      .eq('id', 'default')
      .limit(1);
    if (error || !data || data.length === 0) return null;
    return (data[0]?.settings as AppSettings) || null;
  } catch (err) {
    console.warn('[supabase] Exception in fetchAppSettingsFromSupabase:', err);
    return null;
  }
}

export async function upsertAppSettingsInSupabase(settings: AppSettings): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('app_settings')
      .upsert({ id: 'default', settings, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert app settings:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertAppSettingsInSupabase:', err);
    return false;
  }
}

export async function fetchAdminAssignmentsFromSupabase(): Promise<Record<string, string[]> | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('settings')
      .eq('id', 'admin_assignments')
      .limit(1);
    if (error || !data || data.length === 0) return null;
    return (data[0]?.settings as Record<string, string[]>) || null;
  } catch (err) {
    console.warn('[supabase] Exception in fetchAdminAssignmentsFromSupabase:', err);
    return null;
  }
}

export async function upsertAdminAssignmentsInSupabase(assignments: Record<string, string[]>): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('app_settings')
      .upsert({ id: 'admin_assignments', settings: assignments, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) {
      console.warn('[supabase] Failed to upsert admin assignments:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabase] Exception in upsertAdminAssignmentsInSupabase:', err);
    return false;
  }
}

// ─── Realtime Subscriptions (Native WebSockets) ───

let realtimeChannel: any = null;
let realtimeAdminChannel: any = null;
let realtimeTransactionChannel: any = null;
let realtimeNotificationChannel: any = null;

export function initSupabaseRealtime(
  onUserUpdate: (user: User) => void,
  onAdminUpdate?: (admin: Admin, eventType: string) => void,
  onTransactionUpdate?: (txn: Transaction, eventType: string) => void,
  onNotificationUpdate?: (notification: AppNotification, eventType: string) => void
): void {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;

  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
  }
  if (realtimeAdminChannel) {
    supabase.removeChannel(realtimeAdminChannel);
  }
  if (realtimeTransactionChannel) {
    supabase.removeChannel(realtimeTransactionChannel);
  }
  if (realtimeNotificationChannel) {
    supabase.removeChannel(realtimeNotificationChannel);
  }

  realtimeChannel = supabase
    .channel('public:users:realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'users' },
      (payload) => {
        const row = payload.new || payload.old;
        if (row) {
          const user = mapDbUserToUser(row);
          onUserUpdate(user);
        }
      }
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        // Realtime connection active
      }
    });

  if (onAdminUpdate) {
    realtimeAdminChannel = supabase
      .channel('public:admins:realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'admins' },
        (payload) => {
          const row = payload.new || payload.old;
          if (row) {
            const admin = mapDbAdminToAdmin(row);
            onAdminUpdate(admin, payload.eventType);
          }
        }
      )
      .subscribe();
  }

  if (onTransactionUpdate) {
    realtimeTransactionChannel = supabase
      .channel('public:transactions:realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions' },
        (payload) => {
          const row = payload.new || payload.old;
          if (row) {
            const txn = mapDbTransactionToTransaction(row);
            onTransactionUpdate(txn, payload.eventType);
          }
        }
      )
      .subscribe();
  }

  if (onNotificationUpdate) {
    realtimeNotificationChannel = supabase
      .channel('public:notifications:realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        (payload) => {
          const row = payload.new || payload.old;
          if (row) {
            onNotificationUpdate(mapDbNotificationToNotification(row), payload.eventType);
          }
        }
      )
      .subscribe();
  }
}
