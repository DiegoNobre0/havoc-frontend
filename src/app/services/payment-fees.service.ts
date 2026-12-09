import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../environments/environment';

export type PaymentFeeChannel = 'POS' | 'STOREFRONT';
export type PaymentFeeMethod = 'CASH' | 'PIX' | 'DEBIT_CARD' | 'CREDIT_CARD';

export interface PaymentFeeRule {
  id?: string;
  channel: PaymentFeeChannel;
  method: PaymentFeeMethod;
  installments: number;
  feePercent: number;
  fixedFee: number;
  label?: string | null;
  isActive: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class PaymentFeesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/payment-fees`;

  list(channel?: PaymentFeeChannel): Observable<PaymentFeeRule[]> {
    let params = new HttpParams();
    if (channel) {
      params = params.set('channel', channel);
    }
    return this.http.get<PaymentFeeRule[]>(this.apiUrl, { params });
  }

  saveBulk(rules: PaymentFeeRule[]): Observable<PaymentFeeRule[]> {
    return this.http.put<PaymentFeeRule[]>(`${this.apiUrl}/bulk`, { rules });
  }

  delete(id: string): Observable<{ deleted: boolean; id: string }> {
    return this.http.delete<{ deleted: boolean; id: string }>(`${this.apiUrl}/${id}`);
  }
}
