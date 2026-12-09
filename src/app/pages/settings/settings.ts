import { Component, computed, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar'; // 👈 IMPORTAÇÃO ADICIONADA
import { SettingsService } from '../../services/settings.service';
import { MatDialog } from '@angular/material/dialog';
import { ConfirmDialogComponent } from '../../components/confirm-dialog/confirm-dialog';
import { AuthService } from '../../services/auth.service';
import {
  FiscalService,
  FiscalSettings,
  SaveFiscalSettingsRequest,
} from '../../services/fiscal.service';
import {
  PaymentFeeChannel,
  PaymentFeeMethod,
  PaymentFeeRule,
  PaymentFeesService,
} from '../../services/payment-fees.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, LucideAngularModule, MatSnackBarModule], // 👈 ADICIONADO AQUI
  templateUrl: './settings.html',
  styleUrls: ['./settings.scss'],
})
export class Settings {
  private fb = inject(FormBuilder);
  private settingsService = inject(SettingsService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private authService = inject(AuthService);
  private fiscalService = inject(FiscalService);
  private paymentFeesService = inject(PaymentFeesService);

  @ViewChild('deleteConfirmDialog') deleteConfirmDialog!: TemplateRef<any>;

  // Controle das Abas
  activeTab = signal<'users' | 'shipping' | 'chatbot' | 'fiscal' | 'fees'>('users');
  isSaving = signal(false);
  isAdmin = computed(() => this.authService.currentUser()?.role === 'ADMIN');

  // ==========================================
  // ESTADOS: TAXAS DE PAGAMENTO
  // ==========================================
  feeChannel = signal<PaymentFeeChannel>('POS');
  feeRules = signal<PaymentFeeRule[]>([]);
  isLoadingFees = signal(false);
  isSavingFees = signal(false);
  readonly creditInstallmentsRange = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  // ==========================================
  // ESTADOS: USUÁRIOS
  // ==========================================
  users = signal<any[]>([]);
  isUserModalOpen = signal(false);
  selectedUser = signal<any | null>(null);
  userForm: FormGroup;

  // ==========================================
  // ESTADOS: FRETE
  // ==========================================
  shippingRules = signal<any[]>([]);
  isShippingModalOpen = signal(false);
  selectedShipping = signal<any | null>(null);
  shippingForm: FormGroup;

  // ==========================================
  // ESTADOS: CHATBOT
  // ==========================================
  chatbotForm: FormGroup;
  fiscalForm: FormGroup;
  fiscalSettings = signal<FiscalSettings | null>(null);
  isLoadingFiscal = signal(false);
  certificateFile = signal<File | null>(null);
  certificateError = signal('');
  isReplacingCsc = signal(false);
  isReplacingCertificate = signal(false);
  hasStoredCsc = computed(() => this.fiscalSettings()?.empresa.has_csc === true);
  hasStoredCertificate = computed(() => this.fiscalSettings()?.empresa.has_certificate === true);
  isCertificateExpired = computed(() => {
    const validUntil = this.fiscalSettings()?.empresa.certificate_valid_until;
    return validUntil ? new Date(validUntil).getTime() < Date.now() : false;
  });

  constructor() {
    this.userForm = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.pattern(/^\s*[a-zA-Z0-9._@-]{3,80}\s*$/)]],
      password: [''],
      role: ['OPERADOR', Validators.required],
      isActive: [true],
    });

    // No constructor, ajuste o shippingForm:
    this.shippingForm = this.fb.group({
      name: ['', Validators.required], // Ex: "Entrega Centro"
      type: ['BY_REGION', Validators.required], // Default para região/bairro
      region: ['', Validators.required], // Aqui vai o nome do Bairro ou Cidade
      price: [0, [Validators.required, Validators.min(0)]],

      isActive: [true],
    });

    this.chatbotForm = this.fb.group({
      systemPrompt: ['', Validators.required],
      temperature: [0.7, Validators.required],
      fallbackMessage: [''],
      isActive: [true],
    });

    this.fiscalForm = this.fb.group({
      razao_social: ['', Validators.required],
      nome_fantasia: [''],
      cnpj: ['', [Validators.required, Validators.pattern(/^(?:\D*\d){14}\D*$/)]],
      inscricao_estadual: [''],
      crt: [1, Validators.required],
      logradouro: ['', Validators.required],
      numero: ['', Validators.required],
      complemento: [''],
      bairro: ['', Validators.required],
      cep: ['', [Validators.required, Validators.pattern(/^(?:\D*\d){8}\D*$/)]],
      nome_municipio: ['', Validators.required],
      codigo_municipio: ['', [Validators.required, Validators.pattern(/^\d{7}$/)]],
      uf: ['BA', [Validators.required, Validators.pattern(/^[A-Z]{2}$/)]],
      telefone: [''],
      ambiente: [2, Validators.required],
      csc_id: [''],
      csc_token: [''],
      serie_nfce: [1, [Validators.required, Validators.min(1)]],
      numero_nfce: [1, [Validators.required, Validators.min(1)]],
      serie_nfce_homologacao: [1, [Validators.required, Validators.min(1)]],
      numero_nfce_homologacao: [1, [Validators.required, Validators.min(1)]],
      certificado_senha: [''],
    });

    this.loadData();
    if (this.isAdmin()) {
      this.loadFiscalSettings();
      this.loadPaymentFees();
    }
  }

  loadPaymentFees() {
    this.isLoadingFees.set(true);
    this.paymentFeesService.list().subscribe({
      next: (rules) => {
        this.feeRules.set(this.mergeDefaultFeeRules(rules));
        this.isLoadingFees.set(false);
      },
      error: () => {
        this.feeRules.set(this.mergeDefaultFeeRules([]));
        this.isLoadingFees.set(false);
      },
    });
  }

  private mergeDefaultFeeRules(existing: PaymentFeeRule[]): PaymentFeeRule[] {
    const channels: PaymentFeeChannel[] = ['POS', 'STOREFRONT'];
    const result: PaymentFeeRule[] = [];
    for (const channel of channels) {
      const specs: Array<{ method: PaymentFeeMethod; installments: number; label: string }> = [
        { method: 'PIX', installments: 1, label: 'Pix' },
        { method: 'DEBIT_CARD', installments: 1, label: 'Cartão de Débito' },
        ...this.creditInstallmentsRange.map((inst) => ({
          method: 'CREDIT_CARD' as const,
          installments: inst,
          label: `Crédito ${inst}x`,
        })),
      ];
      for (const spec of specs) {
        const found = existing.find(
          (r) =>
            r.channel === channel &&
            r.method === spec.method &&
            r.installments === spec.installments,
        );
        result.push(
          found ?? {
            channel,
            method: spec.method,
            installments: spec.installments,
            feePercent: 0,
            fixedFee: 0,
            label: spec.label,
            isActive: true,
          },
        );
      }
    }
    return result;
  }

  currentChannelRules = computed(() =>
    this.feeRules().filter((r) => r.channel === this.feeChannel()),
  );

  currentSimpleRules = computed(() =>
    this.currentChannelRules().filter((r) => r.method === 'PIX' || r.method === 'DEBIT_CARD'),
  );

  currentCreditRules = computed(() =>
    this.currentChannelRules().filter((r) => r.method === 'CREDIT_CARD'),
  );

  simulateFeeOn100(rule: PaymentFeeRule): { fee: number; net: number } {
    const fee = Math.min(100, Math.max(0, (100 * (Number(rule.feePercent) || 0)) / 100 + (Number(rule.fixedFee) || 0)));
    return { fee: Number(fee.toFixed(2)), net: Number((100 - fee).toFixed(2)) };
  }

  savePaymentFees() {
    this.isSavingFees.set(true);
    this.paymentFeesService.saveBulk(this.feeRules()).subscribe({
      next: (saved) => {
        this.feeRules.set(this.mergeDefaultFeeRules(saved));
        this.isSavingFees.set(false);
        this.showToast('Taxas de pagamento salvas com sucesso!');
      },
      error: (err) => {
        this.isSavingFees.set(false);
        this.showToast(this.backendMessage(err, 'Erro ao salvar taxas de pagamento.'), true);
      },
    });
  }

  loadFiscalSettings() {
    this.isLoadingFiscal.set(true);
    this.fiscalService.getSettings().subscribe({
      next: (settings) => {
        this.fiscalSettings.set(settings);
        if (settings) {
          const company = settings.empresa;
          this.fiscalForm.patchValue({
            ...company,
            ambiente: settings.ambiente,
            csc_id: company.active_csc_id ?? company.csc_id ?? '',
            csc_token: '',
            certificado_senha: '',
            serie_nfce: company.serie_nfce ?? 1,
            numero_nfce: company.numero_nfce ?? 1,
            serie_nfce_homologacao: company.serie_nfce_homologacao ?? 1,
            numero_nfce_homologacao: company.numero_nfce_homologacao ?? 1,
          });
          this.isReplacingCsc.set(false);
          this.isReplacingCertificate.set(false);
        }
        this.isLoadingFiscal.set(false);
      },
      error: (error) => {
        this.isLoadingFiscal.set(false);
        this.showToast(this.backendMessage(error, 'Erro ao carregar a configuração fiscal.'), true);
      },
    });
  }

  selectCertificate(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.certificateError.set('');
    this.certificateFile.set(null);
    if (!file) return;
    if (!/\.(pfx|p12)$/i.test(file.name)) {
      this.certificateError.set('Selecione um certificado A1 no formato .pfx ou .p12.');
    } else if (file.size > 5 * 1024 * 1024) {
      this.certificateError.set('O certificado deve ter no máximo 5MB.');
    } else {
      this.certificateFile.set(file);
      this.isReplacingCertificate.set(true);
    }
    if (this.certificateError()) input.value = '';
  }

  saveFiscalSettings() {
    const password = String(this.fiscalForm.controls['certificado_senha'].value ?? '');
    if (
      this.fiscalForm.invalid ||
      this.certificateError() ||
      (this.certificateFile() && !password)
    ) {
      if (this.certificateFile() && !password) {
        this.certificateError.set('Informe a senha do novo certificado.');
      }
      this.fiscalForm.markAllAsTouched();
      return;
    }

    const value = this.fiscalForm.getRawValue();
    const digits = (input: unknown) => String(input ?? '').replace(/\D/g, '');
    const payload: SaveFiscalSettingsRequest = {
      ...value,
      ambiente: Number(value.ambiente) as 1 | 2,
      crt: Number(value.crt),
      cnpj: digits(value.cnpj),
      cep: digits(value.cep),
      telefone: digits(value.telefone) || undefined,
      serie_nfce: Number(value.serie_nfce),
      numero_nfce: Number(value.numero_nfce),
      serie_nfce_homologacao: Number(value.serie_nfce_homologacao),
      numero_nfce_homologacao: Number(value.numero_nfce_homologacao),
      ...(this.certificateFile() ? { certificado: this.certificateFile()! } : {}),
      ...(password ? { certificado_senha: password } : {}),
      ...(String(value.csc_token ?? '') ? { csc_token: String(value.csc_token) } : {}),
    };
    this.isSaving.set(true);
    this.fiscalService.saveSettings(payload).subscribe({
      next: (settings) => {
        this.fiscalSettings.set(settings);
        this.certificateFile.set(null);
        this.certificateError.set('');
        this.fiscalForm.patchValue({ csc_token: '', certificado_senha: '' });
        this.isReplacingCsc.set(false);
        this.isReplacingCertificate.set(false);
        this.isSaving.set(false);
        this.showToast('Configuração fiscal salva com sucesso!');
      },
      error: (error) => {
        this.isSaving.set(false);
        this.showToast(this.backendMessage(error, 'Erro ao salvar a configuração fiscal.'), true);
      },
    });
  }

  replaceCsc() {
    this.isReplacingCsc.set(true);
    this.fiscalForm.patchValue({ csc_token: '' });
  }

  cancelCscReplacement() {
    this.isReplacingCsc.set(false);
    this.fiscalForm.patchValue({ csc_token: '' });
  }

  replaceCertificate() {
    this.isReplacingCertificate.set(true);
    this.certificateError.set('');
  }

  cancelCertificateReplacement() {
    this.isReplacingCertificate.set(false);
    this.certificateFile.set(null);
    this.certificateError.set('');
    this.fiscalForm.patchValue({ certificado_senha: '' });
  }

  formatCertificateDate(value: string | null | undefined) {
    if (!value) return 'validade indisponível';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'validade indisponível';
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(date);
  }

  private backendMessage(error: unknown, fallback: string): string {
    const message = (error as { error?: { message?: string | string[] } })?.error?.message;
    return Array.isArray(message) ? message.join(' ') : message || fallback;
  }

  loadData() {
    this.settingsService.getUsers().subscribe((res) => this.users.set(res));
    this.settingsService.getShippingRules().subscribe((res) => this.shippingRules.set(res));
    this.settingsService.getChatbotConfig().subscribe((res) => {
      if (res) {
        this.chatbotForm.patchValue(res);
      }
    });
  }

  // ─── TOAST NOTIFICATION ───
  showToast(message: string, isError: boolean = false) {
    this.snackBar.open(message, 'X', {
      duration: 3000,
      horizontalPosition: 'right',
      verticalPosition: 'top',
      panelClass: isError ? ['havoc-snackbar-error'] : ['havoc-snackbar-success'],
    });
  }

  // ==========================================
  // ─── LÓGICA DE USUÁRIOS ───
  // ==========================================
  openUserModal(user?: any) {
    this.selectedUser.set(user || null);
    if (user) {
      this.userForm.patchValue(user);
      this.userForm.get('password')?.clearValidators();
    } else {
      this.userForm.reset({ role: 'OPERADOR', isActive: true });
      this.userForm.get('password')?.setValidators([Validators.required, Validators.minLength(6)]);
    }
    this.userForm.get('password')?.updateValueAndValidity();
    this.isUserModalOpen.set(true);
  }

  closeUserModal() {
    this.isUserModalOpen.set(false);
    this.selectedUser.set(null);
  }

  saveUser() {
    if (this.userForm.invalid) return;
    this.isSaving.set(true);

    const rawUserData = this.userForm.value;
    const userData = {
      ...rawUserData,
      email: typeof rawUserData.email === 'string' ? rawUserData.email.trim().toLowerCase() : rawUserData.email,
    };
    const userId = this.selectedUser()?.id;

    const request = userId
      ? this.settingsService.updateUser(userId, userData)
      : this.settingsService.createUser(userData);

    request.subscribe({
      next: () => {
        this.loadData();
        this.closeUserModal();
        this.isSaving.set(false);
        this.showToast(`Usuário ${userId ? 'atualizado' : 'criado'} com sucesso!`);
      },
      error: (err) => {
        console.error(err);
        this.isSaving.set(false);
        this.showToast(err.error?.message || 'Erro ao salvar usuário.', true);
      },
    });
  }

  openDeleteConfirm(user: any) {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      width: '400px',
      panelClass: 'havoc-dialog-container',
      disableClose: true,
      data: {
        title: 'Excluir Usuário',
        message: `Deseja realmente excluir o usuário <strong>${user.name}</strong>?<br>Esta ação não pode ser desfeita.`,
        confirmText: 'Sim, Excluir',
        isDanger: true, // Ativa as cores vermelhas de alerta!
      },
    });

    dialogRef.afterClosed().subscribe((confirmado: boolean) => {
      if (confirmado) {
        this.deleteUser(user.id);
      }
    });
  }

  deleteUser(id: string) {
    this.settingsService.deleteUser(id).subscribe({
      next: () => {
        this.loadData();
        this.showToast('Usuário excluido com sucesso!');
      },
      error: (err) => {
        console.error(err);
        this.showToast('Erro ao excluir usuário.', true);
      },
    });
  }

  // ==========================================
  // ─── LÓGICA DE FRETE ───
  // ==========================================
  openShippingModal(rule?: any) {
    this.selectedShipping.set(rule || null);
    if (rule) {
      this.shippingForm.patchValue(rule);
    } else {
      this.shippingForm.reset({ type: 'BY_REGION', price: 0, isActive: true });
    }
    this.isShippingModalOpen.set(true);
  }

  closeShippingModal() {
    this.isShippingModalOpen.set(false);
    this.selectedShipping.set(null);
  }

  saveShipping() {
    if (this.shippingForm.invalid) return;
    this.isSaving.set(true);

    const shippingData = this.shippingForm.value;
    const ruleId = this.selectedShipping()?.id;

    const request = ruleId
      ? this.settingsService.updateShippingRule(ruleId, shippingData)
      : this.settingsService.createShippingRule(shippingData);

    request.subscribe({
      next: () => {
        this.loadData();
        this.closeShippingModal();
        this.isSaving.set(false);
        this.showToast(`Regra de frete ${ruleId ? 'atualizada' : 'criada'} com sucesso!`);
      },
      error: (err) => {
        console.error(err);
        this.isSaving.set(false);
        this.showToast(err.error?.message || 'Erro ao salvar regra de frete.', true);
      },
    });
  }

  openDeleteConfirmShipping(shipping: any) {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      width: '400px',
      panelClass: 'havoc-dialog-container',
      disableClose: true,
      data: {
        title: 'Excluir Regra de Frete',
        message: `Deseja realmente excluir a regra de frete <strong>${shipping.name}</strong>?<br>Esta ação não pode ser desfeita.`,
        confirmText: 'Sim, Excluir',
        isDanger: true, // Ativa as cores vermelhas de alerta!
      },
    });

    dialogRef.afterClosed().subscribe((confirmado: boolean) => {
      if (confirmado) {
        this.deleteShipping(shipping.id);
      }
    });
  }

  deleteShipping(id: string) {
    this.settingsService.deleteShippingRule(id).subscribe({
      next: () => {
        this.loadData();
        this.showToast('Regra de frete excluída com sucesso!');
      },
      error: (err) => {
        console.error(err);
        this.showToast('Erro ao excluir regra.', true);
      },
    });
  }

  // ==========================================
  // ─── LÓGICA DO CHATBOT ───
  // ==========================================
  saveChatbotConfig() {
    if (this.chatbotForm.invalid) return;
    this.isSaving.set(true);

    this.settingsService.updateChatbotConfig(this.chatbotForm.value).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.showToast('Configurações da IA atualizadas!');
      },
      error: (err) => {
        console.error(err);
        this.isSaving.set(false);
        this.showToast('Erro ao atualizar IA.', true);
      },
    });
  }
}
