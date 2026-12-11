import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatOptionModule } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LucideAngularModule } from 'lucide-angular';
import { NgxCurrencyDirective } from 'ngx-currency';
import { NgxMaskDirective } from 'ngx-mask';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  merge,
  map,
  of,
  switchMap,
  takeUntil,
} from 'rxjs';

import { CatalogProduct } from '../../models/product.models';
import { ConfirmDialogComponent } from '../../components/confirm-dialog/confirm-dialog';
import { AuthService } from '../../services/auth.service';
import { CatalogService } from '../../services/catalog.service';
import { CustomersService, PosCustomerLookupResult } from '../../services/customers.service';
import {
  createFiscalIdempotencyKey,
  FiscalDocument,
  FiscalService,
} from '../../services/fiscal.service';
import {
  CreatePosSaleRequest,
  PosDeliveryMethod,
  PosPaymentMethod,
  PosSaleResponse,
  PosService,
  PosSession,
  PosShippingRule,
} from '../../services/pos.service';

interface PosKit {
  id: string;
  name: string;
  finalPrice: number | string;
  imageUrl?: string | null;
  isActive?: boolean;
  items?: Array<{ quantity: number; product?: { name: string } }>;
}

interface LastPosSale {
  id: string;
  code: string;
  total: number | string;
}

export interface PosCartItem {
  type: 'product' | 'kit';
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  stock: number | null;
  imageUrl?: string | null;
  sku?: string | null;
}

type PosModal =
  | 'open'
  | 'supply'
  | 'withdrawal'
  | 'close'
  | 'closed-summary'
  | 'payment'
  | 'history'
  | null;

type PaymentForm = FormGroup<{
  method: FormControl<PosPaymentMethod>;
  amount: FormControl<number>;
  amountTendered: FormControl<number>;
  installments: FormControl<number>;
  authorizationCode: FormControl<string>;
}>;

@Component({
  selector: 'app-pos',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideAngularModule,
    NgxCurrencyDirective,
    NgxMaskDirective,
    MatSelectModule,
    MatOptionModule,
  ],
  templateUrl: './pos.html',
  styleUrl: './pos.scss',
})
export class Pos implements OnInit, OnDestroy {
  @ViewChild('scannerInput') private scannerInput?: ElementRef<HTMLInputElement>;

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly posService = inject(PosService);
  private readonly catalogService = inject(CatalogService);
  private readonly authService = inject(AuthService);
  private readonly customersService = inject(CustomersService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly fiscalService = inject(FiscalService);
  private readonly destroy$ = new Subject<void>();
  private readonly refreshCatalog$ = new Subject<void>();

  readonly session = signal<PosSession | null>(null);
  readonly lastClosedSession = signal<PosSession | null>(null);
  readonly cart = signal<PosCartItem[]>([]);
  readonly searchResults = signal<CatalogProduct[]>([]);
  readonly kits = signal<PosKit[]>([]);
  readonly shippingRules = signal<PosShippingRule[]>([]);
  readonly activeModal = signal<PosModal>(null);
  readonly isLoadingSession = signal(true);
  readonly isSearching = signal(false);
  readonly isLoadingKits = signal(false);
  readonly isResolvingScanner = signal(false);
  readonly isSubmitting = signal(false);
  readonly customerExpanded = signal(false);
  readonly matchedCustomer = signal<PosCustomerLookupResult['customer']>(null);
  readonly isLookingUpCustomer = signal(false);
  readonly lastSaleNumber = signal<string | null>(null);
  readonly lastSale = signal<LastPosSale | null>(null);
  readonly lastSaleHasKit = signal(false);
  readonly fiscalDocument = signal<FiscalDocument | null>(null);
  readonly fiscalStatusMessage = signal('');
  readonly fiscalOutcomeUnknown = signal(false);
  readonly isIssuingFiscal = signal(false);
  readonly isRetryingFiscal = signal(false);
  readonly isReconcilingFiscal = signal(false);
  readonly isPrintingThermal = signal(false);
  readonly downloadingDocument = signal<'pdf' | 'xml' | null>(null);
  readonly paymentVersion = signal(0);
  readonly isAdmin = computed(() => this.authService.currentUser()?.role === 'ADMIN');
  readonly showBlindNotice = computed(
    () => !this.isAdmin() || this.session()?.blindClose === true,
  );
  readonly denominations = [
    { key: '200', label: 'R$ 200', value: 200 },
    { key: '100', label: 'R$ 100', value: 100 },
    { key: '50', label: 'R$ 50', value: 50 },
    { key: '20', label: 'R$ 20', value: 20 },
    { key: '10', label: 'R$ 10', value: 10 },
    { key: '5', label: 'R$ 5', value: 5 },
    { key: '2', label: 'R$ 2', value: 2 },
    { key: '1', label: 'R$ 1,00', value: 1 },
    { key: '0.50', label: 'R$ 0,50', value: 0.5 },
    { key: '0.25', label: 'R$ 0,25', value: 0.25 },
    { key: '0.10', label: 'R$ 0,10', value: 0.1 },
    { key: '0.05', label: 'R$ 0,05', value: 0.05 },
  ];
  readonly cashBreakdown = signal<Record<string, number>>({});
  readonly showBillCounter = signal(true);
  readonly sessionsHistory = signal<PosSession[]>([]);
  readonly isLoadingHistory = signal(false);
  readonly printingSessionKey = signal<string | null>(null);
  readonly paymentMethods: Array<{ value: PosPaymentMethod; label: string }> = [
    { value: 'CASH', label: 'Dinheiro' },
    { value: 'PIX', label: 'Pix' },
    { value: 'DEBIT_CARD', label: 'Cartão de débito' },
    { value: 'CREDIT_CARD', label: 'Cartão de crédito' },
  ];
  readonly installments = Array.from({ length: 24 }, (_, index) => index + 1);
  readonly currencyMaskOptions = {
    prefix: '',
    thousands: '.',
    decimal: ',',
    align: 'left',
    allowNegative: false,
  };

  readonly scannerForm = this.fb.group({ code: [''] });
  readonly searchControl = this.fb.control('');
  readonly saleForm = this.fb.group({
    deliveryMethod: ['PICKUP' as PosDeliveryMethod],
    shippingRuleId: [''],
    customShippingCost: [0, [Validators.min(0)]],
    deliveryAddress: [''],
    discount: [0, [Validators.min(0)]],
    notes: [''],
  });
  readonly customerForm = this.fb.group({
    name: [''],
    cpf: [''],
    phone: [''],
  });
  readonly openForm = this.fb.group({
    openingBalance: [0, [Validators.required, Validators.min(0)]],
    notes: [''],
  });
  readonly movementForm = this.fb.group({
    amount: [0, [Validators.required, Validators.min(0.01)]],
    description: ['', [Validators.required, Validators.maxLength(160)]],
  });
  readonly closeForm = this.fb.group({
    countedBalance: [0, [Validators.required, Validators.min(0)]],
    countedPix: [0, [Validators.min(0)]],
    countedDebit: [0, [Validators.min(0)]],
    countedCredit: [0, [Validators.min(0)]],
    notes: [''],
  });
  readonly paymentForm = this.fb.group({
    payments: this.fb.array<PaymentForm>([]),
    issueNfce: [true],
  });

  private readonly deliveryMethodValue = toSignal(
    this.saleForm.controls.deliveryMethod.valueChanges,
    { initialValue: 'PICKUP' as PosDeliveryMethod },
  );
  private readonly shippingRuleIdValue = toSignal(
    this.saleForm.controls.shippingRuleId.valueChanges,
    { initialValue: '' },
  );
  private readonly customShippingCostValue = toSignal(
    this.saleForm.controls.customShippingCost.valueChanges,
    { initialValue: 0 },
  );
  private readonly discountValue = toSignal(this.saleForm.controls.discount.valueChanges, {
    initialValue: 0,
  });
  private readonly countedBalanceValue = toSignal(
    this.closeForm.controls.countedBalance.valueChanges,
    { initialValue: 0 },
  );
  private idempotencyKey: string | null = null;

  readonly deliveryMethod = computed(() => this.deliveryMethodValue());
  readonly isCustomShipping = computed(
    () => this.shippingRuleIdValue() === 'CUSTOM' || this.shippingRules().length === 0,
  );
  readonly selectedShippingRule = computed(
    () => this.shippingRules().find((rule) => rule.id === this.shippingRuleIdValue()) ?? null,
  );
  readonly shippingCost = computed(() => {
    if (this.deliveryMethod() !== 'DELIVERY') return 0;
    const rule = this.selectedShippingRule();
    if (rule) return this.money(rule.price);
    if (this.isCustomShipping()) {
      return Math.max(0, this.money(Number(this.customShippingCostValue()) || 0));
    }
    return 0;
  });
  readonly subtotal = computed(() =>
    this.cart().reduce((total, item) => total + item.unitPrice * item.quantity, 0),
  );
  readonly discount = computed(() =>
    Math.min(Math.max(Number(this.discountValue()) || 0, 0), this.subtotal()),
  );
  readonly total = computed(() =>
    Math.max(0, this.money(this.subtotal() + this.shippingCost() - this.discount())),
  );
  readonly totalItems = computed(() =>
    this.cart().reduce((total, item) => total + item.quantity, 0),
  );
  readonly hasKit = computed(() => this.cart().some((item) => item.type === 'kit'));
  readonly expectedBalance = computed(() => {
    const current = this.session();
    return Number(current?.expectedBalance ?? 0);
  });
  readonly closeDifference = computed(
    () => (Number(this.countedBalanceValue()) || 0) - this.expectedBalance(),
  );
  readonly paymentTotal = computed(() => {
    this.paymentVersion();
    return this.payments.controls.reduce(
      (total, payment) => total + (Number(payment.controls.amount.value) || 0),
      0,
    );
  });
  readonly paymentRemaining = computed(() => this.total() - this.paymentTotal());
  readonly changeDue = computed(() => {
    this.paymentVersion();
    return this.payments.controls.reduce((total, payment) => {
      if (payment.controls.method.value !== 'CASH') return total;
      return (
        total +
        Math.max(
          0,
          Number(payment.controls.amountTendered.value) - Number(payment.controls.amount.value),
        )
      );
    }, 0);
  });
  readonly operatorName = computed(
    () =>
      this.session()?.openedBy?.name ||
      this.session()?.operator?.name ||
      this.session()?.operatorName ||
      this.authService.currentUser()?.name ||
      'Operador',
  );

  get payments(): FormArray<PaymentForm> {
    return this.paymentForm.controls.payments;
  }

  ngOnInit(): void {
    this.loadCurrentSession();
    this.loadKits();
    this.loadShippingRules();

    merge(
      this.searchControl.valueChanges.pipe(debounceTime(300), distinctUntilChanged()),
      this.refreshCatalog$.pipe(map(() => this.searchControl.value)),
    )
      .pipe(
        switchMap((term) => {
          const search = term.trim();
          if (search.length < 2) {
            this.isSearching.set(false);
            return of({ data: [], meta: { total: 0, page: 1, limit: 12, totalPages: 0 } });
          }
          this.isSearching.set(true);
          return this.catalogService
            .getProducts({ page: 1, limit: 12, search, isActive: true })
            .pipe(
              catchError(() => {
                this.showError('Não foi possível buscar produtos no catálogo.');
                return of({
                  data: [],
                  meta: { total: 0, page: 1, limit: 12, totalPages: 0 },
                });
              }),
            );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((response) => {
        this.searchResults.set(response.data);
        this.isSearching.set(false);
      });

    this.saleForm.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => this.saleChanged());
    this.customerForm.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.saleChanged());
    this.setupCustomerLookup();
    this.paymentForm.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.paymentVersion.update((value) => value + 1);
      this.idempotencyKey = null;
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private setupCustomerLookup(): void {
    this.customerForm.controls.cpf.valueChanges
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        switchMap((raw) => {
          const digits = (raw || '').replace(/\D/g, '');
          if (digits.length !== 11) {
            if (this.matchedCustomer()) this.matchedCustomer.set(null);
            return of(null);
          }
          this.isLookingUpCustomer.set(true);
          return this.customersService
            .lookupForPos({ cpf: digits })
            .pipe(catchError(() => of(null)));
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((result) => this.applyCustomerLookupResult(result));

    this.customerForm.controls.phone.valueChanges
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        switchMap((raw) => {
          const digits = (raw || '').replace(/\D/g, '');
          if (digits.length < 10 || digits.length > 13) {
            if (this.matchedCustomer() && this.customerForm.controls.cpf.value.replace(/\D/g, '').length !== 11) {
              this.matchedCustomer.set(null);
            }
            return of(null);
          }
          this.isLookingUpCustomer.set(true);
          return this.customersService
            .lookupForPos({ phone: digits })
            .pipe(catchError(() => of(null)));
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((result) => this.applyCustomerLookupResult(result));
  }

  private applyCustomerLookupResult(result: PosCustomerLookupResult | null): void {
    this.isLookingUpCustomer.set(false);
    if (!result) return;
    if (!result.found || !result.customer) {
      this.matchedCustomer.set(null);
      return;
    }

    this.matchedCustomer.set(result.customer);
    this.customerForm.patchValue(
      {
        name: result.customer.name || this.customerForm.controls.name.value,
        phone: result.customer.phone || this.customerForm.controls.phone.value,
        cpf: result.customer.cpf || this.customerForm.controls.cpf.value,
      },
      { emitEvent: false },
    );
  }

  loadCurrentSession(): void {
    this.isLoadingSession.set(true);
    this.posService.getCurrentSession().subscribe({
      next: (session) => {
        this.session.set(session);
        this.isLoadingSession.set(false);
        if (session) this.focusScanner();
      },
      error: (error) => {
        this.isLoadingSession.set(false);
        this.showError(this.errorMessage(error, 'Não foi possível consultar o caixa atual.'));
      },
    });
  }

  loadKits(): void {
    this.isLoadingKits.set(true);
    this.catalogService.getKits({ isActive: true }).subscribe({
      next: (response: { data?: PosKit[] } | PosKit[]) => {
        const kits = Array.isArray(response) ? response : response.data || [];
        this.kits.set(kits.filter((kit) => kit.isActive !== false));
        this.isLoadingKits.set(false);
      },
      error: () => {
        this.kits.set([]);
        this.isLoadingKits.set(false);
        this.showError('Não foi possível carregar os kits.');
      },
    });
  }

  submitScanner(): void {
    const code = this.scannerForm.controls.code.value.trim();
    if (!code || !this.session() || this.isResolvingScanner()) return;

    this.isResolvingScanner.set(true);
    this.catalogService.resolveProduct(code).subscribe({
      next: (product) => {
        this.addProduct(product);
        this.scannerForm.reset({ code: '' });
        this.isResolvingScanner.set(false);
        this.focusScanner();
      },
      error: (error) => {
        this.isResolvingScanner.set(false);
        this.showError(this.errorMessage(error, `Produto não encontrado para o código "${code}".`));
        this.focusScanner();
      },
    });
  }

  addProduct(product: CatalogProduct): void {
    const stock = this.productStock(product);
    this.addCartItem({
      type: 'product',
      id: product.id,
      name: product.name,
      unitPrice: Number(product.price),
      quantity: 1,
      stock,
      imageUrl: product.imageUrl,
      sku: product.sku,
    });
  }

  addKit(kit: PosKit): void {
    this.addCartItem({
      type: 'kit',
      id: kit.id,
      name: kit.name,
      unitPrice: Number(kit.finalPrice),
      quantity: 1,
      stock: null,
      imageUrl: kit.imageUrl,
      sku: 'KIT',
    });
  }

  addCartItem(item: PosCartItem): void {
    if (!this.session()) {
      this.showError('Abra o caixa antes de adicionar itens.');
      return;
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      this.showError('Este item não possui preço de venda válido.');
      return;
    }
    if (item.type === 'product' && item.stock !== null && item.stock < 1) {
      this.showError(`${item.name} está sem estoque disponível.`);
      return;
    }

    const current = this.cart().find(
      (cartItem) => cartItem.id === item.id && cartItem.type === item.type,
    );
    if (current) {
      this.changeQuantity(current, 1);
      return;
    }
    this.cart.update((items) => [...items, item]);
    this.saleChanged();
  }

  changeQuantity(item: PosCartItem, delta: number): void {
    const nextQuantity = item.quantity + delta;
    if (nextQuantity < 1) {
      this.removeItem(item);
      return;
    }
    if (item.type === 'product' && item.stock !== null && nextQuantity > item.stock) {
      this.showError(`Estoque disponível de ${item.name}: ${item.stock} unidade(s).`);
      return;
    }
    this.cart.update((items) =>
      items.map((current) =>
        current.id === item.id && current.type === item.type
          ? { ...current, quantity: nextQuantity }
          : current,
      ),
    );
    this.saleChanged();
  }

  removeItem(item: PosCartItem): void {
    this.cart.update((items) =>
      items.filter((current) => current.id !== item.id || current.type !== item.type),
    );
    this.saleChanged();
  }

  clearCart(): void {
    this.cart.set([]);
    this.saleForm.reset({
      deliveryMethod: 'PICKUP',
      shippingRuleId: '',
      customShippingCost: 0,
      deliveryAddress: '',
      discount: 0,
      notes: '',
    });
    this.customerForm.reset({ name: '', cpf: '', phone: '' });
    this.lastSaleNumber.set(null);
    this.saleChanged();
    this.focusScanner();
  }

  setDeliveryMethod(method: PosDeliveryMethod): void {
    const controls = this.saleForm.controls;
    controls.deliveryMethod.setValue(method);
    if (method === 'PICKUP') {
      controls.shippingRuleId.setValue('');
      controls.customShippingCost.setValue(0);
      controls.deliveryAddress.setValue('');
      return;
    }
    const rules = this.shippingRules();
    if (!controls.shippingRuleId.value) {
      controls.shippingRuleId.setValue(rules.length > 0 ? rules[0]!.id : 'CUSTOM');
    }
  }

  loadShippingRules(): void {
    this.posService
      .getShippingRules()
      .pipe(catchError(() => of([])))
      .subscribe((rules) => {
        this.shippingRules.set(rules ?? []);
      });
  }

  openModal(modal: Exclude<PosModal, null>): void {
    if (modal !== 'open' && modal !== 'payment' && modal !== 'history' && !this.session()) return;

    if (modal === 'open') this.openForm.reset({ openingBalance: 0, notes: '' });
    if (modal === 'supply' || modal === 'withdrawal') {
      this.movementForm.reset({ amount: 0, description: '' });
    }
    if (modal === 'close') {
      this.cashBreakdown.set({});
      this.showBillCounter.set(true);
      this.closeForm.reset({
        countedBalance: this.showBlindNotice() ? 0 : this.expectedBalance(),
        countedPix: 0,
        countedDebit: 0,
        countedCredit: 0,
        notes: '',
      });
    }
    if (modal === 'history') {
      this.loadSessionsHistory();
    }
    if (modal === 'payment') {
      if (!this.cart().length || this.total() <= 0) {
        this.showError('Adicione itens com total maior que zero para finalizar a venda.');
        return;
      }
      this.payments.clear();
      this.payments.push(this.createPayment('CASH', this.total()));
      const issueNfce = this.paymentForm.controls.issueNfce;
      issueNfce.setValue(!this.hasKit());
      if (this.hasKit()) issueNfce.disable();
      else issueNfce.enable();
    }
    this.activeModal.set(modal);
  }

  closeModal(): void {
    if (this.isSubmitting()) return;
    this.activeModal.set(null);
    this.focusScanner();
  }

  submitOpenSession(): void {
    if (this.openForm.invalid) {
      this.openForm.markAllAsTouched();
      return;
    }
    const value = this.openForm.getRawValue();
    this.runSessionAction(
      this.posService.openSession({
        openingBalance: Number(value.openingBalance),
        ...(value.notes.trim() ? { notes: value.notes.trim() } : {}),
      }),
      'Caixa aberto com sucesso.',
    );
  }

  submitMovement(): void {
    const session = this.session();
    const modal = this.activeModal();
    if (!session || (modal !== 'supply' && modal !== 'withdrawal')) return;
    if (this.movementForm.invalid) {
      this.movementForm.markAllAsTouched();
      return;
    }
    const value = this.movementForm.getRawValue();
    const payload = { amount: Number(value.amount), description: value.description.trim() };
    const request =
      modal === 'supply'
        ? this.posService.supply(session.id, payload)
        : this.posService.withdrawal(session.id, payload);
    this.runSessionAction(
      request,
      modal === 'supply' ? 'Suprimento registrado.' : 'Sangria registrada.',
    );
  }

  updateDenomination(key: string, rawValue: unknown): void {
    const qty = Math.max(0, Math.floor(Number(rawValue) || 0));
    const next = { ...this.cashBreakdown() };
    if (qty > 0) next[key] = qty;
    else delete next[key];
    this.cashBreakdown.set(next);

    const totalCents = this.denominations.reduce(
      (sum, item) => sum + Math.round(item.value * 100) * (next[item.key] ?? 0),
      0,
    );
    this.closeForm.controls.countedBalance.setValue(Number((totalCents / 100).toFixed(2)));
  }

  private loadSessionsHistory(): void {
    this.isLoadingHistory.set(true);
    this.posService.getSessions(1, 20).subscribe({
      next: (res) => {
        this.sessionsHistory.set(res.data ?? []);
        this.isLoadingHistory.set(false);
      },
      error: (err) => {
        this.isLoadingHistory.set(false);
        this.showError(this.errorMessage(err, 'Não foi possível carregar o histórico de caixas.'));
      },
    });
  }

  printCashSessionNote(sessionId: string, kind: 'opening' | 'closing'): void {
    const key = `${sessionId}:${kind}`;
    if (this.printingSessionKey()) return;
    this.printingSessionKey.set(key);
    this.posService.printSession(sessionId, kind).subscribe({
      next: () => {
        this.printingSessionKey.set(null);
        this.showSuccess(
          kind === 'opening'
            ? 'Nota de abertura de caixa enviada para a impressora.'
            : 'Nota de fechamento de caixa enviada para a impressora.',
        );
      },
      error: (err) => {
        this.printingSessionKey.set(null);
        this.showError(this.errorMessage(err, 'Não foi possível enviar a nota de caixa.'));
      },
    });
  }

  submitCloseSession(): void {
    const session = this.session();
    if (!session || this.closeForm.invalid) {
      this.closeForm.markAllAsTouched();
      return;
    }
    const value = this.closeForm.getRawValue();
    const breakdown = this.cashBreakdown();
    const hasBreakdown = Object.keys(breakdown).length > 0;
    this.isSubmitting.set(true);
    this.posService
      .closeSession(session.id, {
        countedBalance: Number(value.countedBalance),
        countedPix: Number(value.countedPix) || 0,
        countedDebit: Number(value.countedDebit) || 0,
        countedCredit: Number(value.countedCredit) || 0,
        ...(hasBreakdown ? { countedBreakdown: breakdown } : {}),
        ...(value.notes.trim() ? { notes: value.notes.trim() } : {}),
      })
      .subscribe({
        next: (closedSession) => {
          this.isSubmitting.set(false);
          this.session.set(null);
          this.clearCart();
          this.lastClosedSession.set(closedSession);
          this.activeModal.set('closed-summary');
          this.showSuccess('Caixa fechado com sucesso.');
        },
        error: (error) => {
          this.isSubmitting.set(false);
          this.showError(this.errorMessage(error, 'Não foi possível fechar o caixa.'));
        },
      });
  }

  addPayment(): void {
    if (this.payments.length >= 10) return;
    this.payments.push(this.createPayment('PIX', Math.max(0, this.paymentRemaining())));
  }

  removePayment(index: number): void {
    if (this.payments.length <= 1) return;
    this.payments.removeAt(index);
  }

  paymentMethodChanged(index: number): void {
    const payment = this.payments.at(index);
    if (payment.controls.method.value !== 'CREDIT_CARD') {
      payment.controls.installments.setValue(1);
    }
    if (payment.controls.method.value === 'CASH') {
      payment.controls.amountTendered.setValue(payment.controls.amount.value);
    }
  }

  completeRemaining(index: number): void {
    const payment = this.payments.at(index);
    payment.controls.amount.setValue(
      Math.max(0, Number(payment.controls.amount.value) + this.paymentRemaining()),
    );
    if (payment.controls.method.value === 'CASH') {
      payment.controls.amountTendered.setValue(payment.controls.amount.value);
    }
  }

  submitSale(): void {
    if (this.isSubmitting()) return;
    if (!this.session()) {
      this.showError('O caixa não está aberto.');
      return;
    }
    if (!this.paymentIsValid()) {
      this.paymentForm.markAllAsTouched();
      this.showError('Revise os pagamentos. A soma deve ser exatamente igual ao total da venda.');
      return;
    }

    const payload = this.buildSalePayload();
    this.idempotencyKey ||= this.generateIdempotencyKey();
    this.isSubmitting.set(true);
    this.posService.createSale(payload, this.idempotencyKey).subscribe({
      next: (sale) => this.saleCompleted(sale),
      error: (error) => {
        this.isSubmitting.set(false);
        this.showError(
          this.errorMessage(error, 'Não foi possível concluir a venda. Tente novamente.'),
        );
      },
    });
  }

  buildSalePayload(): CreatePosSaleRequest {
    const customer = this.customerForm.getRawValue();
    const sale = this.saleForm.getRawValue();
    const hasCustomer = Object.values(customer).some((value) => value.trim());
    const deliveryMethod = sale.deliveryMethod ?? 'PICKUP';
    const selectedRule = deliveryMethod === 'DELIVERY' ? this.selectedShippingRule() : null;

    return {
      ...(hasCustomer
        ? {
            customer: {
              ...(customer.name.trim() ? { name: customer.name.trim() } : {}),
              ...(customer.cpf.trim() ? { cpf: customer.cpf.trim() } : {}),
              ...(customer.phone.trim() ? { phone: customer.phone.trim() } : {}),
            },
          }
        : {}),
      items: this.cart().map((item) => ({
        type: item.type,
        id: item.id,
        quantity: item.quantity,
      })),
      deliveryMethod,
      ...(deliveryMethod === 'DELIVERY'
        ? selectedRule
          ? { shippingRuleId: selectedRule.id }
          : { shippingCost: this.money(this.shippingCost()) }
        : {}),
      ...(deliveryMethod === 'DELIVERY' && sale.deliveryAddress.trim()
        ? { deliveryAddress: sale.deliveryAddress.trim() }
        : {}),
      ...(this.discount() > 0 ? { discount: this.money(this.discount()) } : {}),
      ...(sale.notes.trim() ? { notes: sale.notes.trim() } : {}),
      payments: this.payments.controls.map((payment) => {
        const value = payment.getRawValue();
        return {
          method: value.method,
          amount: this.money(value.amount),
          ...(value.method === 'CASH' ? { amountTendered: this.money(value.amountTendered) } : {}),
          ...(value.method === 'CREDIT_CARD' ? { installments: value.installments } : {}),
          ...(value.authorizationCode.trim()
            ? { authorizationCode: value.authorizationCode.trim() }
            : {}),
        };
      }),
    };
  }

  paymentIsValid(): boolean {
    if (this.payments.length < 1 || this.payments.length > 10 || this.paymentForm.invalid) {
      return false;
    }
    if (this.toCents(this.paymentTotal()) !== this.toCents(this.total())) return false;
    if (
      this.payments.controls.filter((payment) => payment.controls.method.value === 'CASH').length >
      1
    ) {
      return false;
    }
    return this.payments.controls.every((payment) => {
      const value = payment.getRawValue();
      if (value.amount <= 0) return false;
      if (value.method === 'CASH' && value.amountTendered < value.amount) return false;
      return (
        value.method !== 'CREDIT_CARD' || (value.installments >= 1 && value.installments <= 24)
      );
    });
  }

  productStock(product: CatalogProduct): number | null {
    const stock = product.stock ?? product.stock_qty;
    return stock === null || stock === undefined ? null : Math.max(0, Number(stock));
  }

  formatCurrency(value: number | string | null | undefined): string {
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

  issueNfce(): void {
    const sale = this.lastSale();
    if (!sale || this.lastSaleHasKit() || this.fiscalOutcomeUnknown() ||
        this.fiscalDocument() || this.isIssuingFiscal() || this.isRetryingFiscal()) return;
    this.isIssuingFiscal.set(true);
    this.fiscalStatusMessage.set('Solicitando emissão da NFC-e...');
    this.fiscalService.issueOrder(sale.id).subscribe({
      next: (document) => {
        this.fiscalDocument.set(document);
        this.fiscalStatusMessage.set('');
        this.isIssuingFiscal.set(false);
        if (this.isFiscalAuthorized(document)) {
          this.showSuccess('NFC-e autorizada pela SEFAZ.');
        } else if (this.isFiscalRejected(document)) {
          this.showError(document.sefazReason || 'NFC-e rejeitada pela SEFAZ.');
        }
      },
      error: (error) => {
        this.fiscalDocument.set(null);
        this.fiscalOutcomeUnknown.set(this.isAmbiguousRequestError(error));
        this.fiscalStatusMessage.set(this.fiscalOutcomeUnknown()
          ? 'Não foi possível confirmar a emissão. Consulte a situação antes de emitir novamente.'
          : this.errorMessage(error, 'NFC-e não emitida.'));
        this.isIssuingFiscal.set(false);
        this.showError(this.errorMessage(error, 'Não foi possível emitir a NFC-e.'));
      },
    });
  }

  requestFiscalRetry(): void {
    const sale = this.lastSale();
    const document = this.fiscalDocument();
    if (
      !sale ||
      !document?.canRetry ||
      !this.isFiscalRejected(document) ||
      this.isIssuingFiscal() ||
      this.isRetryingFiscal()
    ) {
      return;
    }
    this.dialog
      .open(ConfirmDialogComponent, {
        width: 'min(500px, calc(100vw - 32px))',
        data: {
          title: 'Confirmar reemissão da NFC-e',
          message:
            'A nova tentativa usará os dados fiscais atuais dos produtos, mantendo a identidade e o ambiente da emissão original. A tentativa rejeitada continuará preservada no histórico.',
          confirmText: 'Reemitir NFC-e',
          cancelText: 'Voltar',
          isDanger: false,
        },
      })
      .afterClosed()
      .subscribe((confirmed: boolean) => {
        if (confirmed) this.retryNfce(sale.id);
      });
  }

  downloadFiscal(kind: 'pdf' | 'xml'): void {
    const document = this.fiscalDocument();
    const sale = this.lastSale();
    if (!document?.id || !sale || this.downloadingDocument()) return;
    this.downloadingDocument.set(kind);
    const request =
      kind === 'pdf'
        ? this.fiscalService.downloadPdf(sale.id)
        : this.fiscalService.downloadXml(sale.id);
    request.subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = window.document.createElement('a');
        anchor.href = url;
        anchor.download =
          kind === 'pdf'
            ? `danfce-${this.lastSale()?.code}.pdf`
            : `nfce-${this.lastSale()?.code}.xml`;
        anchor.click();
        URL.revokeObjectURL(url);
        this.downloadingDocument.set(null);
      },
      error: (error) => {
        this.downloadingDocument.set(null);
        this.showError(
          this.errorMessage(error, `Não foi possível baixar o arquivo ${kind.toUpperCase()}.`),
        );
      },
    });
  }

  printThermalNfce(): void {
    const sale = this.lastSale();
    const document = this.fiscalDocument();
    if (!sale || !document || !this.isFiscalAuthorized(document) || this.isPrintingThermal()) {
      return;
    }
    this.isPrintingThermal.set(true);
    this.fiscalService.printOrderNfce(sale.id).subscribe({
      next: () => {
        this.isPrintingThermal.set(false);
        this.showSuccess('NFC-e enviada em 2 vias para a impressora térmica.');
      },
      error: (error) => {
        this.isPrintingThermal.set(false);
        this.showError(
          this.errorMessage(error, 'Não foi possível enviar a NFC-e para a impressora térmica.'),
        );
      },
    });
  }

  printFiscalPdf(): void {
    const sale = this.lastSale();
    const document = this.fiscalDocument();
    if (!sale || !document?.pdfAvailable || this.downloadingDocument()) return;
    this.downloadingDocument.set('pdf');
    this.fiscalService.downloadPdf(sale.id).subscribe({
      next: (blob) => {
        this.downloadingDocument.set(null);
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank');
        if (win) {
          win.addEventListener('load', () => win.print(), { once: true });
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: (error) => {
        this.downloadingDocument.set(null);
        this.showError(this.errorMessage(error, 'Não foi possível abrir o DANFC-e para impressão.'));
      },
    });
  }

  reconcileFiscal(): void {
    const sale = this.lastSale();
    if (
      !sale ||
      (!this.fiscalDocument() && !this.fiscalOutcomeUnknown()) ||
      this.isReconcilingFiscal() ||
      this.isIssuingFiscal() ||
      this.isRetryingFiscal()
    ) {
      return;
    }
    this.isReconcilingFiscal.set(true);
    this.fiscalService.reconcileOrder(sale.id).subscribe({
      next: (document) => {
        this.fiscalDocument.set(document);
        this.fiscalOutcomeUnknown.set(false);
        this.fiscalStatusMessage.set('');
        this.isReconcilingFiscal.set(false);
        this.showSuccess('Situação da NFC-e atualizada pela SEFAZ.');
      },
      error: (error) => {
        this.isReconcilingFiscal.set(false);
        this.showError(this.errorMessage(error, 'Não foi possível consultar a SEFAZ.'));
      },
    });
  }

  isFiscalAuthorized(document: FiscalDocument | null): boolean {
    const status = document?.status.toUpperCase() ?? '';
    return status === 'AUTHORIZED' || status === 'AUTORIZADO';
  }

  isFiscalRejected(document: FiscalDocument | null): boolean {
    const status = document?.status.toUpperCase() ?? '';
    return status === 'REJECTED' || status === 'REJEITADO' || status === 'DENIED';
  }

  isFiscalCancelled(document: FiscalDocument | null): boolean {
    return (
      document?.status.toUpperCase() === 'CANCELLED' || document?.cancellationStatus === 'CONFIRMED'
    );
  }

  canReconcileFiscal(document: FiscalDocument | null): boolean {
    if (this.fiscalOutcomeUnknown()) return true;
    if (!document) return false;
    const status = document.status.toUpperCase();
    return (
      status === 'AUTHORIZED' ||
      status === 'AUTORIZADO' ||
      status === 'PROCESSING' ||
      status === 'UNKNOWN' ||
      document.cancellationStatus === 'PROCESSING' ||
      document.cancellationStatus === 'UNKNOWN'
    );
  }

  private createPayment(method: PosPaymentMethod, amount: number): PaymentForm {
    return this.fb.group({
      method: [method, Validators.required],
      amount: [this.money(amount), [Validators.required, Validators.min(0.01)]],
      amountTendered: [this.money(amount), [Validators.min(0)]],
      installments: [1, [Validators.min(1), Validators.max(24)]],
      authorizationCode: [''],
    });
  }

  private runSessionAction(
    request: ReturnType<PosService['openSession']>,
    successMessage: string,
  ): void {
    this.isSubmitting.set(true);
    request.subscribe({
      next: (session) => {
        this.session.set(session);
        this.isSubmitting.set(false);
        this.activeModal.set(null);
        this.showSuccess(successMessage);
        this.focusScanner();
      },
      error: (error) => {
        this.isSubmitting.set(false);
        this.showError(this.errorMessage(error, 'Não foi possível concluir a operação de caixa.'));
      },
    });
  }

  private saleCompleted(sale: PosSaleResponse): void {
    const number = sale.order.code;
    const saleHasKit = this.hasKit();
    this.isSubmitting.set(false);
    this.activeModal.set(null);
    this.idempotencyKey = null;
    this.cart.set([]);
    // Clear stale stock immediately, then re-fetch through the same switchMap as search.
    this.searchResults.set([]);
    this.refreshCatalog$.next();
    this.loadKits();
    this.saleForm.reset({
      deliveryMethod: 'PICKUP',
      shippingRuleId: '',
      customShippingCost: 0,
      deliveryAddress: '',
      discount: 0,
      notes: '',
    });
    this.customerForm.reset({ name: '', cpf: '', phone: '' });
    this.lastSaleNumber.set(String(number));
    this.lastSale.set(sale.order);
    this.lastSaleHasKit.set(saleHasKit);
    this.fiscalDocument.set(null);
    this.showSuccess(`Venda ${number} concluída com sucesso.`);
    if (!saleHasKit && this.paymentForm.controls.issueNfce.value) this.issueNfce();
    this.loadCurrentSession();
    this.focusScanner();
  }

  private saleChanged(): void {
    this.idempotencyKey = null;
    this.lastSaleNumber.set(null);
    this.lastSale.set(null);
    this.lastSaleHasKit.set(false);
    this.fiscalDocument.set(null);
    this.fiscalStatusMessage.set('');
    this.fiscalOutcomeUnknown.set(false);
  }

  private focusScanner(): void {
    setTimeout(() => this.scannerInput?.nativeElement.focus());
  }

  private generateIdempotencyKey(): string {
    return createFiscalIdempotencyKey();
  }

  private retryNfce(orderId: string): void {
    if (this.isIssuingFiscal() || this.isRetryingFiscal()) return;
    this.isRetryingFiscal.set(true);
    this.fiscalService.retryOrder(orderId, this.generateIdempotencyKey()).subscribe({
      next: (document) => {
        this.fiscalDocument.set(document);
        this.isRetryingFiscal.set(false);
        if (this.isFiscalAuthorized(document)) {
          this.showSuccess('NFC-e autorizada pela SEFAZ.');
        } else {
          this.showSuccess('Reemissão da NFC-e solicitada com sucesso.');
        }
      },
      error: (error) => {
        this.isRetryingFiscal.set(false);
        this.showError(this.errorMessage(error, 'Não foi possível reemitir a NFC-e.'));
      },
    });
  }

  private money(value: number): number {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  private toCents(value: number): number {
    return Math.round((Number(value) + Number.EPSILON) * 100);
  }

  private isAmbiguousRequestError(error: unknown): boolean {
    if ((error as { error?: { code?: string } })?.error?.code === 'FISCAL_EMISSION_DISABLED') {
      return false;
    }
    const status = (error as { status?: number })?.status;
    return !status || status >= 500;
  }

  private errorMessage(error: unknown, fallback: string): string {
    const response = error as { error?: { message?: string | string[] } };
    const message = response?.error?.message;
    return Array.isArray(message) ? message.join(' ') : message || fallback;
  }

  private showError(message: string): void {
    this.snackBar.open(message, 'Fechar', {
      duration: 5000,
      horizontalPosition: 'right',
      verticalPosition: 'top',
      panelClass: ['havoc-snackbar-error'],
    });
  }

  private showSuccess(message: string): void {
    this.snackBar.open(message, 'OK', {
      duration: 3500,
      horizontalPosition: 'right',
      verticalPosition: 'top',
      panelClass: ['havoc-snackbar-success'],
    });
  }
}
