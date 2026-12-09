import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LucideAngularModule } from 'lucide-angular';
import { CatalogProduct } from '../../models/product.models';
import { CatalogService } from '../../services/catalog.service';
import {
  ExchangeItemCondition,
  ExchangeOrderLookup,
  ExchangeOrderLookupItem,
  ExchangePaymentMethod,
  ExchangesService,
  ProductExchangeRecord,
} from '../../services/exchanges.service';

interface ReplacementSelection {
  product: CatalogProduct;
  quantity: number;
}

@Component({
  selector: 'app-exchanges',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  templateUrl: './exchanges.html',
  styleUrls: ['./exchanges.scss'],
})
export class Exchanges implements OnInit {
  private readonly exchangesService = inject(ExchangesService);
  private readonly catalogService = inject(CatalogService);
  private readonly snackBar = inject(MatSnackBar);

  activeTab = signal<'new' | 'history'>('new');

  // Busca de pedido
  orderQuery = signal('');
  isSearchingOrder = signal(false);
  foundOrders = signal<ExchangeOrderLookup[]>([]);
  selectedOrder = signal<ExchangeOrderLookup | null>(null);

  // Itens devolvidos: map orderItemId -> { quantity, condition }
  returnedMap = signal<Record<string, { quantity: number; condition: ExchangeItemCondition }>>({});

  // Busca de substituição
  productQuery = signal('');
  isSearchingProduct = signal(false);
  foundProducts = signal<CatalogProduct[]>([]);
  replacementList = signal<ReplacementSelection[]>([]);

  // Liquidação e envio
  reason = signal('');
  notes = signal('');
  refundMode = signal<'STORE_CREDIT' | 'CASH_REFUND'>('STORE_CREDIT');
  paymentMethod = signal<ExchangePaymentMethod>('PIX');
  isSubmitting = signal(false);

  // Histórico
  historySearch = signal('');
  isLoadingHistory = signal(false);
  exchangesHistory = signal<ProductExchangeRecord[]>([]);
  historyPage = signal(1);
  historyTotalPages = signal(1);

  returnedTotal = computed(() => {
    const order = this.selectedOrder();
    if (!order) return 0;
    const map = this.returnedMap();
    return order.items.reduce((sum, item) => {
      const sel = map[item.orderItemId];
      if (!sel || sel.quantity <= 0) return sum;
      return sum + item.unitPrice * sel.quantity;
    }, 0);
  });

  replacementTotal = computed(() =>
    this.replacementList().reduce(
      (sum, entry) => sum + Number(entry.product.price) * entry.quantity,
      0,
    ),
  );

  difference = computed(() => Number((this.replacementTotal() - this.returnedTotal()).toFixed(2)));

  ngOnInit(): void {
    this.loadHistory();
  }

  searchOrders(): void {
    const q = this.orderQuery().trim();
    if (q.length < 2) {
      this.toast('Digite ao menos 2 caracteres (código, CPF ou telefone).', true);
      return;
    }
    this.isSearchingOrder.set(true);
    this.exchangesService.lookupOrder(q).subscribe({
      next: (orders) => {
        this.foundOrders.set(orders);
        this.isSearchingOrder.set(false);
        if (orders.length === 1) {
          this.selectOrder(orders[0]);
        } else if (orders.length === 0) {
          this.toast('Nenhum pedido encontrado para esta busca.');
        }
      },
      error: (err) => {
        this.isSearchingOrder.set(false);
        this.toast(err?.error?.message || 'Erro ao buscar pedidos.', true);
      },
    });
  }

  selectOrder(order: ExchangeOrderLookup): void {
    this.selectedOrder.set(order);
    this.returnedMap.set({});
    this.replacementList.set([]);
    this.reason.set('');
    this.notes.set('');
  }

  setReturnQty(item: ExchangeOrderLookupItem, rawQty: unknown): void {
    const qty = Math.max(0, Math.min(item.availableToReturnQty, Math.floor(Number(rawQty) || 0)));
    const next = { ...this.returnedMap() };
    if (qty > 0) {
      next[item.orderItemId] = {
        quantity: qty,
        condition: next[item.orderItemId]?.condition ?? 'RESALE',
      };
    } else {
      delete next[item.orderItemId];
    }
    this.returnedMap.set(next);
  }

  setReturnCondition(orderItemId: string, condition: ExchangeItemCondition): void {
    const current = this.returnedMap();
    const existing = current[orderItemId];
    if (!existing) return;
    this.returnedMap.set({
      ...current,
      [orderItemId]: { ...existing, condition },
    });
  }

  searchProducts(): void {
    const q = this.productQuery().trim();
    if (!q) {
      this.foundProducts.set([]);
      return;
    }
    this.isSearchingProduct.set(true);
    this.catalogService.getProducts({ page: 1, limit: 15, search: q, isActive: true }).subscribe({
      next: (res) => {
        this.foundProducts.set(res.data ?? []);
        this.isSearchingProduct.set(false);
      },
      error: () => {
        this.isSearchingProduct.set(false);
      },
    });
  }

  addReplacement(product: CatalogProduct): void {
    const list = [...this.replacementList()];
    const existing = list.find((item) => item.product.id === product.id);
    if (existing) {
      existing.quantity += 1;
    } else {
      list.push({ product, quantity: 1 });
    }
    this.replacementList.set(list);
  }

  updateReplacementQty(productId: string, rawQty: unknown): void {
    const qty = Math.floor(Number(rawQty) || 0);
    if (qty <= 0) {
      this.replacementList.set(this.replacementList().filter((i) => i.product.id !== productId));
      return;
    }
    this.replacementList.set(
      this.replacementList().map((i) => (i.product.id === productId ? { ...i, quantity: qty } : i)),
    );
  }

  submitExchange(): void {
    const order = this.selectedOrder();
    if (!order) return;

    const returnedItems = Object.entries(this.returnedMap())
      .filter(([, val]) => val.quantity > 0)
      .map(([orderItemId, val]) => ({
        orderItemId,
        quantity: val.quantity,
        condition: val.condition,
      }));

    if (returnedItems.length === 0) {
      this.toast('Selecione ao menos um item devolvido.', true);
      return;
    }
    if (this.reason().trim().length < 3) {
      this.toast('Informe o motivo da troca.', true);
      return;
    }

    this.isSubmitting.set(true);
    this.exchangesService
      .create({
        orderId: order.id,
        reason: this.reason().trim(),
        returnedItems,
        replacementItems: this.replacementList().map((i) => ({
          productId: i.product.id,
          quantity: i.quantity,
        })),
        refundMode: this.refundMode(),
        ...(this.difference() > 0 ? { paymentMethod: this.paymentMethod() } : {}),
        ...(this.notes().trim() ? { notes: this.notes().trim() } : {}),
      })
      .subscribe({
        next: (created) => {
          this.isSubmitting.set(false);
          this.toast(`Troca ${created.code} registrada com sucesso!`);
          this.selectedOrder.set(null);
          this.foundOrders.set([]);
          this.orderQuery.set('');
          this.activeTab.set('history');
          this.loadHistory(1);
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.toast(err?.error?.message || 'Não foi possível concluir a troca.', true);
        },
      });
  }

  loadHistory(page = 1): void {
    this.isLoadingHistory.set(true);
    this.exchangesService.list(page, 20, this.historySearch()).subscribe({
      next: (res) => {
        this.exchangesHistory.set(res.data ?? []);
        this.historyPage.set(res.meta?.page ?? 1);
        this.historyTotalPages.set(res.meta?.totalPages ?? 1);
        this.isLoadingHistory.set(false);
      },
      error: () => {
        this.isLoadingHistory.set(false);
      },
    });
  }

  settlementLabel(type: ProductExchangeRecord['settlementType']): string {
    switch (type) {
      case 'EVEN':
        return 'Troca direta (sem diferença)';
      case 'CUSTOMER_PAYS':
        return 'Cliente pagou diferença';
      case 'STORE_CREDIT':
        return 'Crédito em loja';
      case 'CASH_REFUND':
        return 'Estorno em dinheiro';
    }
  }

  private toast(message: string, isError = false): void {
    this.snackBar.open(message, 'Fechar', {
      duration: 4000,
      panelClass: isError ? ['toast-error'] : ['toast-success'],
      horizontalPosition: 'end',
      verticalPosition: 'top',
    });
  }
}
