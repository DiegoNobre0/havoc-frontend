import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatNativeDateModule, MatOptionModule, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LucideAngularModule } from 'lucide-angular';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import {
  SalesConferenceService,
  SoldItemRow,
  SoldPaymentMethod,
  SoldProductRow,
  SoldProductsFilters,
  SoldProductsSummary,
  SoldProductsView,
} from '../../services/sales-conference.service';

const EMPTY_SUMMARY: SoldProductsSummary = {
  totalOrders: 0,
  totalUnits: 0,
  totalItemLines: 0,
  distinctProducts: 0,
  itemsGrossTotal: 0,
  itemsNetTotal: 0,
  ordersTotal: 0,
  ordersShippingTotal: 0,
  ordersDiscountTotal: 0,
  ordersFeesTotal: 0,
  ordersNetAfterFees: 0,
  costedRevenueTotal: 0,
  estimatedCostTotal: 0,
  estimatedProfitTotal: 0,
  estimatedMarginPercent: 0,
  costCoverageCount: 0,
  byPaymentMethod: { CASH: 0, PIX: 0, DEBIT_CARD: 0, CREDIT_CARD: 0 },
  byChannel: { POS: 0, STOREFRONT: 0 },
};

type QuickRange = 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom';

function toLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localBoundaryIso(value: string, boundary: 'start' | 'end'): string | undefined {
  if (!value) return undefined;
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) return undefined;
  const [y, m, d] = parts;
  const date = new Date(
    y,
    m - 1,
    d,
    boundary === 'start' ? 0 : 23,
    boundary === 'start' ? 0 : 59,
    boundary === 'start' ? 0 : 59,
    boundary === 'start' ? 0 : 999,
  );
  return date.toISOString();
}

@Component({
  selector: 'app-sold-products',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideAngularModule,
    MatSelectModule,
    MatOptionModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatNativeDateModule,
    MatInputModule,
  ],
  providers: [provideNativeDateAdapter()],
  templateUrl: './sold-products.html',
  styleUrl: './sold-products.scss',
})
export class SoldProducts implements OnInit {
  private readonly salesService = inject(SalesConferenceService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly viewMode = signal<SoldProductsView>('items');
  readonly quickRange = signal<QuickRange>('today');
  readonly rows = signal<Array<SoldItemRow | SoldProductRow>>([]);
  readonly summary = signal<SoldProductsSummary>(EMPTY_SUMMARY);
  readonly sellers = signal<Array<{ id: string; name: string }>>([]);
  readonly isLoading = signal(true);
  readonly isExporting = signal(false);
  readonly currentPage = signal(1);
  readonly totalPages = signal(1);
  readonly totalItems = signal(0);
  readonly pageSize = 25;

  readonly filters = this.fb.group({
    search: [''],
    channel: ['' as '' | 'POS' | 'STOREFRONT'],
    deliveryMethod: ['' as '' | 'PICKUP' | 'DELIVERY'],
    paymentMethod: ['' as '' | SoldPaymentMethod],
    status: ['VALID'],
    sellerId: [''],
    startDate: [toLocalDateInput(new Date())],
    endDate: [toLocalDateInput(new Date())],
  });

  readonly itemRows = computed(() =>
    this.viewMode() === 'items' ? (this.rows() as SoldItemRow[]) : [],
  );
  readonly productRows = computed(() =>
    this.viewMode() === 'products' ? (this.rows() as SoldProductRow[]) : [],
  );

  ngOnInit(): void {
    this.filters.controls.search.valueChanges
      .pipe(debounceTime(320), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());

    this.loadData();
  }

  setViewMode(mode: SoldProductsView): void {
    if (this.viewMode() === mode) return;
    this.viewMode.set(mode);
    this.currentPage.set(1);
    this.loadData();
  }

  selectQuickRange(range: QuickRange): void {
    this.quickRange.set(range);
    const now = new Date();
    let start = '';
    let end = '';

    if (range === 'today') {
      start = toLocalDateInput(now);
      end = start;
    } else if (range === 'yesterday') {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      start = toLocalDateInput(yest);
      end = start;
    } else if (range === 'week') {
      const weekAgo = new Date(now);
      weekAgo.setDate(now.getDate() - 6);
      start = toLocalDateInput(weekAgo);
      end = toLocalDateInput(now);
    } else if (range === 'month') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      start = toLocalDateInput(monthStart);
      end = toLocalDateInput(now);
    }

    this.filters.patchValue({ startDate: start, endDate: end }, { emitEvent: false });
    this.currentPage.set(1);
    this.loadData();
  }

  applyFilters(): void {
    this.currentPage.set(1);
    this.loadData();
  }

  clearFilters(): void {
    const today = toLocalDateInput(new Date());
    this.quickRange.set('today');
    this.filters.reset(
      {
        search: '',
        channel: '',
        deliveryMethod: '',
        paymentMethod: '',
        status: 'VALID',
        sellerId: '',
        startDate: today,
        endDate: today,
      },
      { emitEvent: false },
    );
    this.currentPage.set(1);
    this.loadData();
  }

  dateFilterValue(field: 'startDate' | 'endDate'): Date | null {
    const raw = this.filters.controls[field].value;
    if (!raw) return null;
    const parts = raw.split('-').map(Number);
    if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) return null;
    const [y, m, d] = parts;
    return new Date(y, m - 1, d);
  }

  displayDateFilter(field: 'startDate' | 'endDate'): string {
    const date = this.dateFilterValue(field);
    if (!date) return 'dd/mm/aaaa';
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${date.getFullYear()}`;
  }

  onDateSelected(field: 'startDate' | 'endDate', value: Date | null): void {
    this.quickRange.set('custom');
    this.filters.controls[field].setValue(value ? toLocalDateInput(value) : '');
    this.applyFilters();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.currentPage()) return;
    this.currentPage.set(page);
    this.loadData();
  }

  loadData(): void {
    this.isLoading.set(true);
    this.salesService.getSoldProducts(this.buildFilters()).subscribe({
      next: (res) => {
        this.rows.set(res.data ?? []);
        this.summary.set(res.summary ?? EMPTY_SUMMARY);
        this.sellers.set(res.sellers ?? []);
        this.currentPage.set(res.meta?.page ?? 1);
        this.totalPages.set(res.meta?.totalPages ?? 1);
        this.totalItems.set(res.meta?.total ?? 0);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.snackBar.open(
          err?.error?.message || 'Não foi possível carregar os produtos vendidos.',
          'Fechar',
          { duration: 5000, horizontalPosition: 'right', verticalPosition: 'top' },
        );
      },
    });
  }

  exportCsv(): void {
    if (this.isExporting()) return;
    this.isExporting.set(true);
    const exportFilters: SoldProductsFilters = { ...this.buildFilters(), page: 1, limit: 200 };
    this.salesService.getSoldProducts(exportFilters).subscribe({
      next: (res) => {
        const csv = this.buildCsv(res.view, res.data);
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = window.document.createElement('a');
        a.href = url;
        a.download = `conferencia-vendas-${this.viewMode()}-${toLocalDateInput(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.isExporting.set(false);
      },
      error: () => {
        this.isExporting.set(false);
        this.snackBar.open('Não foi possível exportar o CSV.', 'Fechar', {
          duration: 4000,
          horizontalPosition: 'right',
          verticalPosition: 'top',
        });
      },
    });
  }

  private buildFilters(): SoldProductsFilters {
    const raw = this.filters.getRawValue();
    return {
      page: this.currentPage(),
      limit: this.pageSize,
      view: this.viewMode(),
      search: raw.search,
      channel: raw.channel,
      deliveryMethod: raw.deliveryMethod,
      paymentMethod: raw.paymentMethod,
      status: raw.status,
      sellerId: raw.sellerId,
      startDate: localBoundaryIso(raw.startDate, 'start'),
      endDate: localBoundaryIso(raw.endDate, 'end'),
    };
  }

  private buildCsv(view: SoldProductsView, data: Array<SoldItemRow | SoldProductRow>): string {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    if (view === 'products') {
      const header = [
        'Produto',
        'Marca',
        'SKU',
        'Código de Barras',
        'Categoria',
        'Estoque Atual',
        'Pedidos',
        'Qtd Vendida',
        'Preço Médio',
        'Bruto',
        'Desconto',
        'Líquido',
        'Custo Total',
        'Lucro',
        'Margem %',
      ];
      const lines = (data as SoldProductRow[]).map((r) =>
        [
          r.name,
          r.brand ?? '',
          r.sku ?? '',
          r.barcode ?? '',
          r.category ?? '',
          r.currentStock ?? '',
          r.ordersCount,
          r.unitsSold,
          r.avgUnitPrice.toFixed(2),
          r.grossRevenue.toFixed(2),
          r.discountAllocated.toFixed(2),
          r.netRevenue.toFixed(2),
          r.totalCost !== null ? r.totalCost.toFixed(2) : '',
          r.profit !== null ? r.profit.toFixed(2) : '',
          r.marginPercent !== null ? `${r.marginPercent.toFixed(2)}%` : '',
        ]
          .map(esc)
          .join(';'),
      );
      return [header.map(esc).join(';'), ...lines].join('\n');
    }

    const header = [
      'Data/Hora',
      'Pedido',
      'Canal',
      'Entrega',
      'Status',
      'Cliente',
      'CPF',
      'Vendedor',
      'Produto',
      'Marca',
      'SKU',
      'Código de Barras',
      'Qtd',
      'Unitário',
      'Bruto',
      'Desconto',
      'Líquido',
      'Custo Total',
      'Lucro',
      'Pagamento',
      'NFC-e',
    ];
    const lines = (data as SoldItemRow[]).map((r) =>
      [
        this.formatDate(r.soldAt),
        r.orderCode,
        this.channelLabel(r.channel),
        r.deliveryMethod === 'DELIVERY' ? 'Entrega' : 'Balcão',
        this.statusLabel(r.orderStatus),
        r.customerName,
        r.customerCpf ?? '',
        r.sellerName,
        r.itemName,
        r.brand ?? '',
        r.sku ?? '',
        r.barcode ?? '',
        r.quantity,
        r.unitPrice.toFixed(2),
        r.grossTotal.toFixed(2),
        r.discountAllocated.toFixed(2),
        r.netRevenue.toFixed(2),
        r.totalCost !== null ? r.totalCost.toFixed(2) : '',
        r.profit !== null ? r.profit.toFixed(2) : '',
        r.paymentSummary,
        r.fiscalNumber ? `${r.fiscalNumber} (${r.fiscalStatus})` : (r.fiscalStatus ?? 'Sem NFC-e'),
      ]
        .map(esc)
        .join(';'),
    );
    return [header.map(esc).join(';'), ...lines].join('\n');
  }

  formatCurrency(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
      Number(value) || 0,
    );
  }

  formatDate(value: string): string {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  channelLabel(channel: 'POS' | 'STOREFRONT'): string {
    return channel === 'POS' ? 'PDV / Caixa' : 'Loja Online';
  }

  statusLabel(status: string): string {
    const map: Record<string, string> = {
      CONFIRMED: 'Confirmado',
      PROCESSING: 'Em preparo',
      SHIPPED: 'Enviado / Pronto',
      DELIVERED: 'Entregue',
      PENDING: 'Pendente',
      CANCELLED: 'Cancelado',
      REFUNDED: 'Estornado',
    };
    return map[status] ?? status;
  }

  statusTone(status: string): string {
    if (status === 'CONFIRMED' || status === 'DELIVERED') return 'success';
    if (status === 'PROCESSING' || status === 'SHIPPED' || status === 'PENDING') return 'warning';
    if (status === 'CANCELLED' || status === 'REFUNDED') return 'danger';
    return 'muted';
  }

  fiscalLabel(row: SoldItemRow): string {
    if (!row.fiscalStatus) return 'Sem NFC-e';
    const num = row.fiscalNumber ? ` nº ${row.fiscalNumber}` : '';
    if (row.fiscalStatus === 'AUTHORIZED') return `NFC-e${num}`;
    if (row.fiscalStatus === 'CANCELLED') return `Cancelada${num}`;
    return `${row.fiscalStatus}${num}`;
  }
}
