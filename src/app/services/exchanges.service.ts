import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../environments/environment';

export type ExchangeItemCondition = 'RESALE' | 'DAMAGED';
export type ExchangeSettlementType = 'EVEN' | 'CUSTOMER_PAYS' | 'STORE_CREDIT' | 'CASH_REFUND';
export type ExchangePaymentMethod = 'CASH' | 'PIX' | 'DEBIT_CARD' | 'CREDIT_CARD';

export interface ExchangeOrderLookupItem {
  orderItemId: string;
  productId: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  quantity: number;
  alreadyReturnedQty: number;
  availableToReturnQty: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ExchangeOrderLookup {
  id: string;
  code: string;
  channel: 'POS' | 'STOREFRONT';
  status: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerCpf: string | null;
  total: number;
  createdAt: string;
  customer: {
    id: string;
    name: string;
    phone: string | null;
    cpf: string | null;
    storeCredit: number;
  } | null;
  items: ExchangeOrderLookupItem[];
}

export interface ProductExchangeRecord {
  id: string;
  code: string;
  orderId: string;
  reason: string;
  returnedTotal: number;
  replacementTotal: number;
  difference: number;
  settlementType: ExchangeSettlementType;
  paymentMethod: ExchangePaymentMethod | null;
  notes: string | null;
  createdAt: string;
  order: {
    id: string;
    code: string;
    channel: 'POS' | 'STOREFRONT';
    customerName: string;
    customerPhone: string;
  };
  customer: {
    id: string;
    name: string;
    storeCredit: number;
  } | null;
  user: { id: string; name: string };
  returnedItems: Array<{
    id: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    condition: ExchangeItemCondition;
    product: { id: string; name: string; sku: string | null };
  }>;
  replacementItems: Array<{
    id: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    product: { id: string; name: string; sku: string | null };
  }>;
}

export interface CreateExchangeRequest {
  orderId: string;
  reason: string;
  returnedItems: Array<{
    orderItemId: string;
    quantity: number;
    condition: ExchangeItemCondition;
  }>;
  replacementItems: Array<{
    productId: string;
    quantity: number;
  }>;
  refundMode: 'STORE_CREDIT' | 'CASH_REFUND';
  paymentMethod?: ExchangePaymentMethod;
  notes?: string;
}

@Injectable({
  providedIn: 'root',
})
export class ExchangesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/exchanges`;

  lookupOrder(q: string): Observable<ExchangeOrderLookup[]> {
    const params = new HttpParams().set('q', q);
    return this.http.get<ExchangeOrderLookup[]>(`${this.apiUrl}/lookup-order`, { params });
  }

  list(
    page = 1,
    limit = 20,
    search = '',
  ): Observable<{
    data: ProductExchangeRecord[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }> {
    let params = new HttpParams().set('page', page).set('limit', limit);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<{
      data: ProductExchangeRecord[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(this.apiUrl, { params });
  }

  create(payload: CreateExchangeRequest): Observable<ProductExchangeRecord> {
    return this.http.post<ProductExchangeRecord>(this.apiUrl, payload);
  }
}
