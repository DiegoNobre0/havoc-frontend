import { importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { LucideAngularModule, icons } from 'lucide-angular';
import { provideEnvironmentNgxMask } from 'ngx-mask';
import { of, throwError } from 'rxjs';

import { CatalogProduct } from '../../models/product.models';
import { AuthService } from '../../services/auth.service';
import { CatalogService } from '../../services/catalog.service';
import { PosService } from '../../services/pos.service';
import { FiscalService } from '../../services/fiscal.service';
import { CustomersService } from '../../services/customers.service';
import { Pos } from './pos';

describe('Pos', () => {
  let component: Pos;
  let fixture: ComponentFixture<Pos>;
  let catalogService: {
    resolveProduct: ReturnType<typeof vi.fn>;
    getProducts: ReturnType<typeof vi.fn>;
    getKits: ReturnType<typeof vi.fn>;
  };
  let posService: {
    getCurrentSession: ReturnType<typeof vi.fn>;
    getShippingRules: ReturnType<typeof vi.fn>;
    createSale: ReturnType<typeof vi.fn>;
    closeSession: ReturnType<typeof vi.fn>;
    printSession: ReturnType<typeof vi.fn>;
  };
  let fiscalService: {
    issueOrder: ReturnType<typeof vi.fn>;
    downloadPdf: ReturnType<typeof vi.fn>;
    downloadXml: ReturnType<typeof vi.fn>;
    reconcileOrder: ReturnType<typeof vi.fn>;
    retryOrder: ReturnType<typeof vi.fn>;
  };
  let dialog: { open: ReturnType<typeof vi.fn> };

  const product: CatalogProduct = {
    id: 'product-1',
    name: 'Creatina 300g',
    price: 50,
    stock: 3,
    sku: 'CRE-300',
    barcodes: [],
    controlsBatch: false,
    isActive: true,
  };

  beforeEach(async () => {
    catalogService = {
      resolveProduct: vi.fn(() => of(product)),
      getProducts: vi.fn(() =>
        of({ data: [], meta: { total: 0, page: 1, limit: 12, totalPages: 0 } }),
      ),
      getKits: vi.fn(() => of({ data: [] })),
    };
    posService = {
      getCurrentSession: vi.fn(() => of(null)),
      getShippingRules: vi.fn(() =>
        of([
          {
            id: 'rule-centro',
            name: 'Motoboy Centro',
            type: 'BY_REGION',
            region: 'Centro',
            price: 10,
            estimatedDays: 1,
            isActive: true,
          },
        ]),
      ),
      createSale: vi.fn(() =>
        of({ order: { id: 'sale-1', code: 'HAV-PDV-123', total: 50 }, session: null }),
      ),
      closeSession: vi.fn(() =>
        of({
          id: 'session-1',
          status: 'CLOSED',
          openingBalance: 100,
          expectedBalance: 350,
          countedBalance: 350,
          difference: 0,
          blindClose: false,
          openedAt: '2026-12-10T12:00:00.000Z',
          closedAt: '2026-12-10T20:00:00.000Z',
          openedBy: { id: 'u1', name: 'Havoc Adm' },
          closedBy: { id: 'u1', name: 'Havoc Adm' },
          summary: { supplies: 50, withdrawals: 0, cashSales: 200, refunds: 0, adjustments: 0 },
          salesSummary: {
            ordersCount: 4,
            cancelledCount: 0,
            itemsCount: 7,
            subtotal: 600,
            discount: 20,
            shipping: 0,
            grossTotal: 580,
            paymentFees: 12.5,
            netTotal: 567.5,
            cashChangeTotal: 15,
            byMethod: { cash: 200, pix: 180, debit: 100, credit: 100 },
          },
          paymentConference: {
            cash: { expected: 350, counted: 350, difference: 0 },
            pix: { expected: 180, counted: 180, difference: 0 },
            debit: { expected: 100, counted: 100, difference: 0 },
            credit: { expected: 100, counted: 100, difference: 0 },
            totalExpected: 730,
            totalCounted: 730,
            totalDifference: 0,
            hasDiscrepancy: false,
            blindClose: false,
          },
        }),
      ),
      printSession: vi.fn(() => of({ printed: true })),
    };
    fiscalService = {
      issueOrder: vi.fn(() =>
        of({
          id: 'document-1',
          status: 'AUTHORIZED',
          canRetry: false,
          pdfAvailable: true,
          xmlAvailable: true,
        }),
      ),
      downloadPdf: vi.fn(() => of(new Blob(['pdf']))),
      downloadXml: vi.fn(() => of(new Blob(['xml']))),
      reconcileOrder: vi.fn(() =>
        of({
          id: 'document-1',
          status: 'CANCELLED',
          canRetry: false,
          pdfAvailable: true,
          xmlAvailable: true,
          cancellationStatus: 'CONFIRMED',
          cancellationPdfAvailable: true,
          cancellationXmlAvailable: true,
        }),
      ),
      retryOrder: vi.fn(() =>
        of({
          id: 'document-2',
          status: 'PROCESSING',
          canRetry: false,
          pdfAvailable: false,
          xmlAvailable: false,
          cancellationStatus: null,
          cancellationPdfAvailable: false,
          cancellationXmlAvailable: false,
        }),
      ),
    };
    dialog = { open: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [Pos],
      providers: [
        importProvidersFrom(LucideAngularModule.pick(icons)),
        provideEnvironmentNgxMask(),
        { provide: CatalogService, useValue: catalogService },
        {
          provide: PosService,
          useValue: {
            ...posService,
            openSession: vi.fn(),
            supply: vi.fn(),
            withdrawal: vi.fn(),
          },
        },
        { provide: FiscalService, useValue: fiscalService },
        {
          provide: CustomersService,
          useValue: { lookupForPos: vi.fn(() => of({ found: false, customer: null })) },
        },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ id: 'user-1', name: 'Operador', role: 'OPERADOR' }) },
        },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Pos);
    component = fixture.componentInstance;
    component.ngOnInit();
    component.session.set({
      id: 'session-1',
      status: 'OPEN',
      openingBalance: 100,
      expectedBalance: 100,
      openedAt: '2026-11-17T10:00:00.000Z',
    });
  });

  it('resolves a scanner code and increments the cart item', () => {
    component.scannerForm.setValue({ code: '7890000000001' });
    component.submitScanner();
    component.scannerForm.setValue({ code: '7890000000001' });
    component.submitScanner();

    expect(catalogService.resolveProduct).toHaveBeenCalledTimes(2);
    expect(component.cart()).toEqual([
      expect.objectContaining({ id: 'product-1', type: 'product', quantity: 2 }),
    ]);
    expect(component.scannerForm.controls.code.value).toBe('');
  });

  it('calculates subtotal, discount, total and cash change', () => {
    component.addProduct(product);
    component.changeQuantity(component.cart()[0], 1);
    component.saleForm.controls.discount.setValue(10);
    component.openModal('payment');
    component.payments.at(0).controls.amount.setValue(90);
    component.payments.at(0).controls.amountTendered.setValue(100);

    expect(component.subtotal()).toBe(100);
    expect(component.total()).toBe(90);
    expect(component.paymentTotal()).toBe(90);
    expect(component.changeDue()).toBe(10);
    expect(component.paymentIsValid()).toBe(true);
  });

  it('validates split payments and builds the API payload', () => {
    component.addProduct(product);
    component.customerForm.setValue({ name: 'Maria', cpf: '12345678900', phone: '71999999999' });
    component.openModal('payment');
    component.payments.at(0).patchValue({ method: 'CASH', amount: 20, amountTendered: 30 });
    component.addPayment();
    component.payments.at(1).patchValue({ method: 'CREDIT_CARD', amount: 30, installments: 3 });

    expect(component.paymentRemaining()).toBe(0);
    expect(component.paymentIsValid()).toBe(true);
    expect(component.buildSalePayload()).toEqual({
      customer: { name: 'Maria', cpf: '12345678900', phone: '71999999999' },
      items: [{ type: 'product', id: 'product-1', quantity: 1 }],
      deliveryMethod: 'PICKUP',
      payments: [
        { method: 'CASH', amount: 20, amountTendered: 30 },
        { method: 'CREDIT_CARD', amount: 30, installments: 3 },
      ],
    });
  });

  it('rejects more than one cash payment in a split sale', () => {
    component.addProduct(product);
    component.openModal('payment');
    component.payments.at(0).patchValue({ method: 'CASH', amount: 20, amountTendered: 20 });
    component.addPayment();
    component.payments.at(1).patchValue({ method: 'CASH', amount: 30, amountTendered: 30 });

    expect(component.paymentRemaining()).toBe(0);
    expect(component.paymentIsValid()).toBe(false);
  });

  it('preserves the idempotency key when retrying an unchanged sale', () => {
    posService.createSale.mockReturnValue(throwError(() => ({ error: { message: 'Falha' } })));
    component.addProduct(product);
    component.openModal('payment');

    component.submitSale();
    component.submitSale();

    const firstKey = posService.createSale.mock.calls[0][1];
    const secondKey = posService.createSale.mock.calls[1][1];
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });

  it('preserves the order id and issues and downloads the NFC-e on demand', () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:test'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    component.addProduct(product);
    component.openModal('payment');

    component.submitSale();

    expect(component.lastSale()).toEqual(expect.objectContaining({ id: 'sale-1' }));
    component.issueNfce();
    expect(fiscalService.issueOrder).toHaveBeenCalledWith('sale-1');
    expect(component.fiscalDocument()?.status).toBe('AUTHORIZED');

    component.downloadFiscal('pdf');
    component.downloadFiscal('xml');
    expect(fiscalService.downloadPdf).toHaveBeenCalledWith('sale-1');
    expect(fiscalService.downloadXml).toHaveBeenCalledWith('sale-1');
  });

  it('reconciles the last NFC-e and recognizes the cancelled status', () => {
    component.lastSale.set({ id: 'sale-1', code: 'HAV-PDV-123', total: 50 });
    component.fiscalDocument.set({
      id: 'document-1',
      status: 'AUTHORIZED',
      canRetry: false,
      pdfAvailable: true,
      xmlAvailable: true,
      cancellationStatus: 'UNKNOWN',
      cancellationPdfAvailable: false,
      cancellationXmlAvailable: false,
    });

    expect(component.canReconcileFiscal(component.fiscalDocument())).toBe(true);
    component.reconcileFiscal();

    expect(fiscalService.reconcileOrder).toHaveBeenCalledWith('sale-1');
    expect(component.isFiscalCancelled(component.fiscalDocument())).toBe(true);
  });

  it('confirms and uses retry instead of issue for a rejected NFC-e', () => {
    component.lastSale.set({ id: 'sale-1', code: 'HAV-PDV-123', total: 50 });
    component.fiscalDocument.set({
      id: 'document-1',
      status: 'REJECTED',
      canRetry: true,
      pdfAvailable: false,
      xmlAvailable: false,
      cancellationStatus: null,
      cancellationPdfAvailable: false,
      cancellationXmlAvailable: false,
    });
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });

    component.requestFiscalRetry();

    expect(fiscalService.retryOrder).toHaveBeenCalledWith('sale-1', expect.any(String));
    expect(fiscalService.issueOrder).not.toHaveBeenCalled();
    expect(component.fiscalDocument()?.status).toBe('PROCESSING');
  });

  it('marks fiscal outcome as unknown without fabricating a processing document on ambiguous error', () => {
    fiscalService.issueOrder.mockReturnValue(throwError(() => ({ status: 0 })));
    component.lastSale.set({ id: 'sale-1', code: 'HAV-PDV-123', total: 50 });

    component.issueNfce();

    expect(component.fiscalDocument()).toBeNull();
    expect(component.fiscalOutcomeUnknown()).toBe(true);
    expect(component.canReconcileFiscal(component.fiscalDocument())).toBe(true);
  });

  it('keeps fiscal outcome non-reconcilable when fiscal emission is disabled in environment', () => {
    fiscalService.issueOrder.mockReturnValue(
      throwError(() => ({
        status: 503,
        error: { code: 'FISCAL_EMISSION_DISABLED', message: 'Emissão desativada.' },
      })),
    );
    component.lastSale.set({ id: 'sale-1', code: 'HAV-PDV-123', total: 50 });

    component.issueNfce();

    expect(component.fiscalDocument()).toBeNull();
    expect(component.fiscalOutcomeUnknown()).toBe(false);
    expect(component.canReconcileFiscal(null)).toBe(false);
    expect(component.fiscalStatusMessage()).toContain('Emissão desativada');
  });

  it('defaults issueNfce to true for normal products and disables it unchecked for kits', () => {
    component.addProduct(product);
    component.openModal('payment');
    expect(component.paymentForm.controls.issueNfce.value).toBe(true);
    expect(component.paymentForm.controls.issueNfce.enabled).toBe(true);

    component.closeModal();
    component.addKit({
      id: 'kit-1',
      name: 'Kit Treino',
      finalPrice: 120,
      isActive: true,
    });
    component.openModal('payment');
    expect(component.paymentForm.controls.issueNfce.getRawValue()).toBe(false);
    expect(component.paymentForm.controls.issueNfce.disabled).toBe(true);
  });

  it('refreshes active search results after completing a sale so stock updates immediately', async () => {
    fixture.detectChanges();
    component.session.set({
      id: 'session-1',
      status: 'OPEN',
      openingBalance: 100,
      expectedBalance: 100,
      openedAt: '2026-11-17T10:00:00.000Z',
    });
    component.searchControl.setValue('Whey');
    await new Promise((resolve) => setTimeout(resolve, 350));
    const callsBefore = catalogService.getProducts.mock.calls.length;
    expect(callsBefore).toBeGreaterThan(0);

    component.addProduct(product);
    component.openModal('payment');
    component.submitSale();

    expect(catalogService.getProducts.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('never retries unknown, processing, authorized or cancelled documents', () => {
    component.lastSale.set({ id: 'sale-1', code: 'HAV-PDV-123', total: 50 });

    for (const status of ['UNKNOWN', 'PROCESSING', 'AUTHORIZED', 'CANCELLED']) {
      component.fiscalDocument.set({
        id: 'document-1',
        status,
        canRetry: true,
        pdfAvailable: false,
        xmlAvailable: false,
        cancellationStatus: null,
        cancellationPdfAvailable: false,
        cancellationXmlAvailable: false,
      });
      component.requestFiscalRetry();
    }

    expect(dialog.open).not.toHaveBeenCalled();
    expect(fiscalService.retryOrder).not.toHaveBeenCalled();
  });

  it('defaults to PICKUP and applies registered shipping rule total when switched to DELIVERY', () => {
    fixture.detectChanges();
    component.session.set({
      id: 'session-1',
      status: 'OPEN',
      openingBalance: 100,
      expectedBalance: 100,
      openedAt: '2026-11-17T10:00:00.000Z',
    });
    component.addProduct(product);

    expect(component.deliveryMethod()).toBe('PICKUP');
    expect(component.shippingCost()).toBe(0);
    expect(component.total()).toBe(50);

    component.setDeliveryMethod('DELIVERY');
    expect(component.deliveryMethod()).toBe('DELIVERY');
    expect(component.selectedShippingRule()?.id).toBe('rule-centro');
    expect(component.shippingCost()).toBe(10);
    expect(component.total()).toBe(60);

    component.saleForm.controls.deliveryAddress.setValue('Rua A, 10 - Centro');
    const payload = component.buildSalePayload();
    expect(payload.deliveryMethod).toBe('DELIVERY');
    expect(payload.shippingRuleId).toBe('rule-centro');
    expect(payload.deliveryAddress).toBe('Rua A, 10 - Centro');

    component.setDeliveryMethod('PICKUP');
    expect(component.shippingCost()).toBe(0);
    expect(component.total()).toBe(50);
  });

  it('opens closed-summary modal with billing KPIs after closing cash session', () => {
    fixture.detectChanges();
    component.session.set({
      id: 'session-1',
      status: 'OPEN',
      openingBalance: 100,
      expectedBalance: 350,
      openedAt: '2026-12-10T12:00:00.000Z',
    });
    component.openModal('close');
    component.closeForm.controls.countedBalance.setValue(350);
    component.submitCloseSession();
    fixture.detectChanges();

    expect(component.session()).toBeNull();
    expect(component.activeModal()).toBe('closed-summary');
    const html = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(html).toContain('Resumo do fechamento de caixa');
    expect(html).toContain('Faturamento bruto');
    expect(html).toContain('Faturamento líquido');
    expect(html).toContain('580,00');
    expect(html).toContain('567,50');
  });
});
