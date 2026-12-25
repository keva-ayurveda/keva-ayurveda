import type { AdminTabId } from '@store/core';
import { supabase } from './supabase';

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

async function authHeaders(): Promise<Record<string, string>> {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  get: <T>(path: string) => req<T>(path),
  post: <T>(path: string, body: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => req<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => req<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  del: <T>(path: string) => req<T>(path, { method: 'DELETE' }),
};

export interface AdminProduct {
  id: string;
  title: string;
  handle: string;
  status: 'draft' | 'active' | 'archived';
  productType: string | null;
  vendor: string | null;
  category: string | null;
  variantCount: number;
  available: number;
  priceAmount: number;
}

export interface AdminVariant {
  id: string;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  priceAmount: number;
  compareAtAmount: number | null;
  sku: string | null;
  isActive: boolean;
  available: number;
  position: number;
  weightGrams: number | null;
  lengthCm: number | null;
  breadthCm: number | null;
  heightCm: number | null;
  hsnCode: string | null;
  /** Paise per unit, for stock value and margin. Never shown to customers. */
  costAmount: number | null;
  /** Null uses the store's inventory setting. */
  lowStockThreshold: number | null;
  /** Stock held in lots with expiry dates; change it on the inventory page while units are on hand. */
  trackBatches: boolean;
}

export interface MetafieldDef {
  key: string;
  label: string;
  single?: boolean;
  options: string[];
}

/** The store's catalogue vocabulary plus suggestions (see packages/core/src/catalog-profile.ts). */
export interface ProductOptions {
  /** 1 to 3 variant option axes, in option1..3 order. */
  axes: { name: string; swatch: boolean; defaultValue: string; values: string[] }[];
  types: string[];
  categories: string[];
  vendors: string[];
  tags: string[];
  metafields: MetafieldDef[];
  defaults: {
    productType: string;
    weightGrams: number;
    parcelCm: [number, number, number];
    /** New variants start batch-tracked. */
    trackBatches?: boolean;
  };
}

export interface AdminCollection {
  id: string;
  title: string;
  handle: string;
}

export interface AdminCustomer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  marketingOptIn: boolean;
  ordersCount: number;
  /** Lifetime amount spent on paid orders, in paise. */
  amountSpent: number;
  location: string | null;
  createdAt: string;
}

export interface AdminAddress {
  id: string;
  type: 'shipping' | 'billing';
  name: string | null;
  phone: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
  isDefault: boolean;
}

export interface AdminCustomerOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: 'prepaid' | 'cod';
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  totalAmount: number;
  createdAt: string;
}

export interface AdminCustomerDetail extends AdminCustomer {
  addresses: AdminAddress[];
  orders: AdminCustomerOrder[];
}

export type StaffRole = 'owner' | 'manager' | 'staff';

export interface AdminStaffMember {
  userId: string;
  role: StaffRole;
  isActive: boolean;
  /** Admin tabs they may open; null = every tab (always null for owners). */
  tabs: AdminTabId[] | null;
  createdAt: string;
  email: string | null;
  name: string;
}

export interface SellerIdentity {
  name: string;
  gstin: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  returnAddressLine1: string;
  returnCity: string;
  returnState: string;
  returnPincode: string;
}

/** A store-wide feature switch, read-only here: the developer flips it in the `feature_flags` table. */
export interface FeatureFlag {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  updatedAt: string | null;
}

export interface AdminSettings {
  tax: { gstRate: number; inclusive: boolean };
  cod: { enabled: boolean; minOrderAmount: number; maxOrderAmount: number; advanceAmount: number };
  shipping: { rateAmount: number; freePrepaid: boolean };
  seller: SellerIdentity;
  returns: { enabled: boolean; windowDays: number };
  /** Read-only: the shipping carrier the server's env wires up (SHIPPING_PROVIDER, *_PICKUP_LOCATION). */
  carrier?: { name: string | null; configured: boolean; canBook: boolean; pickupLocation: string | null };
}

export type ReturnStatus =
  | 'requested'
  | 'approved'
  | 'pickup_scheduled'
  | 'in_transit'
  | 'received'
  | 'refunded'
  | 'rejected'
  | 'cancelled';

export interface AdminReturnSummary {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  status: ReturnStatus;
  reason: string;
  refundAmount: number;
  waybill: string | null;
  trackingUrl: string | null;
  requestedAt: string;
  paymentMethod: 'prepaid' | 'cod';
}

export interface AdminReturnItem {
  id: string;
  orderItemId: string;
  variantId: string | null;
  quantity: number;
  refundAmount: number;
  restocked: boolean;
  productTitle: string;
  variantTitle: string | null;
  sku: string | null;
  imageUrl: string | null;
}

export interface AdminReturnDetail extends Omit<AdminReturnSummary, 'customerName'> {
  comment: string | null;
  staffNote: string | null;
  carrier: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pickupAddress: any;
  approvedAt: string | null;
  pickedUpAt: string | null;
  receivedAt: string | null;
  closedAt: string | null;
  items: AdminReturnItem[];
}

export interface AdminPage {
  id: string;
  slug: string;
  title: string;
  body: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  status: 'draft' | 'published';
  /** 'page' renders at /policies/<slug> on the storefront; 'article' at /journal/<slug>. */
  type: 'page' | 'article';
  excerpt: string | null;
  coverImage: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

export interface AdminContentBlock {
  id: string;
  key: string;
  type: string;
  data: unknown;
  isActive: boolean;
  position: number;
}

/** A product image, tied to a colour (option2) or general when color is null. */
export interface MediaItem {
  color: string | null;
  url: string;
  alt?: string | null;
}

export interface AdminProductDetail {
  id: string;
  title: string;
  handle: string;
  description: string | null;
  productType: string | null;
  vendor: string | null;
  category: string | null;
  tags: string[];
  collectionIds: string[];
  status: 'draft' | 'active' | 'archived';
  variants: AdminVariant[];
  /** Category metafields: taxonomy key → chosen values (namespace 'category'). */
  metafields?: Record<string, string[]>;
  /** Product images grouped by colour. */
  media?: MediaItem[];
  /** GST in basis points (1800 = 18%); null uses the store rate. */
  taxRateBps: number | null;
  /** Prescription-only; checkout enforces it only when the store's prescription checks are on. */
  rxRequired: boolean;
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface AdminReview {
  id: string;
  productId: string;
  productTitle: string;
  productHandle: string;
  customerId: string;
  /** Full name as captured at submit time; the storefront shows only "First L." */
  authorName: string | null;
  authorEmail: string | null;
  rating: number;
  title: string | null;
  body: string | null;
  isVerifiedPurchase: boolean;
  status: ReviewStatus;
  staffReply: string | null;
  staffReplyAt: string | null;
  createdAt: string;
}

export interface ReviewCounts {
  pending: number;
  approved: number;
  rejected: number;
}

export type AppointmentStatus = 'new' | 'confirmed' | 'completed' | 'no_show' | 'cancelled';
export type AppointmentKind = 'appointment' | 'enquiry' | 'callback';

/** One line of `answers._notifications`: what the customer was sent about this appointment. */
export interface AppointmentNotificationEntry {
  key: string;
  kind: 'confirmation' | 'reminder';
  channel: 'session' | 'template' | 'none';
  /** A WhatsApp session message reads its live status: queued → sent → delivered (or failed). */
  outcome: 'queued' | 'sent' | 'delivered' | 'skipped' | 'failed' | 'sending';
  reason?: string;
  at: string;
}

/** A booking, enquiry or call-back request from the WhatsApp menu, the website form or the website chat. */
/** One consent record (consent, Keva-owned, see CONSENT.md). Null box = that source did not ask it. */
export interface ConsentView {
  code: string;
  source: string;
  contact: boolean | null;
  updates: boolean | null;
  wordingVersion: string | null;
  createdAt: string;
}

export interface AdminAppointment {
  id: string;
  kind: AppointmentKind;
  source: 'whatsapp' | 'website' | 'chatbot';
  status: AppointmentStatus;
  name: string | null;
  phone: string | null;
  email: string | null;
  waUserId: string | null;
  /** YYYY-MM-DD the customer asked for. */
  preferredDate: string | null;
  location: string | null;
  topic: string | null;
  heardFrom: string | null;
  /**
   * WhatsApp menu answers by answer key ({ id, title }), plus `_notifications`. Can describe a
   * health concern: shown to staff only.
   */
  answers: Record<string, unknown> | null;
  /** consent (Keva-owned, see CONSENT.md): the consent saved with this request, if any. */
  consentCode?: string | null;
  consent?: ConsentView | null;
  /** ISO, set once confirmed. */
  confirmedFor: string | null;
  assignedTo: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentUpdate {
  status?: AppointmentStatus;
  confirmedFor?: string | null;
  location?: string | null;
  note?: string | null;
  assignedTo?: string | null;
}

/** PATCH result. `notified` is present when the change should have told the customer. */
export interface AppointmentUpdateResult {
  appointment: AdminAppointment;
  notified?: boolean;
  channel?: 'session' | 'template';
  reason?: string;
}

export type ActivityType =
  | 'order_placed'
  | 'order_cancelled'
  | 'return_requested'
  | 'review_submitted'
  | 'customer_signup'
  | 'newsletter_signup'
  | 'message_failed'
  | 'appointment_requested';

/**
 * One entry in the admin activity feed. Assembled server-side from the store's own tables, so
 * `key` is synthetic ('<type>:<entity id>') rather than a row id — it is what read state is
 * recorded against.
 */
export interface AdminNotification {
  key: string;
  type: ActivityType;
  title: string;
  body: string | null;
  at: string;
  /** Admin route to open, or null when there is nothing to open. */
  href: string | null;
  read: boolean;
  /** Still needs someone to act on it. */
  attention: boolean;
}

export interface AdminNotificationFeed {
  items: AdminNotification[];
  /** Unread across the server's whole merge window, not just `items`. */
  unread: number;
  seenAt: string | null;
}
