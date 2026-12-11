import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../environments/environment';

export type SoldProductsView = 'items' | 'products';
export type SoldPaymentMethod = 'CASH' | 'PIX' | 'DEBIT_CARD' | 'CREDIT_CARD';

export interface SoldProductsFilters {
  page?: number;
  limit?: number;
  view?: SoldProductsView;
  search?: string;
  channel?: '' | 'POS' | 'STOREFRONT';
  deliveryMethod?: '' | 'PICKUP' | 'DELIVERY';
  paymentMethod?: '' | SoldPaymentMethod;
  status?: string;
  sellerId?: string;
  startDate?: string;
  endDate?: string;
}

export interface SoldItemRow {
  id: string;
  orderId: string;
  orderCode: string;
  soldAt: string;
  channel: 'POS' | 'STOREFRONT';
  deliveryMethod: 'PICKUP' | 'DELIVERY';
  orderStatus: string;
  customerName: string;
  customerPhone: string;
  customerCpf: string | null;
  sellerId: string | null;
  sellerName: string;
  type: 'product' | 'kit';
  itemId: string | null;
  itemName: string;
  brand: string | null;
  sku: string | null;
  barcode: string | null;
  category: string | null;
  currentStock: number | null;
  quantity: number;
  unitPrice: number;
  grossTotal: number;
  discountAllocated: number;
  netRevenue: number;
  unitCost: number | null;
  totalCost: number | null;
  profit: number | null;
  marginPercent: number | null;
  paymentSummary: string;
  paymentMethods: SoldPaymentMethod[];
  fiscalStatus: string | null;
  fiscalNumber: string | null;
  fiscalSeries: string | null;
}

export interface SoldProductRow {
  key: string;
  type: 'product' | 'kit';
  itemId: string | null;
  name: string;
  brand: string | null;
  sku: string | null;
  barcode: string | null;
  category: string | null;
  currentStock: number | null;
  unitsSold: number;
  ordersCount: number;
  grossRevenue: number;
  discountAllocated: number;
  netRevenue: number;
  avgUnitPrice: number;
  unitCost: number | null;
  totalCost: number | null;
  profit: number | null;
  marginPercent: number | null;
}

export interface SoldProductsSummary {
  totalOrders: number;
  totalUnits: number;
  totalItemLines: number;
  distinctProducts: number;
  itemsGrossTotal: number;
  itemsNetTotal: number;
  ordersTotal: number;
  ordersShippingTotal: number;
  ordersDiscountTotal: number;
  ordersFeesTotal: number;
  ordersNetAfterFees: number;
  costedRevenueTotal: number;
  estimatedCostTotal: number;
  estimatedProfitTotal: number;
  estimatedMarginPercent: number;
  costCoverageCount: number;
  byPaymentMethod: Record<SoldPaymentMethod, number>;
  byChannel: { POS: number; STOREFRONT: number };
}

export interface SoldProductsResponse<T = SoldItemRow | SoldProductRow> {
  view: SoldProductsView;
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
  summary: SoldProductsSummary;
  sellers: Array<{ id: string; name: string }>;
}

@Injectable({ providedIn: 'root' })
export class SalesConferenceService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/orders/sold-products`;

  getSoldProducts(filters: SoldProductsFilters): Observable<SoldProductsResponse> {
    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 25))
      .set('view', filters.view ?? 'items')
      .set('status', filters.status || 'VALID');

    if (filters.search?.trim()) params = params.set('search', filters.search.trim());
    if (filters.channel) params = params.set('channel', filters.channel);
    if (filters.deliveryMethod) params = params.set('deliveryMethod', filters.deliveryMethod);
    if (filters.paymentMethod) params = params.set('paymentMethod', filters.paymentMethod);
    if (filters.sellerId) params = params.set('sellerId', filters.sellerId);
    if (filters.startDate) params = params.set('startDate', filters.startDate);
    if (filters.endDate) params = params.set('endDate', filters.endDate);

    return this.http.get<SoldProductsResponse>(this.apiUrl, { params });
  }
}
