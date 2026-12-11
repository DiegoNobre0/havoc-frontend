import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../environments/environment';

export type PosPaymentMethod = 'CASH' | 'PIX' | 'DEBIT_CARD' | 'CREDIT_CARD';
export type PosDeliveryMethod = 'PICKUP' | 'DELIVERY';

export interface PosShippingRule {
  id: string;
  name: string;
  type: 'BY_CEP' | 'BY_REGION' | 'BY_WEIGHT';
  region?: string | null;
  cep?: string | null;
  price: number;
  estimatedDays: number;
  isActive: boolean;
}

export interface PosSessionSummary {
  cashSales?: number | string;
  supplies?: number | string;
  withdrawals?: number | string;
  refunds?: number | string;
  adjustments?: number | string;
}

export interface PaymentConferenceItem {
  expected: number;
  counted: number;
  difference: number;
}

export interface PaymentConferenceSummary {
  cash: PaymentConferenceItem;
  pix: PaymentConferenceItem;
  debit: PaymentConferenceItem;
  credit: PaymentConferenceItem;
  totalExpected: number;
  totalCounted: number;
  totalDifference: number;
  hasDiscrepancy: boolean;
  blindClose: boolean;
}

export interface PosSessionSalesSummary {
  ordersCount: number;
  cancelledCount: number;
  itemsCount: number;
  subtotal: number;
  discount: number;
  shipping: number;
  grossTotal: number;
  paymentFees: number;
  netTotal: number;
  cashChangeTotal: number;
  byMethod: {
    cash: number;
    pix: number;
    debit: number;
    credit: number;
  };
}

export interface PosSession {
  id: string;
  status: 'OPEN' | 'CLOSED';
  openingBalance: number | string;
  expectedBalance?: number | string | null;
  countedBalance?: number | string | null;
  difference?: number | string | null;
  countedBreakdown?: Record<string, number> | null;
  paymentConference?: PaymentConferenceSummary | null;
  blindClose?: boolean;
  openedAt: string;
  closedAt?: string | null;
  notes?: string | null;
  openedBy?: { id: string; name: string } | null;
  closedBy?: { id: string; name: string } | null;
  operator?: { id?: string; name: string } | null;
  operatorName?: string | null;
  summary?: PosSessionSummary;
  salesSummary?: PosSessionSalesSummary | null;
}

export interface PosSessionsPage {
  data: PosSession[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface PosCustomerRequest {
  name?: string;
  cpf?: string;
  phone?: string;
}

export interface PosSaleItemRequest {
  type: 'product' | 'kit';
  id: string;
  quantity: number;
}

export interface PosPaymentRequest {
  method: PosPaymentMethod;
  amount: number;
  amountTendered?: number;
  installments?: number;
  authorizationCode?: string;
}

export interface CreatePosSaleRequest {
  customer?: PosCustomerRequest;
  items: PosSaleItemRequest[];
  deliveryMethod?: PosDeliveryMethod;
  shippingRuleId?: string;
  shippingCost?: number;
  deliveryAddress?: string;
  discount?: number;
  notes?: string;
  payments: PosPaymentRequest[];
}

export interface PosSaleResponse {
  order: {
    id: string;
    code: string;
    total: number | string;
    deliveryMethod?: PosDeliveryMethod | null;
    shippingCost?: number | string;
  };
  session: PosSession | null;
}

@Injectable({ providedIn: 'root' })
export class PosService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/pos`;

  getCurrentSession(): Observable<PosSession | null> {
    return this.http.get<PosSession | null>(`${this.apiUrl}/session/current`);
  }

  getShippingRules(): Observable<PosShippingRule[]> {
    return this.http.get<PosShippingRule[]>(`${this.apiUrl}/shipping-rules`);
  }

  getSessions(page = 1, limit = 20): Observable<PosSessionsPage> {
    const params = new HttpParams().set('page', page).set('limit', limit);
    return this.http.get<PosSessionsPage>(`${this.apiUrl}/sessions`, { params });
  }

  openSession(data: { openingBalance: number; notes?: string }): Observable<PosSession> {
    return this.http.post<PosSession>(`${this.apiUrl}/session/open`, data);
  }

  supply(sessionId: string, data: { amount: number; description: string }): Observable<PosSession> {
    return this.http.post<PosSession>(`${this.apiUrl}/session/${sessionId}/supply`, data);
  }

  withdrawal(
    sessionId: string,
    data: { amount: number; description: string },
  ): Observable<PosSession> {
    return this.http.post<PosSession>(`${this.apiUrl}/session/${sessionId}/withdrawal`, data);
  }

  closeSession(
    sessionId: string,
    data: {
      countedBalance: number;
      countedPix?: number;
      countedDebit?: number;
      countedCredit?: number;
      countedBreakdown?: Record<string, number>;
      notes?: string;
    },
  ): Observable<PosSession> {
    return this.http.post<PosSession>(`${this.apiUrl}/session/${sessionId}/close`, data);
  }

  createSale(data: CreatePosSaleRequest, idempotencyKey: string): Observable<PosSaleResponse> {
    const headers = new HttpHeaders().set('Idempotency-Key', idempotencyKey);
    return this.http.post<PosSaleResponse>(`${this.apiUrl}/sales`, data, { headers });
  }

  printSession(sessionId: string, kind: 'opening' | 'closing'): Observable<{ printed: boolean }> {
    return this.http.post<{ printed: boolean }>(`${this.apiUrl}/session/${sessionId}/print`, {
      kind,
    });
  }
}
