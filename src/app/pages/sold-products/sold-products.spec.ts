import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DollarSign,
  Download,
  FilterX,
  List,
  LoaderCircle,
  LucideAngularModule,
  Package,
  ReceiptText,
  RefreshCw,
  Search,
  TrendingUp,
  WalletCards,
} from 'lucide-angular';
import { SoldProducts } from './sold-products';
import { SalesConferenceService } from '../../services/sales-conference.service';

describe('SoldProducts', () => {
  let component: SoldProducts;
  let fixture: ComponentFixture<SoldProducts>;

  const mockSalesService = {
    getSoldProducts: () =>
      of({
        view: 'items' as const,
        data: [
          {
            id: 'item-1',
            orderId: 'ord-1',
            orderCode: 'HAV-PDV-1',
            soldAt: '2026-12-10T12:00:00.000Z',
            channel: 'POS' as const,
            deliveryMethod: 'PICKUP' as const,
            orderStatus: 'CONFIRMED',
            customerName: 'João Silva',
            customerPhone: '71999999999',
            customerCpf: null,
            sellerId: 'u1',
            sellerName: 'Havoc Atendente',
            type: 'product' as const,
            itemId: 'p1',
            itemName: '100 WHEY 900G MAX TITANIUM',
            brand: 'Max Titanium',
            sku: '10',
            barcode: '7899941200010',
            category: 'Whey Protein',
            currentStock: 8,
            quantity: 2,
            unitPrice: 150,
            grossTotal: 300,
            discountAllocated: 0,
            netRevenue: 300,
            unitCost: 90,
            totalCost: 180,
            profit: 120,
            marginPercent: 40,
            paymentSummary: 'Pix',
            paymentMethods: ['PIX' as const],
            fiscalStatus: 'AUTHORIZED',
            fiscalNumber: '5',
            fiscalSeries: '1',
          },
        ],
        meta: { total: 1, page: 1, limit: 25, totalPages: 1 },
        summary: {
          totalOrders: 1,
          totalUnits: 2,
          totalItemLines: 1,
          distinctProducts: 1,
          itemsGrossTotal: 300,
          itemsNetTotal: 300,
          ordersTotal: 300,
          ordersShippingTotal: 0,
          ordersDiscountTotal: 0,
          ordersFeesTotal: 0,
          ordersNetAfterFees: 300,
          costedRevenueTotal: 300,
          estimatedCostTotal: 180,
          estimatedProfitTotal: 120,
          estimatedMarginPercent: 40,
          costCoverageCount: 1,
          byPaymentMethod: { CASH: 0, PIX: 300, DEBIT_CARD: 0, CREDIT_CARD: 0 },
          byChannel: { POS: 300, STOREFRONT: 0 },
        },
        sellers: [{ id: 'u1', name: 'Havoc Atendente' }],
      }),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        SoldProducts,
        LucideAngularModule.pick({
          Calendar,
          ChevronDown,
          ChevronLeft,
          ChevronRight,
          ClipboardList,
          DollarSign,
          Download,
          FilterX,
          List,
          LoaderCircle,
          Package,
          ReceiptText,
          RefreshCw,
          Search,
          TrendingUp,
          WalletCards,
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: SalesConferenceService, useValue: mockSalesService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SoldProducts);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and render sold product rows and summary totals', () => {
    expect(component).toBeTruthy();
    expect(component.itemRows().length).toBe(1);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('100 WHEY 900G MAX TITANIUM');
    expect(el.textContent).toContain('HAV-PDV-1');
  });
});
