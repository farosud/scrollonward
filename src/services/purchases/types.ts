/**
 * Purchases, shaped like RevenueCat (react-native-purchases) but ours: the app
 * only ever sees these types, so the mock store (`mock.ts`) and the real SDK
 * (`revenuecat.ts`) are interchangeable behind `PurchasesService`.
 */
import type { SubscriptionState } from '@/src/domain/subscription';
import type { Region } from '@/src/types';

/**
 * The entitlement that unlocks the paid tier. The dashboard id is "pro"; the
 * name people see in the app stays "Plus" ("ScrollOnward Plus").
 */
export const ENTITLEMENT_ID = 'pro';

export const PACKAGE_ANNUAL = '$rc_annual';
export const PACKAGE_MONTHLY = '$rc_monthly';
/** The softer annual offer shown once after a closed onboarding paywall. */
export const PACKAGE_WINBACK = 'winback_annual';

export const OFFERING_DEFAULT = 'default';
export const OFFERING_WINBACK = 'winback';

export type PackageType = 'ANNUAL' | 'MONTHLY' | 'CUSTOM';

export type IntroPrice = {
  /** Length of the free trial, in days. */
  periodDays: number;
  /** As the store words it: "Free". */
  priceString: string;
};

export type Product = {
  identifier: string;
  title: string;
  price: number;
  /** The store's own formatting: "$59.99". */
  priceString: string;
  currencyCode: string;
  /** A free trial, when the product has one. Paid intro prices are not modeled. */
  introPrice: IntroPrice | null;
  /** Days in one billing period: 365 for a year, 30 for a month. */
  periodDays: number;
};

export type Package = {
  /** `$rc_annual`, `$rc_monthly` or the win-back id. */
  identifier: string;
  packageType: PackageType;
  product: Product;
  /** The offering this package was listed in. */
  offeringIdentifier: string;
};

export type Offering = {
  identifier: string;
  availablePackages: Package[];
  annual?: Package;
  monthly?: Package;
};

export type Offerings = {
  current: Offering | null;
  all: Record<string, Offering>;
};

export type EntitlementInfo = {
  identifier: string;
  isActive: boolean;
  willRenew: boolean;
  periodType: 'trial' | 'normal';
  productIdentifier: string;
  /** ISO dates. */
  latestPurchaseDate: string;
  expirationDate: string | null;
};

export type CustomerInfo = {
  originalAppUserId: string;
  entitlements: {
    active: Record<string, EntitlementInfo>;
    all: Record<string, EntitlementInfo>;
  };
  /** Product identifiers. */
  activeSubscriptions: string[];
  managementURL: string | null;
  /** When this was read, ISO. */
  requestDate: string;
};

export type PurchasesErrorCode = 'cancelled' | 'network' | 'store_problem' | 'already_purchased' | 'unknown';

/**
 * Every failure of a purchase or a restore. `userCancelled` is true when the
 * person closed the store sheet: that is not an error to show. An
 * `already_purchased` error carries the customer info the store answered with.
 */
export class PurchasesError extends Error {
  readonly code: PurchasesErrorCode;
  readonly userCancelled: boolean;
  readonly customerInfo?: CustomerInfo;

  constructor(code: PurchasesErrorCode, message?: string, extra: { customerInfo?: CustomerInfo } = {}) {
    super(message ?? code);
    this.name = 'PurchasesError';
    this.code = code;
    this.userCancelled = code === 'cancelled';
    this.customerInfo = extra.customerInfo;
    // `instanceof` survives the compile to ES5 classes.
    Object.setPrototypeOf(this, PurchasesError.prototype);
  }
}

export function isPurchasesError(error: unknown): error is PurchasesError {
  return error instanceof PurchasesError || (!!error && typeof error === 'object' && (error as { name?: unknown }).name === 'PurchasesError');
}

export interface PurchasesService {
  /** What is for sale in a storefront. The real store decides the storefront itself and ignores the argument. */
  getOfferings(region: Region): Promise<Offerings>;
  /** Rejects with a `PurchasesError`. */
  purchasePackage(pkg: Package): Promise<{ customerInfo: CustomerInfo }>;
  /** What the store account already owns. Empty customer info when there is nothing. */
  restorePurchases(): Promise<CustomerInfo>;
  /** Cheap and offline: the last known customer info. */
  getCustomerInfo(): Promise<CustomerInfo>;
  /**
   * Calls `listener` whenever the store reports new customer info (a renewal, a refund, a purchase on
   * another device). Returns the unsubscribe. Real store only: the mock never changes by itself.
   */
  subscribeCustomerInfo?(listener: (info: CustomerInfo) => void): () => void;
  /** Real store only: ties purchases to our own user id (the Supabase user), so the server and the store agree on who paid. */
  logIn?(userId: string): Promise<CustomerInfo>;
  logOut?(): Promise<CustomerInfo>;
  /**
   * Demo only: the plan the app holds becomes the mock store's, while the mock store has no record
   * of its own (a demo trial from a build that kept the purchase in the app's state, or one such
   * plan already ended by mistake, which comes back active). A real store has its own account, and
   * leaves this out.
   */
  adoptForDemo?(held: SubscriptionState): Promise<void>;
  /** Demo only: forgets what the mock store holds. A real store cannot, and leaves this out. */
  resetForDemo?(): Promise<void>;
}

export function emptyCustomerInfo(originalAppUserId: string, requestDate: string): CustomerInfo {
  return { originalAppUserId, entitlements: { active: {}, all: {} }, activeSubscriptions: [], managementURL: null, requestDate };
}
