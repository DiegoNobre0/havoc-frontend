import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../environments/environment';

export interface CustomerListItem {
  id: string;
  name: string;
  phone: string | null;
  cpf: string | null;
  email: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  storeCredit: number;
  storefrontConsent: boolean;
  ordersCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  createdAt: string;
}

export interface CustomerOrderItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface CustomerOrderSummary {
  id: string;
  code: string;
  status: string;
  channel: 'STOREFRONT' | 'POS';
  paymentMethod: string | null;
  total: number;
  createdAt: string;
  items: CustomerOrderItem[];
}

export interface CustomerDetail {
  id: string;
  name: string;
  phone: string | null;
  cpf: string | null;
  email: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  reference: string | null;
  notes: string | null;
  storefrontConsent: boolean;
  storeCredit: number;
  createdAt: string;
  updatedAt: string;
  summary: {
    ordersCount: number;
    totalSpent: number;
    averageTicket: number;
  };
  orders: CustomerOrderSummary[];
}

export interface PosCustomerLookupResult {
  found: boolean;
  customer: {
    id: string;
    name: string;
    phone: string | null;
    cpf: string | null;
    email: string | null;
    storeCredit: number;
    ordersCount: number;
  } | null;
}

export interface SaveCustomerPayload {
  name: string;
  phone?: string | null;
  cpf?: string | null;
  email?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  reference?: string | null;
  notes?: string | null;
}

export interface PaginatedCustomersResponse {
  data: CustomerListItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

@Injectable({
  providedIn: 'root',
})
export class CustomersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/customers`;

  list(params: { page: number; limit: number; search?: string }): Observable<PaginatedCustomersResponse> {
    let httpParams = new HttpParams()
      .set('page', params.page)
      .set('limit', params.limit);

    if (params.search?.trim()) {
      httpParams = httpParams.set('search', params.search.trim());
    }

    return this.http.get<PaginatedCustomersResponse>(this.baseUrl, { params: httpParams });
  }

  lookupForPos(query: { phone?: string; cpf?: string; query?: string }): Observable<PosCustomerLookupResult> {
    let params = new HttpParams();
    if (query.cpf) params = params.set('cpf', query.cpf);
    if (query.phone) params = params.set('phone', query.phone);
    if (query.query) params = params.set('query', query.query);
    return this.http.get<PosCustomerLookupResult>(`${this.baseUrl}/lookup`, { params });
  }

  getById(id: string): Observable<CustomerDetail> {
    return this.http.get<CustomerDetail>(`${this.baseUrl}/${id}`);
  }

  create(payload: SaveCustomerPayload): Observable<CustomerListItem> {
    return this.http.post<CustomerListItem>(this.baseUrl, payload);
  }

  update(id: string, payload: SaveCustomerPayload): Observable<CustomerListItem> {
    return this.http.put<CustomerListItem>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/${id}`);
  }
}
